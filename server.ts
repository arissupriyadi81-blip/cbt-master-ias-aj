import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import dotenv from 'dotenv';
import {
  generateTokenCode,
  hashPassword,
  loadDatabase,
  saveDatabase,
  verifyPassword,
} from './server/store.ts';
import type {
  EducationUnit,
  StoredDatabase,
  StoredQuestion,
  UserRole,
} from './server/store.ts';
import {
  isAnswerProvided,
  matchesScheduleForParticipant,
  relabelShuffledOptions,
} from './src/utils/examLogic.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const COOKIE_NAME = 'aljannah_session';

interface SessionPayload {
  sub: string;
  role: UserRole;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: {
    id: string;
    full_name: string;
    username: string;
    email?: string;
    role: UserRole;
    unit: EducationUnit | 'Semua Unit';
    class_name?: string;
    participant_code?: string;
    category?: 'Siswa' | 'Guru';
    permissions: string[];
  };
}

function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed.sub || !parsed.role || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      result[k] = decodeURIComponent(v);
    }
  }
  return result;
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function gradeQuestionServer(
  question: StoredQuestion,
  answerValue: string | string[] | Record<string, string> | null | undefined,
): { question_id: string; is_correct: boolean | null; points_earned: number; max_points: number } {
  const maxPoints = question.weight > 0 ? question.weight : 1;
  if (
    answerValue === null ||
    answerValue === undefined ||
    (typeof answerValue === 'string' && answerValue.trim() === '') ||
    (Array.isArray(answerValue) && answerValue.length === 0)
  ) {
    return {
      question_id: question.id,
      is_correct: question.question_type === 'uraian' ? null : false,
      points_earned: 0,
      max_points: maxPoints,
    };
  }

  switch (question.question_type) {
    case 'pilihan_ganda':
    case 'benar_salah': {
      const correctOption = question.options.find((opt) => opt.is_correct);
      const expected =
        typeof question.correct_answer === 'string' && question.correct_answer
          ? question.correct_answer
          : correctOption?.id || correctOption?.label || '';
      const actual = typeof answerValue === 'string' ? answerValue : '';
      const isCorrect =
        expected !== '' &&
        (actual === expected ||
          (correctOption !== undefined &&
            (actual === correctOption.id || actual === correctOption.label)));
      return {
        question_id: question.id,
        is_correct: isCorrect,
        points_earned: isCorrect ? maxPoints : 0,
        max_points: maxPoints,
      };
    }
    case 'pilihan_ganda_kompleks': {
      const correctIds = question.options.filter((o) => o.is_correct).map((o) => o.id).sort();
      const selectedIds = Array.isArray(answerValue) ? [...new Set(answerValue)].sort() : [];
      if (correctIds.length === 0) {
        return { question_id: question.id, is_correct: false, points_earned: 0, max_points: maxPoints };
      }
      const exact =
        correctIds.length === selectedIds.length && correctIds.every((id, i) => id === selectedIds[i]);
      if (exact) {
        return { question_id: question.id, is_correct: true, points_earned: maxPoints, max_points: maxPoints };
      }
      const wrong = selectedIds.some((id) => !correctIds.includes(id));
      if (!wrong && selectedIds.length > 0) {
        return {
          question_id: question.id,
          is_correct: false,
          points_earned: Number(((selectedIds.length / correctIds.length) * maxPoints).toFixed(2)),
          max_points: maxPoints,
        };
      }
      return { question_id: question.id, is_correct: false, points_earned: 0, max_points: maxPoints };
    }
    case 'menjodohkan': {
      const pairs =
        typeof answerValue === 'object' && !Array.isArray(answerValue)
          ? (answerValue as Record<string, string>)
          : {};
      const expectedPairs = question.options.filter(
        (o) => Boolean(o.match_target && o.match_target.trim() !== ''),
      );
      if (expectedPairs.length === 0) {
        return { question_id: question.id, is_correct: false, points_earned: 0, max_points: maxPoints };
      }
      let matched = 0;
      for (const opt of expectedPairs) {
        const picked = String(pairs[opt.id] ?? '').trim();
        const target = String(opt.match_target ?? '').trim();
        if (picked !== '' && picked === target) matched++;
      }
      return {
        question_id: question.id,
        is_correct: matched === expectedPairs.length,
        points_earned: Number(((matched / expectedPairs.length) * maxPoints).toFixed(2)),
        max_points: maxPoints,
      };
    }
    case 'isian_singkat': {
      const expected = typeof question.correct_answer === 'string' ? normalizeText(question.correct_answer) : '';
      const variants = expected.split('|').map((s) => s.trim()).filter(Boolean);
      const actual = typeof answerValue === 'string' ? normalizeText(answerValue) : '';
      const isCorrect = variants.length > 0 && variants.includes(actual);
      return {
        question_id: question.id,
        is_correct: isCorrect,
        points_earned: isCorrect ? maxPoints : 0,
        max_points: maxPoints,
      };
    }
    case 'uraian': {
      const rubric =
        typeof question.correct_answer === 'string'
          ? question.correct_answer.split('|').map((k) => normalizeText(k)).filter(Boolean)
          : [];
      const actual = typeof answerValue === 'string' ? normalizeText(answerValue) : '';
      if (rubric.length > 0 && actual.length > 0) {
        const hits = rubric.filter((kw) => actual.includes(kw)).length;
        return {
          question_id: question.id,
          is_correct: hits === rubric.length,
          points_earned: Number(((hits / rubric.length) * maxPoints).toFixed(2)),
          max_points: maxPoints,
        };
      }
      return { question_id: question.id, is_correct: null, points_earned: 0, max_points: maxPoints };
    }
  }
}

function finalizeSessionServer(
  db: StoredDatabase,
  sessionId: string,
  targetStatus: 'selesai' | 'dihentikan_paksa' | 'diblokir',
) {
  const session = db.exam_sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const schedule = db.exam_schedules.find((sch) => sch.id === session.schedule_id);
  if (!schedule) return null;
  const bank = db.question_banks.find((b) => b.id === schedule.bank_id);
  const questions = db.questions.filter((q) => q.bank_id === schedule.bank_id);
  const kkm = schedule.kkm_override ?? bank?.kkm ?? 75;
  const now = new Date().toISOString();

  const sessionAnswers = db.exam_answers.filter((a) => a.session_id === session.id);
  const answerMap = new Map(sessionAnswers.map((a) => [a.question_id, a]));

  let totalPossible = 0;
  let totalEarned = 0;

  for (const q of questions) {
    const existingAnswer = answerMap.get(q.id);
    const graded = gradeQuestionServer(q, existingAnswer?.answer_value ?? null);
    totalPossible += graded.max_points;
    totalEarned += graded.points_earned;
    if (existingAnswer) {
      existingAnswer.is_correct = graded.is_correct;
      existingAnswer.points_earned = graded.points_earned;
      existingAnswer.updated_at = now;
    }
  }

  totalEarned = Number(totalEarned.toFixed(2));
  const percentage = totalPossible > 0 ? Number(((totalEarned / totalPossible) * 100).toFixed(2)) : 0;
  const isPassed = percentage >= kkm;

  session.status = targetStatus;
  session.finished_at = now;
  session.last_active_at = now;
  session.updated_at = now;

  const startedMs = session.started_at ? new Date(session.started_at).getTime() : Date.now();
  const durationSeconds = Math.max(1, Math.round((Date.now() - startedMs) / 1000));

  const existingResult = db.exam_results.find((r) => r.session_id === session.id);
  if (existingResult) {
    existingResult.score = totalEarned;
    existingResult.max_score = totalPossible;
    existingResult.percentage = percentage;
    existingResult.kkm = kkm;
    existingResult.is_passed = isPassed;
    existingResult.finished_at = now;
    existingResult.duration_seconds = durationSeconds;
    existingResult.updated_at = now;
    return existingResult;
  }

  const newResult = {
    id: `res-${crypto.randomUUID().slice(0, 8)}`,
    session_id: session.id,
    schedule_id: schedule.id,
    participant_id: session.participant_id,
    score: totalEarned,
    max_score: totalPossible,
    percentage,
    kkm,
    is_passed: isPassed,
    started_at: session.started_at || now,
    finished_at: now,
    duration_seconds: durationSeconds,
    created_at: now,
    updated_at: now,
  };
  db.exam_results.push(newResult);
  return newResult;
}

function appendAuditLog(
  db: StoredDatabase,
  actor: NonNullable<AuthenticatedRequest['authUser']>,
  action: string,
  targetType: string,
  targetId: string,
  details: string,
) {
  db.audit_logs.unshift({
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    actor_id: actor.id,
    actor_name: actor.full_name,
    actor_role: actor.role,
    action,
    target_type: targetType,
    target_id: targetId,
    details,
    created_at: new Date().toISOString(),
  });
  if (db.audit_logs.length > 500) {
    db.audit_logs = db.audit_logs.slice(0, 500);
  }
}

function seededShuffleIds(ids: string[], seed: string): string[] {
  const copy = [...ids];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let i = copy.length - 1; i > 0; i--) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const j = Math.abs(hash) % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function buildSessionReviewServer(
  db: StoredDatabase,
  session: StoredDatabase['exam_sessions'][number],
  schedule: StoredDatabase['exam_schedules'][number],
  bank: StoredDatabase['question_banks'][number],
  participant: StoredDatabase['participants'][number],
  includeExplanation: boolean,
) {
  const bankQuestions = db.questions.filter((q) => q.bank_id === schedule.bank_id);
  const qMap = new Map(bankQuestions.map((q) => [q.id, q]));
  const orderedIds =
    Array.isArray(session.question_order) && session.question_order.length > 0
      ? session.question_order
      : [...bankQuestions].sort((a, b) => a.order_index - b.order_index).map((q) => q.id);
  const answerMap = new Map(
    db.exam_answers.filter((a) => a.session_id === session.id).map((a) => [a.question_id, a]),
  );

  const items = orderedIds
    .map((id) => qMap.get(id))
    .filter((q): q is StoredQuestion => Boolean(q))
    .map((q, idx) => {
      const optionsSource =
        schedule.shuffle_options && q.question_type !== 'benar_salah'
          ? seededShuffleIds(
              q.options.map((o) => o.id),
              `${session.id}:${q.id}`,
            )
              .map((oid) => q.options.find((o) => o.id === oid)!)
              .filter(Boolean)
          : q.options;

      const relabeled = relabelShuffledOptions(q.question_type, optionsSource);
      const ans = answerMap.get(q.id);
      const isCorrect =
        ans !== undefined
          ? ans.is_correct
          : q.question_type === 'uraian'
            ? null
            : false;

      return {
        question_id: q.id,
        number: idx + 1,
        question_type: q.question_type,
        prompt: q.prompt,
        media_url: q.media_url,
        weight: q.weight,
        options: relabeled.map((o) => ({
          id: o.id,
          label: o.label,
          option_text: o.option_text,
          ...(includeExplanation
            ? { match_target: o.match_target, is_correct: o.is_correct }
            : {}),
        })),
        answer_value: ans?.answer_value ?? null,
        is_flagged: Boolean(ans?.is_flagged),
        is_correct: isCorrect,
        points_earned: ans?.points_earned ?? 0,
        ...(includeExplanation
          ? { correct_answer: q.correct_answer, explanation: q.explanation }
          : {}),
      };
    });

  const result = db.exam_results.find((r) => r.session_id === session.id) || null;

  return {
    session,
    result,
    participant: sanitizeParticipant(participant),
    schedule,
    bank,
    can_show_explanation: includeExplanation,
    items,
  };
}

function refreshExpiredAutoTokens(db: StoredDatabase): boolean {
  let changed = false;
  const nowMs = Date.now();
  for (const tok of db.exam_tokens) {
    if (tok.is_active && tok.auto_refresh_minutes > 0 && new Date(tok.expires_at).getTime() <= nowMs) {
      tok.token_code = generateTokenCode(6);
      tok.created_at = new Date(nowMs).toISOString();
      tok.expires_at = new Date(nowMs + tok.validity_minutes * 60 * 1000).toISOString();
      tok.updated_at = tok.created_at;
      changed = true;
    }
  }
  return changed;
}

function sanitizeUser(u: StoredDatabase['user_profiles'][number]) {
  return {
    id: u.id,
    full_name: u.full_name,
    email: u.email,
    username: u.username,
    role: u.role,
    unit: u.unit,
    is_active: u.is_active,
    permissions: u.permissions,
    last_login_at: u.last_login_at,
    created_at: u.created_at,
    updated_at: u.updated_at,
  };
}

function sanitizeParticipant(p: StoredDatabase['participants'][number]) {
  return {
    id: p.id,
    full_name: p.full_name,
    participant_code: p.participant_code,
    unit: p.unit,
    class_name: p.class_name,
    category: p.category,
    username: p.username,
    is_active: p.is_active,
    has_password: Boolean(p.password_hash),
    created_at: p.created_at,
    updated_at: p.updated_at,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));

  // CSRF / Origin validation for cookie-authenticated mutations
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const authHeader = req.headers.authorization;
      const requestedWith = req.headers['x-requested-with'];
      const origin = req.headers.origin;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      if (!authHeader && !requestedWith) {
        if (origin && host) {
          try {
            const originHost = new URL(origin).host;
            if (originHost !== host) {
              res.status(403).json({ error: 'Origin tidak diizinkan.' });
              return;
            }
          } catch {
            res.status(403).json({ error: 'Header origin tidak valid.' });
            return;
          }
        }
      }
    }
    next();
  });

  type AuthResolveResult =
    | { ok: true; user: NonNullable<AuthenticatedRequest['authUser']> }
    | { ok: false; status: number; error: string };

  const resolveAuthUser = (req: Request): AuthResolveResult => {
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = bearer || cookies[COOKIE_NAME] || null;
    if (!rawToken) {
      return { ok: false, status: 401, error: 'Sesi tidak ditemukan. Silakan login terlebih dahulu.' };
    }
    const payload = verifySessionToken(rawToken);
    if (!payload) {
      return { ok: false, status: 401, error: 'Sesi telah kedaluwarsa. Silakan login ulang.' };
    }

    const db = loadDatabase();
    if (payload.role === 'peserta') {
      const participant = db.participants.find((p) => p.id === payload.sub);
      if (!participant) {
        return { ok: false, status: 401, error: 'Akun peserta tidak ditemukan.' };
      }
      if (!participant.is_active) {
        return { ok: false, status: 403, error: 'Akun peserta dinonaktifkan.' };
      }
      return {
        ok: true,
        user: {
          id: participant.id,
          full_name: participant.full_name,
          username: participant.username,
          role: 'peserta',
          unit: participant.unit,
          class_name: participant.class_name,
          participant_code: participant.participant_code,
          category: participant.category,
          permissions: ['student:exam'],
        },
      };
    }

    const staff = db.user_profiles.find((u) => u.id === payload.sub);
    if (!staff) {
      return { ok: false, status: 401, error: 'Akun pengguna tidak ditemukan.' };
    }
    if (!staff.is_active) {
      return { ok: false, status: 403, error: 'Akun pengguna dinonaktifkan.' };
    }
    return {
      ok: true,
      user: {
        id: staff.id,
        full_name: staff.full_name,
        username: staff.username,
        email: staff.email,
        role: staff.role,
        unit: staff.unit,
        permissions: staff.permissions,
      },
    };
  };

  // Auth extraction middleware
  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const resolved = resolveAuthUser(req);
    if (!resolved.ok) {
      res.status(resolved.status).json({ error: resolved.error });
      return;
    }
    req.authUser = resolved.user;
    next();
  };

  const requireRole = (roles: UserRole[]) => {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      if (!req.authUser || !roles.includes(req.authUser.role)) {
        res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
        return;
      }
      next();
    };
  };

  // ==================== PUBLIC & AUTH ROUTES ====================

  app.get('/api/public/school-profile', (_req: Request, res: Response) => {
    const db = loadDatabase();
    res.json({
      school_name: db.school_profile.school_name,
      app_name: db.school_profile.app_name,
      logo_url: db.school_profile.logo_url,
      system_info: db.school_profile.system_info,
      address: db.school_profile.address,
    });
  });

  app.get('/api/auth/claim-status', (_req: Request, res: Response) => {
    const db = loadDatabase();
    const admin = db.user_profiles.find((u) => u.role === 'administrator');
    res.json({
      admin_claimed: Boolean(admin?.password_hash),
      admin_username: admin?.username || 'admin',
      admin_email: admin?.email || 'admin@aljannah.sch.id',
    });
  });

  app.post('/api/auth/claim-admin', (req: Request, res: Response) => {
    const { password } = req.body as { password?: string };
    if (!password || typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Kata sandi administrator minimal 8 karakter.' });
      return;
    }
    const db = loadDatabase();
    const admin = db.user_profiles.find((u) => u.role === 'administrator');
    if (!admin) {
      res.status(404).json({ error: 'Akun administrator tidak ditemukan.' });
      return;
    }
    if (admin.password_hash) {
      res.status(409).json({ error: 'Kata sandi administrator sudah diaktivasi sebelumnya.' });
      return;
    }
    admin.password_hash = hashPassword(password);
    admin.last_login_at = new Date().toISOString();
    admin.updated_at = admin.last_login_at;
    saveDatabase(db);

    const token = signSessionToken({
      sub: admin.id,
      role: 'administrator',
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });
    setSessionCookie(res, token);
    res.json({
      token,
      user: {
        id: admin.id,
        full_name: admin.full_name,
        username: admin.username,
        email: admin.email,
        role: admin.role,
        unit: admin.unit,
        permissions: admin.permissions,
      },
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    if (!identifier || !password) {
      res.status(400).json({ error: 'Username/email dan kata sandi wajib diisi.' });
      return;
    }
    const key = identifier.trim().toLowerCase();
    const db = loadDatabase();

    // 1. Check staff user_profiles
    const staff = db.user_profiles.find(
      (u) => u.username.toLowerCase() === key || u.email.toLowerCase() === key,
    );
    if (staff) {
      if (!staff.is_active) {
        res.status(403).json({ error: 'Akun Anda dinonaktifkan. Hubungi Administrator.' });
        return;
      }
      if (!staff.password_hash) {
        res.status(401).json({
          error:
            'Akun ini belum memiliki kata sandi yang diaktivasi. Aktivasi kata sandi atau hubungi Administrator.',
        });
        return;
      }
      if (!verifyPassword(password, staff.password_hash)) {
        res.status(401).json({ error: 'Username/email atau kata sandi salah.' });
        return;
      }
      staff.last_login_at = new Date().toISOString();
      saveDatabase(db);
      const token = signSessionToken({
        sub: staff.id,
        role: staff.role,
        exp: Date.now() + 12 * 60 * 60 * 1000,
      });
      setSessionCookie(res, token);
      res.json({
        token,
        user: {
          id: staff.id,
          full_name: staff.full_name,
          username: staff.username,
          email: staff.email,
          role: staff.role,
          unit: staff.unit,
          permissions: staff.permissions,
        },
      });
      return;
    }

    // 2. Check participants
    const participant = db.participants.find(
      (p) => p.username.toLowerCase() === key || p.participant_code.toLowerCase() === key,
    );
    if (participant) {
      if (!participant.is_active) {
        res.status(403).json({ error: 'Akun peserta Anda dinonaktifkan. Hubungi pengawas/admin.' });
        return;
      }
      if (!participant.password_hash || !verifyPassword(password, participant.password_hash)) {
        res.status(401).json({ error: 'Username/kode peserta atau kata sandi salah.' });
        return;
      }
      const token = signSessionToken({
        sub: participant.id,
        role: 'peserta',
        exp: Date.now() + 12 * 60 * 60 * 1000,
      });
      setSessionCookie(res, token);
      res.json({
        token,
        user: {
          id: participant.id,
          full_name: participant.full_name,
          username: participant.username,
          role: 'peserta' as const,
          unit: participant.unit,
          class_name: participant.class_name,
          participant_code: participant.participant_code,
          category: participant.category,
          permissions: ['student:exam'],
        },
      });
      return;
    }

    res.status(401).json({ error: 'Username/email atau kata sandi salah.' });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req: Request, res: Response) => {
    const resolved = resolveAuthUser(req);
    if (!resolved.ok) {
      res.json({ user: null });
      return;
    }
    res.json({ user: resolved.user });
  });

  // ==================== DASHBOARD & SCHOOL PROFILE ====================

  app.get(
    '/api/dashboard',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      if (refreshExpiredAutoTokens(db)) saveDatabase(db);

      const unitFilter = req.query.unit as string | undefined;
      const yearFilter = req.query.academic_year_id as string | undefined;
      const semesterFilter = req.query.semester_id as string | undefined;

      const userUnit = req.authUser!.unit;
      const effectiveUnit =
        userUnit !== 'Semua Unit'
          ? userUnit
          : unitFilter && unitFilter !== 'Semua'
            ? unitFilter
            : undefined;

      const participants = db.participants.filter((p) =>
        effectiveUnit ? p.unit === effectiveUnit : true,
      );
      const participantUnitMap = new Map(db.participants.map((p) => [p.id, p.unit]));
      const banks = db.question_banks.filter(
        (b) =>
          (effectiveUnit ? b.unit === effectiveUnit || b.unit === 'Semua Unit' : true) &&
          (yearFilter && yearFilter !== 'Semua' ? b.academic_year_id === yearFilter : true) &&
          (semesterFilter && semesterFilter !== 'Semua' ? b.semester_id === semesterFilter : true),
      );
      const schedules = db.exam_schedules.filter(
        (s) =>
          (effectiveUnit ? s.unit === effectiveUnit || s.unit === 'Semua Unit' : true) &&
          (yearFilter && yearFilter !== 'Semua' ? s.academic_year_id === yearFilter : true) &&
          (semesterFilter && semesterFilter !== 'Semua' ? s.semester_id === semesterFilter : true),
      );
      const scheduleIds = new Set(schedules.map((s) => s.id));
      const tokens = db.exam_tokens.filter(
        (t) =>
          scheduleIds.has(t.schedule_id) &&
          t.is_active &&
          new Date(t.expires_at).getTime() > Date.now(),
      );
      const sessions = db.exam_sessions.filter(
        (s) =>
          scheduleIds.has(s.schedule_id) &&
          (effectiveUnit ? participantUnitMap.get(s.participant_id) === effectiveUnit : true),
      );
      const results = db.exam_results.filter(
        (r) =>
          scheduleIds.has(r.schedule_id) &&
          (effectiveUnit ? participantUnitMap.get(r.participant_id) === effectiveUnit : true),
      );

      res.json({
        participants: participants.map(sanitizeParticipant),
        question_banks: banks,
        exam_schedules: schedules,
        active_tokens_count: tokens.length,
        exam_sessions: sessions,
        exam_results: results,
        academic_years: db.academic_years,
        semesters: db.semesters,
        school_profile: db.school_profile,
      });
    },
  );

  app.get('/api/school-profile', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
    const db = loadDatabase();
    res.json({
      school_profile: db.school_profile,
      academic_years: db.academic_years,
      semesters: db.semesters,
    });
  });

  app.put(
    '/api/school-profile',
    requireAuth,
    requireRole(['administrator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const body = req.body as Partial<StoredDatabase['school_profile']>;
      db.school_profile = {
        ...db.school_profile,
        school_name: body.school_name ?? db.school_profile.school_name,
        app_name: body.app_name ?? db.school_profile.app_name,
        address: body.address ?? db.school_profile.address,
        logo_url: body.logo_url ?? db.school_profile.logo_url,
        email: body.email ?? db.school_profile.email,
        phone: body.phone ?? db.school_profile.phone,
        website: body.website ?? db.school_profile.website,
        system_info: body.system_info ?? db.school_profile.system_info,
        active_academic_year_id:
          body.active_academic_year_id ?? db.school_profile.active_academic_year_id,
        active_semester_id: body.active_semester_id ?? db.school_profile.active_semester_id,
        updated_at: new Date().toISOString(),
      };
      // Sync is_active flags
      for (const ay of db.academic_years) {
        ay.is_active = ay.id === db.school_profile.active_academic_year_id;
      }
      for (const sem of db.semesters) {
        sem.is_active = sem.id === db.school_profile.active_semester_id;
      }
      appendAuditLog(
        db,
        req.authUser!,
        'UPDATE_SCHOOL_PROFILE',
        'school_profile',
        db.school_profile.id,
        `Memperbarui profil instansi ${db.school_profile.school_name}`,
      );
      saveDatabase(db);
      res.json({
        school_profile: db.school_profile,
        academic_years: db.academic_years,
        semesters: db.semesters,
      });
    },
  );

  app.post(
    '/api/academic-years',
    requireAuth,
    requireRole(['administrator']),
    (req: AuthenticatedRequest, res: Response) => {
      const { name } = req.body as { name?: string };
      if (!name?.trim()) {
        res.status(400).json({ error: 'Nama tahun ajaran wajib diisi.' });
        return;
      }
      const db = loadDatabase();
      const now = new Date().toISOString();
      const ayId = `ay-${crypto.randomUUID().slice(0, 6)}`;
      db.academic_years.unshift({
        id: ayId,
        name: name.trim(),
        is_active: false,
        created_at: now,
        updated_at: now,
      });
      db.semesters.push(
        { id: `sem-${ayId}-1`, academic_year_id: ayId, name: 'Ganjil', is_active: false, created_at: now, updated_at: now },
        { id: `sem-${ayId}-2`, academic_year_id: ayId, name: 'Genap', is_active: false, created_at: now, updated_at: now },
      );
      saveDatabase(db);
      res.status(201).json({ academic_years: db.academic_years, semesters: db.semesters });
    },
  );

  // ==================== PARTICIPANTS ROUTES ====================

  app.get(
    '/api/participants',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const userUnit = req.authUser!.unit;
      const list = db.participants
        .filter((p) => (userUnit === 'Semua Unit' ? true : p.unit === userUnit))
        .map(sanitizeParticipant);
      res.json({ participants: list });
    },
  );

  app.post(
    '/api/participants',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const {
        full_name,
        participant_code,
        unit,
        class_name,
        category,
        username,
        password,
        is_active,
      } = req.body as {
        full_name?: string;
        participant_code?: string;
        unit?: EducationUnit;
        class_name?: string;
        category?: 'Siswa' | 'Guru';
        username?: string;
        password?: string;
        is_active?: boolean;
      };

      const resolvedCategory: 'Siswa' | 'Guru' = category === 'Guru' ? 'Guru' : 'Siswa';
      const trimmedClass = (class_name || '').trim();
      if (
        !full_name?.trim() ||
        !participant_code?.trim() ||
        !unit ||
        (resolvedCategory === 'Siswa' && !trimmedClass) ||
        !username?.trim()
      ) {
        res.status(400).json({
          error:
            resolvedCategory === 'Siswa'
              ? 'Semua kolom wajib peserta (termasuk kelas untuk siswa) harus diisi.'
              : 'Nama, kode peserta, unit, dan username wajib diisi.',
        });
        return;
      }

      const db = loadDatabase();
      const dupCode = db.participants.some(
        (p) => p.participant_code.toLowerCase() === participant_code.trim().toLowerCase(),
      );
      if (dupCode) {
        res.status(409).json({ error: 'Kode peserta sudah terdaftar.' });
        return;
      }
      const dupUser = db.participants.some(
        (p) => p.username.toLowerCase() === username.trim().toLowerCase(),
      );
      if (dupUser) {
        res.status(409).json({ error: 'Username peserta sudah digunakan.' });
        return;
      }

      const now = new Date().toISOString();
      const created = {
        id: `prt-${crypto.randomUUID().slice(0, 8)}`,
        full_name: full_name.trim(),
        participant_code: participant_code.trim(),
        unit,
        class_name: trimmedClass,
        category: resolvedCategory,
        username: username.trim().toLowerCase(),
        is_active: is_active !== undefined ? Boolean(is_active) : true,
        password_hash: password && password.length >= 6 ? hashPassword(password) : null,
        created_at: now,
        updated_at: now,
      };
      db.participants.unshift(created);
      appendAuditLog(
        db,
        req.authUser!,
        'CREATE_PARTICIPANT',
        'participant',
        created.id,
        `Menambahkan peserta ${created.full_name} (${created.participant_code})`,
      );
      saveDatabase(db);
      res.status(201).json({ participant: sanitizeParticipant(created) });
    },
  );

  app.post(
    '/api/participants/import',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const { rows } = req.body as {
        rows?: {
          full_name: string;
          participant_code: string;
          unit: EducationUnit;
          class_name: string;
          category: 'Siswa' | 'Guru';
          username: string;
          password: string;
          is_active: boolean;
        }[];
      };
      if (!Array.isArray(rows) || rows.length === 0) {
        res.status(400).json({ error: 'Tidak ada data valid untuk diimpor.' });
        return;
      }
      const db = loadDatabase();
      const now = new Date().toISOString();
      let inserted = 0;

      for (const r of rows) {
        const exists = db.participants.some(
          (p) =>
            p.participant_code.toLowerCase() === r.participant_code.toLowerCase() ||
            p.username.toLowerCase() === r.username.toLowerCase(),
        );
        if (exists) continue;
        db.participants.unshift({
          id: `prt-${crypto.randomUUID().slice(0, 8)}`,
          full_name: r.full_name.trim(),
          participant_code: r.participant_code.trim(),
          unit: r.unit,
          class_name: (r.class_name || '').trim(),
          category: r.category,
          username: r.username.trim().toLowerCase(),
          is_active: Boolean(r.is_active),
          password_hash: r.password ? hashPassword(r.password) : null,
          created_at: now,
          updated_at: now,
        });
        inserted++;
      }

      appendAuditLog(
        db,
        req.authUser!,
        'IMPORT_PARTICIPANTS',
        'participant',
        'batch',
        `Mengimpor ${inserted} peserta dari Excel`,
      );
      saveDatabase(db);
      res.status(201).json({ inserted });
    },
  );

  app.put(
    '/api/participants/:id',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const target = db.participants.find((p) => p.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Peserta tidak ditemukan.' });
        return;
      }
      const body = req.body as Partial<typeof target & { password?: string }>;
      if (body.participant_code) {
        const dup = db.participants.some(
          (p) =>
            p.id !== target.id &&
            p.participant_code.toLowerCase() === body.participant_code!.trim().toLowerCase(),
        );
        if (dup) {
          res.status(409).json({ error: 'Kode peserta sudah digunakan peserta lain.' });
          return;
        }
        target.participant_code = body.participant_code.trim();
      }
      if (body.username) {
        const dup = db.participants.some(
          (p) =>
            p.id !== target.id &&
            p.username.toLowerCase() === body.username!.trim().toLowerCase(),
        );
        if (dup) {
          res.status(409).json({ error: 'Username sudah digunakan peserta lain.' });
          return;
        }
        target.username = body.username.trim().toLowerCase();
      }
      if (body.full_name) target.full_name = body.full_name.trim();
      if (body.unit) target.unit = body.unit;
      if (body.category) target.category = body.category === 'Guru' ? 'Guru' : 'Siswa';
      if (body.class_name !== undefined) target.class_name = body.class_name.trim();
      if (target.category === 'Siswa' && !target.class_name) {
        res.status(400).json({ error: 'Kelas wajib diisi untuk peserta dengan status Siswa.' });
        return;
      }
      if (body.is_active !== undefined) target.is_active = Boolean(body.is_active);
      if (body.password && body.password.length >= 6) {
        target.password_hash = hashPassword(body.password);
      }
      target.updated_at = new Date().toISOString();

      appendAuditLog(
        db,
        req.authUser!,
        'UPDATE_PARTICIPANT',
        'participant',
        target.id,
        `Memperbarui peserta ${target.full_name}`,
      );
      saveDatabase(db);
      res.json({ participant: sanitizeParticipant(target) });
    },
  );

  app.post(
    '/api/participants/:id/reset-password',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const { new_password } = req.body as { new_password?: string };
      if (!new_password || new_password.length < 6) {
        res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
        return;
      }
      const db = loadDatabase();
      const target = db.participants.find((p) => p.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Peserta tidak ditemukan.' });
        return;
      }
      target.password_hash = hashPassword(new_password);
      target.updated_at = new Date().toISOString();
      appendAuditLog(
        db,
        req.authUser!,
        'RESET_PARTICIPANT_PASSWORD',
        'participant',
        target.id,
        `Mereset password peserta ${target.full_name}`,
      );
      saveDatabase(db);
      res.json({ participant: sanitizeParticipant(target) });
    },
  );

  app.delete(
    '/api/participants/:id',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const idx = db.participants.findIndex((p) => p.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Peserta tidak ditemukan.' });
        return;
      }
      const [removed] = db.participants.splice(idx, 1);
      appendAuditLog(
        db,
        req.authUser!,
        'DELETE_PARTICIPANT',
        'participant',
        removed.id,
        `Menghapus peserta ${removed.full_name} (${removed.participant_code})`,
      );
      saveDatabase(db);
      res.json({ ok: true });
    },
  );

  // ==================== USER MANAGEMENT (ADMINISTRATOR ONLY) ====================

  app.get(
    '/api/users',
    requireAuth,
    requireRole(['administrator']),
    (_req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      res.json({ users: db.user_profiles.map(sanitizeUser) });
    },
  );

  app.post(
    '/api/users',
    requireAuth,
    requireRole(['administrator']),
    (req: AuthenticatedRequest, res: Response) => {
      const { full_name, email, username, role, password, is_active } = req.body as {
        full_name?: string;
        email?: string;
        username?: string;
        role?: 'administrator' | 'operator';
        unit?: 'Semua Unit';
        password?: string;
        is_active?: boolean;
      };
      if (!full_name?.trim() || !email?.trim() || !username?.trim() || !role) {
        res.status(400).json({ error: 'Semua kolom pengguna wajib diisi.' });
        return;
      }
      if (role !== 'administrator' && role !== 'operator') {
        res.status(400).json({ error: 'Role pengguna hanya boleh Administrator atau Operator Soal.' });
        return;
      }
      if (!password || password.length < 8) {
        res.status(400).json({ error: 'Kata sandi pengguna minimal 8 karakter.' });
        return;
      }
      const db = loadDatabase();
      const dup = db.user_profiles.some(
        (u) =>
          u.email.toLowerCase() === email.trim().toLowerCase() ||
          u.username.toLowerCase() === username.trim().toLowerCase(),
      );
      if (dup) {
        res.status(409).json({ error: 'Email atau username sudah terdaftar.' });
        return;
      }
      const now = new Date().toISOString();
      const newUser = {
        id: `usr-${crypto.randomUUID().slice(0, 8)}`,
        full_name: full_name.trim(),
        email: email.trim().toLowerCase(),
        username: username.trim().toLowerCase(),
        role,
        unit: 'Semua Unit' as const,
        is_active: is_active !== undefined ? Boolean(is_active) : true,
        permissions:
          role === 'administrator'
            ? ['all']
            : ['participants:read', 'banks:manage', 'schedules:manage', 'monitoring:read', 'results:read'],
        password_hash: hashPassword(password),
        last_login_at: null,
        created_at: now,
        updated_at: now,
      };
      db.user_profiles.unshift(newUser);
      appendAuditLog(
        db,
        req.authUser!,
        'CREATE_USER',
        'user',
        newUser.id,
        `Menambahkan pengguna ${newUser.full_name} (${newUser.role === 'administrator' ? 'Administrator' : 'Operator Soal'})`,
      );
      saveDatabase(db);
      res.status(201).json({ user: sanitizeUser(newUser) });
    },
  );

  app.put(
    '/api/users/:id',
    requireAuth,
    requireRole(['administrator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const target = db.user_profiles.find((u) => u.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      const body = req.body as Partial<typeof target>;
      if (body.role !== undefined && body.role !== 'administrator' && body.role !== 'operator') {
        res.status(400).json({ error: 'Role pengguna hanya boleh Administrator atau Operator Soal.' });
        return;
      }
      if (body.full_name) target.full_name = body.full_name.trim();
      if (body.email) target.email = body.email.trim().toLowerCase();
      if (body.username) target.username = body.username.trim().toLowerCase();
      if (body.role) {
        target.role = body.role;
        target.permissions =
          body.role === 'administrator'
            ? ['all']
            : ['participants:read', 'banks:manage', 'schedules:manage', 'monitoring:read', 'results:read'];
      }
      target.unit = 'Semua Unit';
      if (body.is_active !== undefined) target.is_active = Boolean(body.is_active);
      if (Array.isArray(body.permissions)) target.permissions = body.permissions;
      target.updated_at = new Date().toISOString();

      appendAuditLog(
        db,
        req.authUser!,
        'UPDATE_USER',
        'user',
        target.id,
        `Memperbarui data pengguna ${target.full_name}`,
      );
      saveDatabase(db);
      res.json({ user: sanitizeUser(target) });
    },
  );

  app.post(
    '/api/users/:id/reset-password',
    requireAuth,
    requireRole(['administrator']),
    (req: AuthenticatedRequest, res: Response) => {
      const { new_password } = req.body as { new_password?: string };
      if (!new_password || new_password.length < 8) {
        res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
        return;
      }
      const db = loadDatabase();
      const target = db.user_profiles.find((u) => u.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      target.password_hash = hashPassword(new_password);
      target.updated_at = new Date().toISOString();
      appendAuditLog(
        db,
        req.authUser!,
        'RESET_USER_PASSWORD',
        'user',
        target.id,
        `Mereset kata sandi pengguna ${target.full_name}`,
      );
      saveDatabase(db);
      res.json({ user: sanitizeUser(target) });
    },
  );

  app.delete(
    '/api/users/:id',
    requireAuth,
    requireRole(['administrator']),
    (req: AuthenticatedRequest, res: Response) => {
      if (req.params.id === req.authUser!.id) {
        res.status(400).json({ error: 'Anda tidak dapat menghapus akun yang sedang aktif.' });
        return;
      }
      const db = loadDatabase();
      const idx = db.user_profiles.findIndex((u) => u.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }
      const [removed] = db.user_profiles.splice(idx, 1);
      appendAuditLog(
        db,
        req.authUser!,
        'DELETE_USER',
        'user',
        removed.id,
        `Menghapus pengguna ${removed.full_name}`,
      );
      saveDatabase(db);
      res.json({ ok: true });
    },
  );

  // ==================== QUESTION BANKS & QUESTIONS ====================

  app.get(
    '/api/question-banks',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const userUnit = req.authUser!.unit;
      const banks = db.question_banks
        .filter((b) => (userUnit === 'Semua Unit' ? true : b.unit === userUnit || b.unit === 'Semua Unit'))
        .map((b) => ({
          ...b,
          question_count: db.questions.filter((q) => q.bank_id === b.id).length,
        }));
      res.json({
        question_banks: banks,
        academic_years: db.academic_years,
        semesters: db.semesters,
      });
    },
  );

  app.post(
    '/api/question-banks',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as Partial<StoredDatabase['question_banks'][number]>;
      if (!body.name?.trim() || !body.code?.trim() || !body.unit || !body.subject?.trim()) {
        res.status(400).json({ error: 'Nama, kode, unit, dan mata pelajaran bank soal wajib diisi.' });
        return;
      }
      const db = loadDatabase();
      if (db.question_banks.some((b) => b.code.toLowerCase() === body.code!.trim().toLowerCase())) {
        res.status(409).json({ error: 'Kode bank soal sudah digunakan.' });
        return;
      }
      const now = new Date().toISOString();
      const created = {
        id: `bank-${crypto.randomUUID().slice(0, 8)}`,
        code: body.code.trim().toUpperCase(),
        name: body.name.trim(),
        exam_title: body.exam_title?.trim() || body.name.trim(),
        description: body.description?.trim() || '',
        unit: body.unit,
        subject: body.subject.trim(),
        class_name: body.class_name?.trim() || 'Umum',
        academic_year_id: body.academic_year_id || db.school_profile.active_academic_year_id,
        semester_id: body.semester_id || db.school_profile.active_semester_id,
        kkm: Number(body.kkm ?? 75),
        status: body.status || 'aktif',
        created_by: req.authUser!.id,
        created_at: now,
        updated_at: now,
      };
      db.question_banks.unshift(created);
      appendAuditLog(
        db,
        req.authUser!,
        'CREATE_QUESTION_BANK',
        'question_bank',
        created.id,
        `Membuat bank soal ${created.name} (${created.code})`,
      );
      saveDatabase(db);
      res.status(201).json({ question_bank: { ...created, question_count: 0 } });
    },
  );

  app.put(
    '/api/question-banks/:id',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const bank = db.question_banks.find((b) => b.id === req.params.id);
      if (!bank) {
        res.status(404).json({ error: 'Bank soal tidak ditemukan.' });
        return;
      }
      const body = req.body as Partial<typeof bank>;
      if (body.name) bank.name = body.name.trim();
      if (body.code) bank.code = body.code.trim().toUpperCase();
      if (body.exam_title !== undefined) bank.exam_title = body.exam_title.trim();
      if (body.description !== undefined) bank.description = body.description.trim();
      if (body.unit) bank.unit = body.unit;
      if (body.subject) bank.subject = body.subject.trim();
      if (body.class_name) bank.class_name = body.class_name.trim();
      if (body.academic_year_id) bank.academic_year_id = body.academic_year_id;
      if (body.semester_id) bank.semester_id = body.semester_id;
      if (body.kkm !== undefined) bank.kkm = Number(body.kkm);
      if (body.status) bank.status = body.status;
      bank.updated_at = new Date().toISOString();
      saveDatabase(db);
      res.json({
        question_bank: {
          ...bank,
          question_count: db.questions.filter((q) => q.bank_id === bank.id).length,
        },
      });
    },
  );

  app.post(
    '/api/question-banks/:id/duplicate',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const source = db.question_banks.find((b) => b.id === req.params.id);
      if (!source) {
        res.status(404).json({ error: 'Bank soal tidak ditemukan.' });
        return;
      }
      const now = new Date().toISOString();
      const newBankId = `bank-${crypto.randomUUID().slice(0, 8)}`;
      const clonedBank = {
        ...source,
        id: newBankId,
        code: `${source.code}-COPY-${crypto.randomInt(10, 99)}`,
        name: `${source.name} (Salinan)`,
        created_by: req.authUser!.id,
        created_at: now,
        updated_at: now,
      };
      db.question_banks.unshift(clonedBank);

      const sourceQuestions = db.questions.filter((q) => q.bank_id === source.id);
      for (const sq of sourceQuestions) {
        const newQId = `q-${crypto.randomUUID().slice(0, 8)}`;
        db.questions.push({
          ...sq,
          id: newQId,
          bank_id: newBankId,
          options: sq.options.map((o) => ({
            ...o,
            id: `opt-${crypto.randomUUID().slice(0, 8)}`,
            question_id: newQId,
          })),
          created_at: now,
          updated_at: now,
        });
      }
      saveDatabase(db);
      res.status(201).json({
        question_bank: { ...clonedBank, question_count: sourceQuestions.length },
      });
    },
  );

  app.delete(
    '/api/question-banks/:id',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const idx = db.question_banks.findIndex((b) => b.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Bank soal tidak ditemukan.' });
        return;
      }
      const [removed] = db.question_banks.splice(idx, 1);
      db.questions = db.questions.filter((q) => q.bank_id !== removed.id);
      appendAuditLog(
        db,
        req.authUser!,
        'DELETE_QUESTION_BANK',
        'question_bank',
        removed.id,
        `Menghapus bank soal ${removed.name}`,
      );
      saveDatabase(db);
      res.json({ ok: true });
    },
  );

  app.get(
    '/api/question-banks/:id/questions',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const bank = db.question_banks.find((b) => b.id === req.params.id);
      if (!bank) {
        res.status(404).json({ error: 'Bank soal tidak ditemukan.' });
        return;
      }
      const questions = db.questions
        .filter((q) => q.bank_id === bank.id)
        .sort((a, b) => a.order_index - b.order_index);
      res.json({ bank, questions });
    },
  );

  app.post(
    '/api/question-banks/:id/questions',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const bank = db.question_banks.find((b) => b.id === req.params.id);
      if (!bank) {
        res.status(404).json({ error: 'Bank soal tidak ditemukan.' });
        return;
      }
      const body = req.body as Partial<StoredQuestion>;
      if (!body.prompt?.trim() || !body.question_type) {
        res.status(400).json({ error: 'Pertanyaan dan jenis soal wajib diisi.' });
        return;
      }
      const now = new Date().toISOString();
      const qId = `q-${crypto.randomUUID().slice(0, 8)}`;
      const existingCount = db.questions.filter((q) => q.bank_id === bank.id).length;
      const newQ: StoredQuestion = {
        id: qId,
        bank_id: bank.id,
        question_type: body.question_type,
        prompt: body.prompt.trim(),
        media_url: body.media_url,
        options: (body.options || []).map((o, idx) => ({
          id: o.id || `opt-${crypto.randomUUID().slice(0, 8)}`,
          question_id: qId,
          label: o.label,
          option_text: o.option_text,
          match_target: o.match_target,
          is_correct: Boolean(o.is_correct),
          order_index: idx,
        })),
        correct_answer: body.correct_answer,
        weight: Number(body.weight ?? 10),
        explanation: body.explanation?.trim() || '',
        difficulty: body.difficulty || 'sedang',
        order_index: existingCount,
        created_at: now,
        updated_at: now,
      };
      db.questions.push(newQ);
      saveDatabase(db);
      res.status(201).json({ question: newQ });
    },
  );

  app.post(
    '/api/question-banks/:id/questions/import',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const bank = db.question_banks.find((b) => b.id === req.params.id);
      if (!bank) {
        res.status(404).json({ error: 'Bank soal tidak ditemukan.' });
        return;
      }
      const { questions } = req.body as { questions?: Partial<StoredQuestion>[] };
      if (!Array.isArray(questions) || questions.length === 0) {
        res.status(400).json({ error: 'Daftar soal impor kosong.' });
        return;
      }
      const now = new Date().toISOString();
      let idxBase = db.questions.filter((q) => q.bank_id === bank.id).length;
      let added = 0;
      for (const item of questions) {
        if (!item.prompt?.trim()) continue;
        const qId = `q-${crypto.randomUUID().slice(0, 8)}`;
        db.questions.push({
          id: qId,
          bank_id: bank.id,
          question_type: item.question_type || 'pilihan_ganda',
          prompt: item.prompt.trim(),
          media_url: item.media_url,
          options: (item.options || []).map((o, idx) => ({
            id: `opt-${crypto.randomUUID().slice(0, 8)}`,
            question_id: qId,
            label: o.label,
            option_text: o.option_text,
            match_target: o.match_target,
            is_correct: Boolean(o.is_correct),
            order_index: idx,
          })),
          correct_answer: item.correct_answer,
          weight: Number(item.weight ?? 10),
          explanation: item.explanation || '',
          difficulty: item.difficulty || 'sedang',
          order_index: idxBase++,
          created_at: now,
          updated_at: now,
        });
        added++;
      }
      saveDatabase(db);
      res.status(201).json({ added });
    },
  );

  app.put(
    '/api/questions/:id',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const q = db.questions.find((item) => item.id === req.params.id);
      if (!q) {
        res.status(404).json({ error: 'Soal tidak ditemukan.' });
        return;
      }
      const body = req.body as Partial<StoredQuestion>;
      if (body.question_type) q.question_type = body.question_type;
      if (body.prompt !== undefined) q.prompt = body.prompt.trim();
      if (body.media_url !== undefined) q.media_url = body.media_url;
      if (body.correct_answer !== undefined) q.correct_answer = body.correct_answer;
      if (body.weight !== undefined) q.weight = Number(body.weight);
      if (body.explanation !== undefined) q.explanation = body.explanation;
      if (body.difficulty) q.difficulty = body.difficulty;
      if (Array.isArray(body.options)) {
        q.options = body.options.map((o, idx) => ({
          id: o.id || `opt-${crypto.randomUUID().slice(0, 8)}`,
          question_id: q.id,
          label: o.label,
          option_text: o.option_text,
          match_target: o.match_target,
          is_correct: Boolean(o.is_correct),
          order_index: idx,
        }));
      }
      q.updated_at = new Date().toISOString();
      saveDatabase(db);
      res.json({ question: q });
    },
  );

  app.delete(
    '/api/questions/:id',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const idx = db.questions.findIndex((q) => q.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Soal tidak ditemukan.' });
        return;
      }
      db.questions.splice(idx, 1);
      saveDatabase(db);
      res.json({ ok: true });
    },
  );

  // ==================== EXAM SCHEDULES & TOKENS ====================

  app.get(
    '/api/schedules',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const userUnit = req.authUser!.unit;
      const schedules = db.exam_schedules.filter((s) =>
        userUnit === 'Semua Unit' ? true : s.unit === userUnit || s.unit === 'Semua Unit',
      );
      res.json({
        schedules,
        question_banks: db.question_banks.map((b) => ({
          ...b,
          question_count: db.questions.filter((q) => q.bank_id === b.id).length,
        })),
        academic_years: db.academic_years,
        semesters: db.semesters,
      });
    },
  );

  app.post(
    '/api/schedules',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const body = req.body as Partial<StoredDatabase['exam_schedules'][number]>;
      if (!body.name?.trim() || !body.bank_id || !body.unit || !body.exam_date) {
        res.status(400).json({ error: 'Nama ujian, bank soal, unit, dan tanggal ujian wajib diisi.' });
        return;
      }
      const db = loadDatabase();
      const now = new Date().toISOString();
      const created = {
        id: `sch-${crypto.randomUUID().slice(0, 8)}`,
        name: body.name.trim(),
        bank_id: body.bank_id,
        exam_type: body.exam_type || 'Penilaian Harian',
        unit: body.unit,
        target_classes: Array.isArray(body.target_classes) ? body.target_classes : [],
        academic_year_id: body.academic_year_id || db.school_profile.active_academic_year_id,
        semester_id: body.semester_id || db.school_profile.active_semester_id,
        exam_date: body.exam_date,
        start_time: body.start_time || '07:30',
        end_time: body.end_time || '23:59',
        duration_minutes: Number(body.duration_minutes ?? 60),
        status: body.status || 'terjadwal',
        require_token: body.require_token ?? true,
        shuffle_questions: body.shuffle_questions ?? true,
        shuffle_options: body.shuffle_options ?? true,
        show_results: body.show_results ?? true,
        show_explanation: body.show_explanation ?? false,
        max_attempts: Number(body.max_attempts ?? 1),
        auto_save: body.auto_save ?? true,
        kkm_override: body.kkm_override !== undefined && body.kkm_override !== null ? Number(body.kkm_override) : null,
        allow_navigation_jump: body.allow_navigation_jump ?? true,
        anti_cheat: body.anti_cheat || {
          detect_tab_switch: true,
          detect_focus_loss: true,
          block_copy_paste: true,
          block_right_click: true,
          require_fullscreen: false,
          detect_fullscreen_exit: true,
          max_violations: 3,
        },
        created_by: req.authUser!.id,
        created_at: now,
        updated_at: now,
      };
      db.exam_schedules.unshift(created);
      if (created.require_token) {
        db.exam_tokens.unshift({
          id: `tok-${crypto.randomUUID().slice(0, 8)}`,
          schedule_id: created.id,
          token_code: generateTokenCode(6),
          is_active: true,
          validity_minutes: 60,
          auto_refresh_minutes: 30,
          created_at: now,
          expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          updated_at: now,
        });
      }
      appendAuditLog(
        db,
        req.authUser!,
        'CREATE_SCHEDULE',
        'exam_schedule',
        created.id,
        `Membuat jadwal ujian ${created.name}`,
      );
      saveDatabase(db);
      res.status(201).json({ schedule: created });
    },
  );

  app.put(
    '/api/schedules/:id',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const sch = db.exam_schedules.find((s) => s.id === req.params.id);
      if (!sch) {
        res.status(404).json({ error: 'Jadwal ujian tidak ditemukan.' });
        return;
      }
      const body = req.body as Partial<typeof sch>;
      Object.assign(sch, {
        ...body,
        id: sch.id,
        updated_at: new Date().toISOString(),
      });
      saveDatabase(db);
      res.json({ schedule: sch });
    },
  );

  app.delete(
    '/api/schedules/:id',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const idx = db.exam_schedules.findIndex((s) => s.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Jadwal ujian tidak ditemukan.' });
        return;
      }
      const [removed] = db.exam_schedules.splice(idx, 1);
      db.exam_tokens = db.exam_tokens.filter((t) => t.schedule_id !== removed.id);
      saveDatabase(db);
      res.json({ ok: true });
    },
  );

  app.get(
    '/api/tokens',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      if (refreshExpiredAutoTokens(db)) saveDatabase(db);
      const userUnit = req.authUser!.unit;
      const allowedSchedules = db.exam_schedules.filter((s) =>
        userUnit === 'Semua Unit' ? true : s.unit === userUnit || s.unit === 'Semua Unit',
      );
      const scheduleIds = new Set(allowedSchedules.map((s) => s.id));
      res.json({
        tokens: db.exam_tokens.filter((t) => scheduleIds.has(t.schedule_id)),
        schedules: allowedSchedules,
      });
    },
  );

  app.post(
    '/api/tokens/generate',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const { schedule_id, manual_code, validity_minutes, auto_refresh_minutes } = req.body as {
        schedule_id?: string;
        manual_code?: string;
        validity_minutes?: number;
        auto_refresh_minutes?: number;
      };
      if (!schedule_id) {
        res.status(400).json({ error: 'Jadwal ujian wajib dipilih.' });
        return;
      }
      const db = loadDatabase();
      const now = new Date().toISOString();
      const validity = Math.max(5, Number(validity_minutes ?? 60));
      const autoRefresh = Math.max(0, Number(auto_refresh_minutes ?? 0));
      const code = manual_code?.trim()
        ? manual_code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)
        : generateTokenCode(6);
      if (code.length < 4) {
        res.status(400).json({ error: 'Kode token minimal 4 karakter alfanumerik.' });
        return;
      }

      // Deactivate previous tokens for the same schedule
      for (const t of db.exam_tokens) {
        if (t.schedule_id === schedule_id) {
          t.is_active = false;
          t.updated_at = now;
        }
      }

      const token = {
        id: `tok-${crypto.randomUUID().slice(0, 8)}`,
        schedule_id,
        token_code: code,
        is_active: true,
        validity_minutes: validity,
        auto_refresh_minutes: autoRefresh,
        created_at: now,
        expires_at: new Date(Date.now() + validity * 60 * 1000).toISOString(),
        updated_at: now,
      };
      db.exam_tokens.unshift(token);
      appendAuditLog(
        db,
        req.authUser!,
        'GENERATE_TOKEN',
        'exam_token',
        token.id,
        `Membuat token baru untuk jadwal ${schedule_id}`,
      );
      saveDatabase(db);
      res.status(201).json({ token });
    },
  );

  app.put(
    '/api/tokens/:id',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const tok = db.exam_tokens.find((t) => t.id === req.params.id);
      if (!tok) {
        res.status(404).json({ error: 'Token tidak ditemukan.' });
        return;
      }
      const body = req.body as {
        is_active?: boolean;
        validity_minutes?: number;
        auto_refresh_minutes?: number;
        refresh_now?: boolean;
      };
      const now = new Date().toISOString();
      if (body.is_active !== undefined) tok.is_active = Boolean(body.is_active);
      if (body.validity_minutes !== undefined) tok.validity_minutes = Math.max(5, Number(body.validity_minutes));
      if (body.auto_refresh_minutes !== undefined) tok.auto_refresh_minutes = Math.max(0, Number(body.auto_refresh_minutes));
      if (body.refresh_now) {
        tok.token_code = generateTokenCode(6);
        tok.created_at = now;
        tok.expires_at = new Date(Date.now() + tok.validity_minutes * 60 * 1000).toISOString();
        tok.is_active = true;
      }
      tok.updated_at = now;
      saveDatabase(db);
      res.json({ token: tok });
    },
  );

  app.delete(
    '/api/tokens/:id',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const idx = db.exam_tokens.findIndex((t) => t.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'Token tidak ditemukan.' });
        return;
      }
      db.exam_tokens.splice(idx, 1);
      saveDatabase(db);
      res.json({ ok: true });
    },
  );

  // ==================== MONITORING & AUDIT LOGS ====================

  app.get(
    '/api/monitoring',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const userUnit = req.authUser!.unit;
      const schedules = db.exam_schedules.filter((s) =>
        userUnit === 'Semua Unit' ? true : s.unit === userUnit || s.unit === 'Semua Unit',
      );
      const scheduleMap = new Map(schedules.map((s) => [s.id, s]));
      const participantMap = new Map(db.participants.map((p) => [p.id, sanitizeParticipant(p)]));

      const rows = db.exam_sessions
        .filter((ses) => scheduleMap.has(ses.schedule_id) && participantMap.has(ses.participant_id))
        .map((ses) => {
          const schedule = scheduleMap.get(ses.schedule_id)!;
          const totalQuestions = db.questions.filter((q) => q.bank_id === schedule.bank_id).length;
          const answeredCount = db.exam_answers.filter(
            (a) => a.session_id === ses.id && a.answer_value !== null && a.answer_value !== '',
          ).length;
          return {
            session: ses,
            participant: participantMap.get(ses.participant_id)!,
            schedule,
            answered_count: answeredCount,
            total_questions: totalQuestions,
          };
        });

      const relevantParticipants = db.participants.filter((p) =>
        userUnit === 'Semua Unit' ? true : p.unit === userUnit,
      );
      const startedParticipantIds = new Set(rows.map((r) => r.participant.id));
      const belumMulaiCount = relevantParticipants.filter(
        (p) => p.is_active && !startedParticipantIds.has(p.id),
      ).length;

      res.json({
        rows,
        summary: {
          registered: relevantParticipants.filter((p) => p.is_active).length,
          belum_mulai: belumMulaiCount,
          sedang_ujian: rows.filter((r) => r.session.status === 'sedang_ujian').length,
          selesai: rows.filter((r) => ['selesai', 'dihentikan_paksa'].includes(r.session.status)).length,
          diblokir: rows.filter((r) => r.session.status === 'diblokir').length,
          total_violations: rows.reduce((acc, r) => acc + r.session.violation_count, 0),
        },
        schedules,
      });
    },
  );

  app.get(
    '/api/monitoring/sessions/:sessionId/detail',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const session = db.exam_sessions.find((s) => s.id === req.params.sessionId);
      if (!session) {
        res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
        return;
      }
      const participant = db.participants.find((p) => p.id === session.participant_id);
      const schedule = db.exam_schedules.find((sch) => sch.id === session.schedule_id);
      const violations = db.exam_violations.filter((v) => v.session_id === session.id);
      const answers = db.exam_answers.filter((a) => a.session_id === session.id);
      res.json({
        session,
        participant: participant ? sanitizeParticipant(participant) : null,
        schedule,
        violations,
        answers_count: answers.length,
      });
    },
  );

  app.post(
    '/api/monitoring/sessions/:sessionId/force-finish',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const result = finalizeSessionServer(db, req.params.sessionId, 'dihentikan_paksa');
      if (!result) {
        res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
        return;
      }
      appendAuditLog(
        db,
        req.authUser!,
        'FORCE_FINISH_SESSION',
        'exam_session',
        req.params.sessionId,
        `Menghentikan paksa sesi ujian dan menyimpan nilai (${result.percentage}%)`,
      );
      saveDatabase(db);
      res.json({ result });
    },
  );

  app.post(
    '/api/monitoring/sessions/:sessionId/unblock',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const session = db.exam_sessions.find((s) => s.id === req.params.sessionId);
      if (!session) {
        res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
        return;
      }
      const nowIso = new Date().toISOString();
      if (session.finished_at && session.started_at) {
        const elapsedBeforeBlockMs = Math.max(
          0,
          new Date(session.finished_at).getTime() - new Date(session.started_at).getTime(),
        );
        session.started_at = new Date(Date.now() - elapsedBeforeBlockMs).toISOString();
      } else if (!session.started_at) {
        session.started_at = nowIso;
      }
      session.status = 'sedang_ujian';
      session.violation_count = 0;
      session.finished_at = null;
      session.last_active_at = nowIso;
      session.updated_at = nowIso;
      db.exam_results = db.exam_results.filter((r) => r.session_id !== session.id);
      appendAuditLog(
        db,
        req.authUser!,
        'UNBLOCK_PARTICIPANT',
        'exam_session',
        session.id,
        `Membuka blokir sesi peserta ${session.participant_id}`,
      );
      saveDatabase(db);
      res.json({ session });
    },
  );

  app.post(
    '/api/monitoring/sessions/:sessionId/reset',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const idx = db.exam_sessions.findIndex((s) => s.id === req.params.sessionId);
      if (idx === -1) {
        res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
        return;
      }
      const [removed] = db.exam_sessions.splice(idx, 1);
      db.exam_answers = db.exam_answers.filter((a) => a.session_id !== removed.id);
      db.exam_results = db.exam_results.filter((r) => r.session_id !== removed.id);
      db.exam_violations = db.exam_violations.filter((v) => v.session_id !== removed.id);
      appendAuditLog(
        db,
        req.authUser!,
        'RESET_EXAM_SESSION',
        'exam_session',
        removed.id,
        `Mereset sesi ujian peserta ${removed.participant_id}`,
      );
      saveDatabase(db);
      res.json({ ok: true });
    },
  );

  app.get(
    '/api/audit-logs',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (_req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      res.json({ audit_logs: db.audit_logs.slice(0, 100) });
    },
  );

  // ==================== RESULTS & ANALYTICS ====================

  app.get(
    '/api/results',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const userUnit = req.authUser!.unit;
      const participantMap = new Map(db.participants.map((p) => [p.id, sanitizeParticipant(p)]));
      const scheduleMap = new Map(db.exam_schedules.map((s) => [s.id, s]));
      const bankMap = new Map(db.question_banks.map((b) => [b.id, b]));
      const sessionStatusMap = new Map(db.exam_sessions.map((ses) => [ses.id, ses.status]));

      const rows = db.exam_results
        .map((r) => {
          const participant = participantMap.get(r.participant_id);
          const schedule = scheduleMap.get(r.schedule_id);
          const bank = schedule ? bankMap.get(schedule.bank_id) : undefined;
          if (!participant || !schedule || !bank) return null;
          if (userUnit !== 'Semua Unit' && participant.unit !== userUnit) return null;
          return {
            result: r,
            session_status: sessionStatusMap.get(r.session_id),
            participant,
            schedule,
            bank,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      res.json({
        rows,
        academic_years: db.academic_years,
        semesters: db.semesters,
        schedules: db.exam_schedules,
        school_profile: db.school_profile,
      });
    },
  );

  app.get(
    '/api/results/schedule/:scheduleId/analysis',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const schedule = db.exam_schedules.find((s) => s.id === req.params.scheduleId);
      if (!schedule) {
        res.status(404).json({ error: 'Jadwal ujian tidak ditemukan.' });
        return;
      }
      if (
        req.authUser!.unit !== 'Semua Unit' &&
        schedule.unit.trim().toLowerCase() !== 'semua unit' &&
        schedule.unit !== req.authUser!.unit
      ) {
        res.status(403).json({ error: 'Akses ditolak untuk unit ini.' });
        return;
      }
      const bank = db.question_banks.find((b) => b.id === schedule.bank_id);
      if (!bank) {
        res.status(404).json({ error: 'Bank soal tidak ditemukan.' });
        return;
      }

      const scheduleResults = db.exam_results.filter((r) => r.schedule_id === schedule.id);
      const sessionIds = scheduleResults.map((r) => r.session_id);
      const questions = [...db.questions]
        .filter((q) => q.bank_id === schedule.bank_id)
        .sort((a, b) => a.order_index - b.order_index);

      const items = questions.map((q, idx) => {
        let answeredCount = 0;
        let unansweredCount = 0;
        let correctCount = 0;
        let incorrectCount = 0;
        let manualCount = 0;
        let sumPoints = 0;

        for (const sid of sessionIds) {
          const ans = db.exam_answers.find(
            (a) => a.session_id === sid && a.question_id === q.id,
          );
          if (ans && isAnswerProvided(ans.answer_value)) {
            answeredCount++;
          } else {
            unansweredCount++;
          }
          if (ans?.is_correct === true) correctCount++;
          else if (ans?.is_correct === false) incorrectCount++;
          else if (q.question_type === 'uraian') manualCount++;
          sumPoints += Number(ans?.points_earned || 0);
        }

        const attempts = sessionIds.length;
        return {
          question_id: q.id,
          number: idx + 1,
          question_type: q.question_type,
          prompt: q.prompt,
          weight: q.weight,
          attempts,
          answered_count: answeredCount,
          unanswered_count: unansweredCount,
          correct_count: correctCount,
          incorrect_count: incorrectCount,
          manual_count: manualCount,
          avg_points: attempts > 0 ? Number((sumPoints / attempts).toFixed(2)) : 0,
          correct_rate:
            attempts > 0 ? Number(((correctCount / attempts) * 100).toFixed(1)) : 0,
        };
      });

      res.json({
        schedule,
        bank,
        total_participants: sessionIds.length,
        items,
      });
    },
  );

  app.get(
    '/api/results/schedule/:scheduleId/recap',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const schedule = db.exam_schedules.find((s) => s.id === req.params.scheduleId);
      if (!schedule) {
        res.status(404).json({ error: 'Jadwal ujian tidak ditemukan.' });
        return;
      }
      const userUnit = req.authUser!.unit;
      if (
        userUnit !== 'Semua Unit' &&
        schedule.unit.trim().toLowerCase() !== 'semua unit' &&
        schedule.unit !== userUnit
      ) {
        res.status(403).json({ error: 'Akses ditolak untuk unit ini.' });
        return;
      }
      const bank = db.question_banks.find((b) => b.id === schedule.bank_id);
      if (!bank) {
        res.status(404).json({ error: 'Bank soal tidak ditemukan.' });
        return;
      }

      const questions = [...db.questions]
        .filter((q) => q.bank_id === schedule.bank_id)
        .sort((a, b) => a.order_index - b.order_index);

      const participantMap = new Map(db.participants.map((p) => [p.id, sanitizeParticipant(p)]));
      const sessionMap = new Map(db.exam_sessions.map((s) => [s.id, s]));

      const participants = db.exam_results
        .filter((r) => r.schedule_id === schedule.id)
        .map((r) => {
          const participant = participantMap.get(r.participant_id);
          const session = sessionMap.get(r.session_id);
          if (!participant || !session) return null;
          if (userUnit !== 'Semua Unit' && participant.unit !== userUnit) return null;

          const ansMap = new Map(
            db.exam_answers
              .filter((a) => a.session_id === session.id)
              .map((a) => [a.question_id, a]),
          );
          const answers = questions.map((q) => {
            const ans = ansMap.get(q.id);
            return {
              question_id: q.id,
              answer_value: ans ? ans.answer_value : null,
              is_flagged: ans ? Boolean(ans.is_flagged) : false,
              is_correct: ans
                ? ans.is_correct
                : q.question_type === 'uraian'
                  ? null
                  : false,
              points_earned: ans ? Number(ans.points_earned || 0) : 0,
            };
          });

          return {
            session,
            result: r,
            participant,
            answers,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
        .sort((a, b) => a.participant.full_name.localeCompare(b.participant.full_name, 'id'));

      res.json({
        schedule,
        bank,
        school_profile: db.school_profile,
        questions,
        participants,
      });
    },
  );

  app.get(
    '/api/results/:sessionId/review',
    requireAuth,
    requireRole(['administrator', 'operator']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const session = db.exam_sessions.find((s) => s.id === req.params.sessionId);
      if (!session) {
        res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
        return;
      }
      const schedule = db.exam_schedules.find((s) => s.id === session.schedule_id);
      const bank = schedule ? db.question_banks.find((b) => b.id === schedule.bank_id) : undefined;
      const participant = db.participants.find((p) => p.id === session.participant_id);
      if (!schedule || !bank || !participant) {
        res.status(404).json({ error: 'Data sesi ujian tidak lengkap.' });
        return;
      }
      if (req.authUser!.unit !== 'Semua Unit' && participant.unit !== req.authUser!.unit) {
        res.status(403).json({ error: 'Akses ditolak untuk unit ini.' });
        return;
      }

      res.json(buildSessionReviewServer(db, session, schedule, bank, participant, true));
    },
  );

  // ==================== BACKUP & RESTORE (ADMIN ONLY) ====================

  app.get(
    '/api/backup/logs',
    requireAuth,
    requireRole(['administrator']),
    (_req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      res.json({
        backup_logs: db.backup_logs,
        academic_years: db.academic_years,
        semesters: db.semesters,
      });
    },
  );

  app.post(
    '/api/backup/export',
    requireAuth,
    requireRole(['administrator']),
    (req: AuthenticatedRequest, res: Response) => {
      const { scope, academic_year_id, semester_id } = req.body as {
        scope?: 'all' | 'participants' | 'question_banks' | 'exam_schedules' | 'exam_results';
        academic_year_id?: string;
        semester_id?: string;
      };
      const db = loadDatabase();
      const targetScope = scope || 'all';

      const filterByYearSem = <T extends { academic_year_id?: string; semester_id?: string }>(items: T[]) =>
        items.filter(
          (item) =>
            (!academic_year_id || academic_year_id === 'Semua' || item.academic_year_id === academic_year_id) &&
            (!semester_id || semester_id === 'Semua' || item.semester_id === semester_id),
        );

      const banks = filterByYearSem(db.question_banks);
      const bankIds = new Set(banks.map((b) => b.id));
      const schedules = filterByYearSem(db.exam_schedules);
      const scheduleIds = new Set(schedules.map((s) => s.id));

      const data: Record<string, unknown> = {};
      if (targetScope === 'all' || targetScope === 'participants') {
        data.participants = db.participants.map(sanitizeParticipant);
      }
      if (targetScope === 'all' || targetScope === 'question_banks') {
        data.question_banks = banks;
        data.questions = db.questions.filter((q) => bankIds.has(q.bank_id));
      }
      if (targetScope === 'all' || targetScope === 'exam_schedules') {
        data.exam_schedules = schedules;
        data.exam_tokens = db.exam_tokens.filter((t) => scheduleIds.has(t.schedule_id));
      }
      if (targetScope === 'all' || targetScope === 'exam_results') {
        data.exam_results = db.exam_results.filter((r) => scheduleIds.has(r.schedule_id));
        data.exam_sessions = db.exam_sessions.filter((s) => scheduleIds.has(s.schedule_id));
      }
      if (targetScope === 'all') {
        data.school_profile = db.school_profile;
        data.academic_years = db.academic_years;
        data.semesters = db.semesters;
      }

      const payload = {
        app: 'Sistem Ujian Online Al-Jannah',
        version: '1.0.0',
        exported_at: new Date().toISOString(),
        scope: targetScope,
        filters: {
          academic_year_id: academic_year_id || 'Semua',
          semester_id: semester_id || 'Semua',
        },
        data,
      };

      const jsonString = JSON.stringify(payload, null, 2);
      const recordCount = Object.values(data).reduce<number>(
        (acc, v) => acc + (Array.isArray(v) ? v.length : 1),
        0,
      );

      const logEntry = {
        id: `bkp-${crypto.randomUUID().slice(0, 8)}`,
        backup_type: targetScope,
        scope: `${academic_year_id || 'Semua Tahun'} · ${semester_id || 'Semua Semester'}`,
        record_count: recordCount,
        size_bytes: Buffer.byteLength(jsonString, 'utf-8'),
        created_by: req.authUser!.full_name,
        action_kind: 'backup' as const,
        status: 'berhasil' as const,
        created_at: new Date().toISOString(),
      };
      db.backup_logs.unshift(logEntry);
      appendAuditLog(
        db,
        req.authUser!,
        'EXPORT_BACKUP',
        'backup',
        logEntry.id,
        `Membuat backup (${targetScope}) sebanyak ${recordCount} data`,
      );
      saveDatabase(db);
      res.json({ payload, log: logEntry });
    },
  );

  app.post(
    '/api/backup/restore',
    requireAuth,
    requireRole(['administrator']),
    (req: AuthenticatedRequest, res: Response) => {
      const { payload } = req.body as {
        payload?: {
          app?: string;
          data?: Record<string, unknown>;
        };
      };
      if (!payload || payload.app !== 'Sistem Ujian Online Al-Jannah' || !payload.data) {
        res.status(400).json({ error: 'Struktur file backup tidak valid atau bukan milik Al-Jannah.' });
        return;
      }
      const db = loadDatabase();
      const d = payload.data;
      let restoredCount = 0;

      if (Array.isArray(d.academic_years)) {
        db.academic_years = d.academic_years as StoredDatabase['academic_years'];
        restoredCount += d.academic_years.length;
      }
      if (Array.isArray(d.semesters)) {
        db.semesters = d.semesters as StoredDatabase['semesters'];
        restoredCount += d.semesters.length;
      }
      if (Array.isArray(d.participants)) {
        const existingHashMap = new Map(db.participants.map((p) => [p.id, p.password_hash]));
        db.participants = (d.participants as StoredDatabase['participants']).map((p) => ({
          ...p,
          password_hash: existingHashMap.get(p.id) ?? null,
        }));
        restoredCount += d.participants.length;
      }
      if (Array.isArray(d.question_banks)) {
        db.question_banks = d.question_banks as StoredDatabase['question_banks'];
        restoredCount += d.question_banks.length;
      }
      if (Array.isArray(d.questions)) {
        db.questions = d.questions as StoredDatabase['questions'];
        restoredCount += d.questions.length;
      }
      if (Array.isArray(d.exam_schedules)) {
        db.exam_schedules = d.exam_schedules as StoredDatabase['exam_schedules'];
        restoredCount += d.exam_schedules.length;
      }
      if (Array.isArray(d.exam_results)) {
        db.exam_results = d.exam_results as StoredDatabase['exam_results'];
        restoredCount += d.exam_results.length;
      }

      const logEntry = {
        id: `rst-${crypto.randomUUID().slice(0, 8)}`,
        backup_type: 'restore',
        scope: 'Restore Data JSON',
        record_count: restoredCount,
        size_bytes: Buffer.byteLength(JSON.stringify(payload), 'utf-8'),
        created_by: req.authUser!.full_name,
        action_kind: 'restore' as const,
        status: 'berhasil' as const,
        created_at: new Date().toISOString(),
      };
      db.backup_logs.unshift(logEntry);
      appendAuditLog(
        db,
        req.authUser!,
        'RESTORE_BACKUP',
        'backup',
        logEntry.id,
        `Merestore ${restoredCount} entri dari file backup`,
      );
      saveDatabase(db);
      res.json({ restored_count: restoredCount, log: logEntry });
    },
  );

  // ==================== STUDENT PORTAL & EXAM EXECUTION ====================

  app.get(
    '/api/student/dashboard',
    requireAuth,
    requireRole(['peserta']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const participant = db.participants.find((p) => p.id === req.authUser!.id);
      if (!participant) {
        res.status(404).json({ error: 'Peserta tidak ditemukan.' });
        return;
      }

      const availableSchedules = db.exam_schedules
        .filter(
          (s) =>
            ['terjadwal', 'berlangsung', 'selesai'].includes(s.status) &&
            matchesScheduleForParticipant(s, participant),
        )
        .map((s) => {
          const bank = db.question_banks.find((b) => b.id === s.bank_id);
          const questionCount = db.questions.filter((q) => q.bank_id === s.bank_id).length;
          const mySessions = db.exam_sessions.filter(
            (ses) => ses.schedule_id === s.id && ses.participant_id === participant.id,
          );
          const activeSession = mySessions.find((ses) => ses.status === 'sedang_ujian') || null;
          const blockedSession = mySessions.find((ses) => ses.status === 'diblokir') || null;
          const myResults = db.exam_results.filter(
            (r) => r.schedule_id === s.id && r.participant_id === participant.id,
          );
          const latestResult =
            s.show_results && myResults.length > 0 ? myResults[myResults.length - 1] : null;
          return {
            schedule: s,
            subject: bank?.subject || '-',
            question_count: questionCount,
            attempts_used: mySessions.length,
            active_session: activeSession,
            is_blocked: Boolean(blockedSession),
            latest_result: latestResult,
          };
        });

      res.json({
        participant: sanitizeParticipant(participant),
        school_profile: {
          school_name: db.school_profile.school_name,
          app_name: db.school_profile.app_name,
          logo_url: db.school_profile.logo_url,
        },
        exams: availableSchedules,
      });
    },
  );

  app.post(
    '/api/student/exam/:scheduleId/start',
    requireAuth,
    requireRole(['peserta']),
    (req: AuthenticatedRequest, res: Response) => {
      const { token_code } = req.body as { token_code?: string };
      const db = loadDatabase();
      if (refreshExpiredAutoTokens(db)) saveDatabase(db);

      const participant = db.participants.find((p) => p.id === req.authUser!.id);
      const schedule = db.exam_schedules.find((s) => s.id === req.params.scheduleId);
      if (!participant || !schedule) {
        res.status(404).json({ error: 'Jadwal ujian tidak ditemukan.' });
        return;
      }
      const normScheduleUnit = schedule.unit.trim().toLowerCase();
      if (
        normScheduleUnit !== 'semua unit' &&
        normScheduleUnit !== participant.unit.trim().toLowerCase()
      ) {
        res.status(403).json({ error: 'Ujian ini tidak ditujukan untuk unit Anda.' });
        return;
      }
      if (!matchesScheduleForParticipant(schedule, participant)) {
        res.status(403).json({ error: 'Jadwal ujian ini tidak ditujukan untuk kelas Anda.' });
        return;
      }
      if (schedule.status === 'selesai' || schedule.status === 'arsip' || schedule.status === 'draft') {
        res.status(400).json({ error: 'Ujian belum dimulai atau telah berakhir.' });
        return;
      }

      // Check existing blocked or active session
      const existingSessions = db.exam_sessions.filter(
        (ses) => ses.schedule_id === schedule.id && ses.participant_id === participant.id,
      );
      const blocked = existingSessions.find((ses) => ses.status === 'diblokir');
      if (blocked) {
        res.status(403).json({ error: 'Sesi Anda sedang diblokir karena pelanggaran. Hubungi pengawas untuk membuka blokir.' });
        return;
      }

      const active = existingSessions.find((ses) => ses.status === 'sedang_ujian');
      if (active) {
        res.json({ session: active });
        return;
      }

      if (existingSessions.length >= schedule.max_attempts) {
        res.status(400).json({ error: 'Batas percobaan ujian Anda telah habis.' });
        return;
      }

      if (schedule.require_token) {
        const entered = token_code?.trim().toUpperCase() || '';
        const validToken = db.exam_tokens.find(
          (t) =>
            t.schedule_id === schedule.id &&
            t.is_active &&
            t.token_code === entered &&
            new Date(t.expires_at).getTime() > Date.now(),
        );
        if (!validToken) {
          res.status(400).json({ error: 'Token ujian tidak valid atau sudah kedaluwarsa.' });
          return;
        }
      }

      const bankQuestions = db.questions
        .filter((q) => q.bank_id === schedule.bank_id)
        .sort((a, b) => a.order_index - b.order_index);
      const sessionId = `ses-${crypto.randomUUID().slice(0, 8)}`;
      const qIds = bankQuestions.map((q) => q.id);
      const orderedIds = schedule.shuffle_questions ? seededShuffleIds(qIds, sessionId) : qIds;

      const now = new Date().toISOString();
      const newSession = {
        id: sessionId,
        schedule_id: schedule.id,
        participant_id: participant.id,
        attempt_number: existingSessions.length + 1,
        status: 'sedang_ujian' as const,
        started_at: now,
        last_active_at: now,
        finished_at: null,
        violation_count: 0,
        connection_status: 'online' as const,
        question_order: orderedIds,
        created_at: now,
        updated_at: now,
      };
      db.exam_sessions.unshift(newSession);
      saveDatabase(db);
      res.status(201).json({ session: newSession });
    },
  );

  app.get(
    '/api/student/exam/:sessionId/state',
    requireAuth,
    requireRole(['peserta']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const session = db.exam_sessions.find(
        (s) => s.id === req.params.sessionId && s.participant_id === req.authUser!.id,
      );
      if (!session) {
        res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
        return;
      }
      const schedule = db.exam_schedules.find((s) => s.id === session.schedule_id);
      if (!schedule) {
        res.status(404).json({ error: 'Jadwal ujian tidak ditemukan.' });
        return;
      }

      const qMap = new Map(
        db.questions.filter((q) => q.bank_id === schedule.bank_id).map((q) => [q.id, q]),
      );
      const orderedQuestions = session.question_order
        .map((id) => qMap.get(id))
        .filter((q): q is StoredQuestion => Boolean(q))
        .map((q) => {
          // CRITICAL SECURITY: NEVER send is_correct, correct_answer, or explanation to student during exam!
          const optionsSource =
            schedule.shuffle_options && q.question_type !== 'benar_salah'
              ? seededShuffleIds(
                  q.options.map((o) => o.id),
                  `${session.id}:${q.id}`,
                )
                  .map((oid) => q.options.find((o) => o.id === oid)!)
                  .filter(Boolean)
              : q.options;

          const uniqueMatchTargets: string[] = [];
          if (q.question_type === 'menjodohkan') {
            const seenTargets = new Set<string>();
            for (const o of q.options) {
              const trimmedTarget = (o.match_target || '').trim();
              if (trimmedTarget && !seenTargets.has(trimmedTarget)) {
                seenTargets.add(trimmedTarget);
                uniqueMatchTargets.push(trimmedTarget);
              }
            }
          }
          const matchChoices =
            q.question_type === 'menjodohkan'
              ? seededShuffleIds(uniqueMatchTargets, `${session.id}:match:${q.id}`)
              : undefined;

          const relabeledOptions = relabelShuffledOptions(
            q.question_type,
            optionsSource.map((o) => ({
              id: o.id,
              label: o.label,
              option_text: o.option_text,
            })),
          );

          return {
            id: q.id,
            question_type: q.question_type,
            prompt: q.prompt,
            media_url: q.media_url,
            weight: q.weight,
            match_choices: matchChoices,
            options: relabeledOptions,
          };
        });

      const answers = db.exam_answers
        .filter((a) => a.session_id === session.id)
        .map((a) => ({
          question_id: a.question_id,
          answer_value: a.answer_value,
          is_flagged: a.is_flagged,
        }));

      const result =
        ['selesai', 'dihentikan_paksa', 'diblokir'].includes(session.status) && schedule.show_results
          ? db.exam_results.find((r) => r.session_id === session.id) || null
          : null;

      res.json({
        session,
        schedule,
        questions: orderedQuestions,
        answers,
        result,
      });
    },
  );

  app.post(
    '/api/student/exam/:sessionId/answer',
    requireAuth,
    requireRole(['peserta']),
    (req: AuthenticatedRequest, res: Response) => {
      const { question_id, answer_value, is_flagged } = req.body as {
        question_id?: string;
        answer_value?: string | string[] | Record<string, string> | null;
        is_flagged?: boolean;
      };
      if (!question_id) {
        res.status(400).json({ error: 'ID soal wajib diisi.' });
        return;
      }
      const db = loadDatabase();
      const session = db.exam_sessions.find(
        (s) => s.id === req.params.sessionId && s.participant_id === req.authUser!.id,
      );
      if (!session) {
        res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
        return;
      }
      if (session.status !== 'sedang_ujian') {
        res.status(403).json({ error: 'Sesi ujian sudah berakhir atau diblokir.' });
        return;
      }

      const now = new Date().toISOString();
      session.last_active_at = now;
      session.updated_at = now;

      const existing = db.exam_answers.find(
        (a) => a.session_id === session.id && a.question_id === question_id,
      );
      if (existing) {
        if (answer_value !== undefined) existing.answer_value = answer_value;
        if (is_flagged !== undefined) existing.is_flagged = Boolean(is_flagged);
        existing.updated_at = now;
      } else {
        db.exam_answers.push({
          id: `ans-${crypto.randomUUID().slice(0, 8)}`,
          session_id: session.id,
          question_id,
          answer_value: answer_value ?? null,
          is_flagged: Boolean(is_flagged),
          is_correct: null,
          points_earned: 0,
          updated_at: now,
        });
      }
      saveDatabase(db);
      res.json({ ok: true, saved_at: now });
    },
  );

  app.post(
    '/api/student/exam/:sessionId/violation',
    requireAuth,
    requireRole(['peserta']),
    (req: AuthenticatedRequest, res: Response) => {
      const { violation_type, description } = req.body as {
        violation_type?: string;
        description?: string;
      };
      const db = loadDatabase();
      const session = db.exam_sessions.find(
        (s) => s.id === req.params.sessionId && s.participant_id === req.authUser!.id,
      );
      if (!session || session.status !== 'sedang_ujian') {
        res.json({ ok: false });
        return;
      }
      const schedule = db.exam_schedules.find((s) => s.id === session.schedule_id);
      const now = new Date().toISOString();

      session.violation_count += 1;
      session.last_active_at = now;
      session.updated_at = now;

      db.exam_violations.unshift({
        id: `vio-${crypto.randomUUID().slice(0, 8)}`,
        session_id: session.id,
        participant_id: session.participant_id,
        schedule_id: session.schedule_id,
        violation_type: violation_type || 'focus_loss',
        description: description || 'Pelanggaran fokus terdeteksi.',
        occurred_at: now,
      });

      const maxViolations = schedule?.anti_cheat.max_violations ?? 3;
      let blocked = false;
      let result: ReturnType<typeof finalizeSessionServer> = null;
      if (session.violation_count >= maxViolations) {
        blocked = true;
        result = finalizeSessionServer(db, session.id, 'diblokir');
      }
      saveDatabase(db);
      res.json({
        violation_count: session.violation_count,
        max_violations: maxViolations,
        blocked,
        show_results: schedule?.show_results ?? false,
        result: blocked && schedule?.show_results ? result : null,
      });
    },
  );

  app.post(
    '/api/student/exam/:sessionId/submit',
    requireAuth,
    requireRole(['peserta']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const session = db.exam_sessions.find(
        (s) => s.id === req.params.sessionId && s.participant_id === req.authUser!.id,
      );
      if (!session) {
        res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
        return;
      }
      if (session.status === 'diblokir') {
        res.status(403).json({ error: 'Sesi ujian sedang diblokir.' });
        return;
      }

      const schedule = db.exam_schedules.find((s) => s.id === session.schedule_id);
      const result = finalizeSessionServer(db, session.id, 'selesai');
      saveDatabase(db);

      res.json({
        ok: true,
        show_results: schedule?.show_results ?? false,
        result: schedule?.show_results ? result : null,
      });
    },
  );

  app.get(
    '/api/student/exam/:sessionId/review',
    requireAuth,
    requireRole(['peserta']),
    (req: AuthenticatedRequest, res: Response) => {
      const db = loadDatabase();
      const participant = db.participants.find((p) => p.id === req.authUser!.id);
      const session = db.exam_sessions.find(
        (s) => s.id === req.params.sessionId && s.participant_id === req.authUser!.id,
      );
      if (!participant || !session) {
        res.status(404).json({ error: 'Sesi ujian tidak ditemukan.' });
        return;
      }
      if (!['selesai', 'dihentikan_paksa', 'diblokir'].includes(session.status)) {
        res.status(403).json({ error: 'Rekap dan analisis hasil hanya tersedia setelah ujian selesai.' });
        return;
      }
      const schedule = db.exam_schedules.find((s) => s.id === session.schedule_id);
      const bank = schedule ? db.question_banks.find((b) => b.id === schedule.bank_id) : undefined;
      if (!schedule || !bank) {
        res.status(404).json({ error: 'Jadwal atau bank soal tidak ditemukan.' });
        return;
      }
      if (!schedule.show_results) {
        res.status(403).json({
          error: 'Rekap hasil dan analisis tidak ditampilkan sesuai pengaturan ujian.',
        });
        return;
      }

      res.json(
        buildSessionReviewServer(
          db,
          session,
          schedule,
          bank,
          participant,
          Boolean(schedule.show_explanation),
        ),
      );
    },
  );

  // ==================== VITE / STATIC SERVING ====================

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build tidak ditemukan.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sistem Ujian Online Al-Jannah berjalan di http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal memulai server:', err);
  process.exit(1);
});
