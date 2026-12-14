import type {
  EducationUnit,
  ExamAnswer,
  ExamResult,
  Participant,
  ParticipantCategory,
  Question,
  QuestionBank,
  ExamSchedule,
} from '../types';
import { EDUCATION_UNITS } from '../types';
import { isRichTextEmpty, stripRichTextToPlain } from './richText';

export interface GradedAnswerResult {
  question_id: string;
  is_correct: boolean | null;
  points_earned: number;
  max_points: number;
}

export interface ExamGradeSummary {
  total_earned: number;
  total_possible: number;
  percentage: number;
  is_passed: boolean;
  graded_answers: GradedAnswerResult[];
}

/**
 * Normalizes short text answers for case-insensitive, whitespace-trimmed comparison.
 */
export function normalizeTextAnswer(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Checks whether an exam answer has meaningful user content (ignores empty rich-text markup).
 */
export function isAnswerProvided(
  answerValue: string | string[] | Record<string, string> | null | undefined,
): boolean {
  if (answerValue === null || answerValue === undefined) return false;
  if (typeof answerValue === 'string') {
    return !isRichTextEmpty(answerValue);
  }
  if (Array.isArray(answerValue)) {
    return answerValue.length > 0;
  }
  return Object.values(answerValue).some((v) => String(v || '').trim() !== '');
}

/**
 * Evaluates a single question against a participant's answer.
 * Supports all 6 question types:
 * - pilihan_ganda
 * - pilihan_ganda_kompleks
 * - benar_salah
 * - menjodohkan
 * - isian_singkat
 * - uraian (manual/keyword auto-credit check; if keywords match or falls back to partial/0)
 */
export function gradeQuestion(
  question: Question,
  answerValue: string | string[] | Record<string, string> | null | undefined,
): GradedAnswerResult {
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
      const correctIds = question.options
        .filter((opt) => opt.is_correct)
        .map((opt) => opt.id)
        .sort();
      const selectedIds = Array.isArray(answerValue)
        ? [...new Set(answerValue)].sort()
        : [];
      if (correctIds.length === 0) {
        return {
          question_id: question.id,
          is_correct: false,
          points_earned: 0,
          max_points: maxPoints,
        };
      }
      const exactMatch =
        correctIds.length === selectedIds.length &&
        correctIds.every((id, idx) => id === selectedIds[idx]);
      if (exactMatch) {
        return {
          question_id: question.id,
          is_correct: true,
          points_earned: maxPoints,
          max_points: maxPoints,
        };
      }
      // Partial scoring when no wrong choices are picked
      const wrongPicked = selectedIds.some((id) => !correctIds.includes(id));
      if (!wrongPicked && selectedIds.length > 0) {
        const partial = Number(((selectedIds.length / correctIds.length) * maxPoints).toFixed(2));
        return {
          question_id: question.id,
          is_correct: false,
          points_earned: partial,
          max_points: maxPoints,
        };
      }
      return {
        question_id: question.id,
        is_correct: false,
        points_earned: 0,
        max_points: maxPoints,
      };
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
        return {
          question_id: question.id,
          is_correct: false,
          points_earned: 0,
          max_points: maxPoints,
        };
      }
      let matched = 0;
      for (const opt of expectedPairs) {
        const picked = String(pairs[opt.id] ?? '').trim();
        const target = String(opt.match_target ?? '').trim();
        if (picked !== '' && picked === target) {
          matched++;
        }
      }
      const isAllCorrect = matched === expectedPairs.length;
      const points = Number(((matched / expectedPairs.length) * maxPoints).toFixed(2));
      return {
        question_id: question.id,
        is_correct: isAllCorrect,
        points_earned: points,
        max_points: maxPoints,
      };
    }

    case 'isian_singkat': {
      const expectedText =
        typeof question.correct_answer === 'string'
          ? normalizeTextAnswer(question.correct_answer)
          : '';
      const acceptedVariants = expectedText
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      const actualText = typeof answerValue === 'string' ? normalizeTextAnswer(answerValue) : '';
      const isCorrect = acceptedVariants.length > 0 && acceptedVariants.includes(actualText);
      return {
        question_id: question.id,
        is_correct: isCorrect,
        points_earned: isCorrect ? maxPoints : 0,
        max_points: maxPoints,
      };
    }

    case 'uraian': {
      // Essay supports optional keyword rubric in correct_answer (pipe-separated keywords)
      const rubric =
        typeof question.correct_answer === 'string'
          ? question.correct_answer
              .split('|')
              .map((k) => normalizeTextAnswer(k))
              .filter(Boolean)
          : [];
      const actualEssay =
        typeof answerValue === 'string'
          ? normalizeTextAnswer(stripRichTextToPlain(answerValue))
          : '';
      if (rubric.length > 0 && actualEssay.length > 0) {
        const hitCount = rubric.filter((kw) => actualEssay.includes(kw)).length;
        const points = Number(((hitCount / rubric.length) * maxPoints).toFixed(2));
        return {
          question_id: question.id,
          is_correct: hitCount === rubric.length,
          points_earned: points,
          max_points: maxPoints,
        };
      }
      // If no automated keyword rubric is set, give 0 pending manual review or mark null
      return {
        question_id: question.id,
        is_correct: null,
        points_earned: 0,
        max_points: maxPoints,
      };
    }
  }
}

export function gradeExamSession(
  questions: Question[],
  answers: Pick<ExamAnswer, 'question_id' | 'answer_value'>[],
  kkm: number,
): ExamGradeSummary {
  const answerMap = new Map(answers.map((a) => [a.question_id, a.answer_value]));
  const gradedAnswers = questions.map((q) => gradeQuestion(q, answerMap.get(q.id)));
  const totalPossible = gradedAnswers.reduce((acc, g) => acc + g.max_points, 0);
  const totalEarned = Number(
    gradedAnswers.reduce((acc, g) => acc + g.points_earned, 0).toFixed(2),
  );
  const percentage =
    totalPossible > 0 ? Number(((totalEarned / totalPossible) * 100).toFixed(2)) : 0;

  return {
    total_earned: totalEarned,
    total_possible: totalPossible,
    percentage,
    is_passed: percentage >= kkm,
    graded_answers: gradedAnswers,
  };
}

export interface ResultAnalyticsSummary {
  count: number;
  highest: number;
  lowest: number;
  average: number;
  median: number;
  passCount: number;
  failCount: number;
  passRate: number;
  distribution: { range: string; count: number }[];
}

export function computeResultAnalytics(results: ExamResult[]): ResultAnalyticsSummary {
  if (results.length === 0) {
    return {
      count: 0,
      highest: 0,
      lowest: 0,
      average: 0,
      median: 0,
      passCount: 0,
      failCount: 0,
      passRate: 0,
      distribution: [
        { range: '0-49', count: 0 },
        { range: '50-64', count: 0 },
        { range: '65-74', count: 0 },
        { range: '75-84', count: 0 },
        { range: '85-100', count: 0 },
      ],
    };
  }

  const scores = results.map((r) => r.percentage).sort((a, b) => a - b);
  const sum = scores.reduce((acc, v) => acc + v, 0);
  const mid = Math.floor(scores.length / 2);
  const median =
    scores.length % 2 === 0
      ? Number(((scores[mid - 1] + scores[mid]) / 2).toFixed(2))
      : scores[mid];
  const passCount = results.filter((r) => r.is_passed).length;
  const failCount = results.length - passCount;

  const buckets = [
    { range: '0-49', min: 0, max: 49.99, count: 0 },
    { range: '50-64', min: 50, max: 64.99, count: 0 },
    { range: '65-74', min: 65, max: 74.99, count: 0 },
    { range: '75-84', min: 75, max: 84.99, count: 0 },
    { range: '85-100', min: 85, max: 100.01, count: 0 },
  ];

  for (const s of scores) {
    const bucket = buckets.find((b) => s >= b.min && s <= b.max);
    if (bucket) bucket.count++;
  }

  return {
    count: results.length,
    highest: scores[scores.length - 1],
    lowest: scores[0],
    average: Number((sum / results.length).toFixed(2)),
    median,
    passCount,
    failCount,
    passRate: Number(((passCount / results.length) * 100).toFixed(1)),
    distribution: buckets.map((b) => ({ range: b.range, count: b.count })),
  };
}

export interface UnitPassBreakdown {
  unit: EducationUnit;
  totalParticipants: number;
  passedCount: number;
  failedCount: number;
  passRate: number;
}

export function computeUnitKetuntasan(
  results: ExamResult[],
  participants: Participant[],
): UnitPassBreakdown[] {
  const participantMap = new Map(participants.map((p) => [p.id, p]));
  return EDUCATION_UNITS.map((unit) => {
    const unitResults = results.filter((r) => participantMap.get(r.participant_id)?.unit === unit);
    const passedCount = unitResults.filter((r) => r.is_passed).length;
    const failedCount = unitResults.length - passedCount;
    const passRate =
      unitResults.length > 0 ? Number(((passedCount / unitResults.length) * 100).toFixed(1)) : 0;
    return {
      unit,
      totalParticipants: unitResults.length,
      passedCount,
      failedCount,
      passRate,
    };
  });
}

export interface RawImportParticipantRow {
  nama_lengkap?: unknown;
  kode_peserta?: unknown;
  unit_pendidikan?: unknown;
  kelas?: unknown;
  status_peserta?: unknown;
  username?: unknown;
  password?: unknown;
  status_akun?: unknown;
}

export interface ValidatedImportParticipantRow {
  rowNumber: number;
  isValid: boolean;
  errors: string[];
  data: {
    full_name: string;
    participant_code: string;
    unit: EducationUnit;
    class_name: string;
    category: ParticipantCategory;
    username: string;
    password: string;
    is_active: boolean;
  };
}

export function validateParticipantImportRows(
  rows: RawImportParticipantRow[],
  existingParticipants: Pick<Participant, 'participant_code' | 'username'>[],
): ValidatedImportParticipantRow[] {
  const existingCodes = new Set(
    existingParticipants.map((p) => p.participant_code.trim().toLowerCase()),
  );
  const existingUsernames = new Set(
    existingParticipants.map((p) => p.username.trim().toLowerCase()),
  );
  const seenCodes = new Set<string>();
  const seenUsernames = new Set<string>();

  return rows.map((raw, idx) => {
    const rowNumber = idx + 2; // Excel row 1 is header
    const errors: string[] = [];

    const full_name = String(raw.nama_lengkap ?? '').trim();
    const participant_code = String(raw.kode_peserta ?? '').trim();
    const rawUnit = String(raw.unit_pendidikan ?? '').trim();
    const class_name = String(raw.kelas ?? '').trim();
    const rawCategory = String(raw.status_peserta ?? 'Siswa').trim();
    const username = String(raw.username ?? '').trim();
    const password = String(raw.password ?? '').trim();
    const rawActive = String(raw.status_akun ?? 'Aktif').trim().toLowerCase();

    if (!full_name) errors.push('Nama Lengkap wajib diisi');
    if (!participant_code) errors.push('Kode Peserta wajib diisi');
    if (!username) errors.push('Username wajib diisi');
    if (!password || password.length < 6) errors.push('Password awal minimal 6 karakter');

    const normalizedUnit = EDUCATION_UNITS.find(
      (u) => u.toLowerCase() === rawUnit.toLowerCase(),
    );
    if (!normalizedUnit) {
      errors.push(`Unit "${rawUnit || '-'}" tidak valid (harus Pra Dasar, SD, SMP, atau SMA)`);
    }

    const category: ParticipantCategory =
      rawCategory.toLowerCase() === 'guru' ? 'Guru' : 'Siswa';
    if (
      rawCategory &&
      rawCategory.toLowerCase() !== 'siswa' &&
      rawCategory.toLowerCase() !== 'guru'
    ) {
      errors.push(`Status Peserta "${rawCategory}" harus Siswa atau Guru`);
    }
    if (category === 'Siswa' && !class_name) {
      errors.push('Kelas wajib diisi untuk peserta Siswa');
    }

    const codeKey = participant_code.toLowerCase();
    if (codeKey) {
      if (existingCodes.has(codeKey)) errors.push('Kode Peserta sudah terdaftar di database');
      if (seenCodes.has(codeKey)) errors.push('Kode Peserta duplikat dalam file Excel');
      seenCodes.add(codeKey);
    }

    const userKey = username.toLowerCase();
    if (userKey) {
      if (existingUsernames.has(userKey)) errors.push('Username sudah terdaftar di database');
      if (seenUsernames.has(userKey)) errors.push('Username duplikat dalam file Excel');
      seenUsernames.add(userKey);
    }

    const is_active = rawActive !== 'nonaktif' && rawActive !== 'false' && rawActive !== '0';

    return {
      rowNumber,
      isValid: errors.length === 0,
      errors,
      data: {
        full_name,
        participant_code,
        unit: normalizedUnit ?? 'SD',
        class_name,
        category,
        username,
        password,
        is_active,
      },
    };
  });
}

/**
 * Generates an uppercase 6-character alphanumeric exam token omitting ambiguous glyphs (0, O, 1, I).
 */
export function generateTokenCode(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

/**
 * Deterministic Fisher-Yates shuffle based on a string seed (e.g. session ID).
 */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  const copy = [...items];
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
    const temp = copy[i];
    copy[i] = copy[j];
    copy[j] = temp;
  }
  return copy;
}

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  summary: {
    academicYears: number;
    semesters: number;
    participants: number;
    questionBanks: number;
    questions: number;
    schedules: number;
    results: number;
  };
}

export function validateBackupPayload(payload: unknown): BackupValidationResult {
  const errors: string[] = [];
  if (!payload || typeof payload !== 'object') {
    return {
      valid: false,
      errors: ['Format file backup bukan objek JSON yang valid.'],
      summary: {
        academicYears: 0,
        semesters: 0,
        participants: 0,
        questionBanks: 0,
        questions: 0,
        schedules: 0,
        results: 0,
      },
    };
  }

  const obj = payload as Record<string, unknown>;
  if (obj.app !== 'Sistem Ujian Online Al-Jannah') {
    errors.push('Identitas aplikasi backup tidak sesuai (harus Sistem Ujian Online Al-Jannah).');
  }
  if (!obj.data || typeof obj.data !== 'object') {
    errors.push('Struktur properti "data" tidak ditemukan pada file backup.');
  }

  const data = (obj.data as Record<string, unknown>) || {};
  const arrLen = (key: string) => (Array.isArray(data[key]) ? (data[key] as unknown[]).length : 0);

  if (data.participants && !Array.isArray(data.participants)) {
    errors.push('Field "data.participants" harus berupa array.');
  }
  if (data.question_banks && !Array.isArray(data.question_banks)) {
    errors.push('Field "data.question_banks" harus berupa array.');
  }
  if (data.exam_schedules && !Array.isArray(data.exam_schedules)) {
    errors.push('Field "data.exam_schedules" harus berupa array.');
  }

  return {
    valid: errors.length === 0,
    errors,
    summary: {
      academicYears: arrLen('academic_years'),
      semesters: arrLen('semesters'),
      participants: arrLen('participants'),
      questionBanks: arrLen('question_banks'),
      questions: arrLen('questions'),
      schedules: arrLen('exam_schedules'),
      results: arrLen('exam_results'),
    },
  };
}

export function getEffectiveKkm(
  schedule: Pick<ExamSchedule, 'kkm_override'>,
  bank: Pick<QuestionBank, 'kkm'> | undefined,
): number {
  if (schedule.kkm_override !== null && schedule.kkm_override !== undefined) {
    return schedule.kkm_override;
  }
  return bank?.kkm ?? 75;
}

const TARGET_CLASS_WILDCARDS = new Set([
  'semua',
  'semua kelas',
  'semua peserta',
  'all',
  'umum',
  '*',
  '-',
]);

function normalizeClassToken(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^kelas\s+/, '');
}

/**
 * Checks whether a schedule's target_classes filter matches a given participant.
 * Empty lists and wildcard tokens ("Umum", "Semua", etc.) match all participants.
 */
export function matchesTargetClasses(
  targetClasses: string[] | null | undefined,
  participantClassName: string | null | undefined,
  participantCategory: string | null | undefined = 'Siswa',
): boolean {
  const cleanedItems = (Array.isArray(targetClasses) ? targetClasses : [])
    .map((item) => String(item ?? '').trim().toLowerCase().replace(/\s+/g, ' '))
    .filter(Boolean);

  if (cleanedItems.length === 0) return true;

  const normParticipantClass = normalizeClassToken(participantClassName);
  const normCategory = String(participantCategory ?? 'Siswa').trim().toLowerCase();

  for (const rawItem of cleanedItems) {
    if (TARGET_CLASS_WILDCARDS.has(rawItem)) {
      return true;
    }
    if (normCategory === 'guru' && rawItem === 'guru') {
      return true;
    }
    const normItem = normalizeClassToken(rawItem);
    if (normParticipantClass !== '' && normItem === normParticipantClass) {
      return true;
    }
  }

  return false;
}

export function matchesScheduleForParticipant(
  schedule: Pick<ExamSchedule, 'unit' | 'target_classes'>,
  participant: Pick<Participant, 'unit' | 'class_name' | 'category'>,
): boolean {
  const normScheduleUnit = normalizeTextAnswer(schedule.unit);
  if (
    normScheduleUnit !== 'semua unit' &&
    normScheduleUnit !== normalizeTextAnswer(participant.unit)
  ) {
    return false;
  }
  return matchesTargetClasses(
    schedule.target_classes,
    participant.class_name,
    participant.category,
  );
}

/**
 * Keeps positional display labels (A, B, C, D, E...) fixed in order for objective choice questions
 * even after the underlying option items have been shuffled.
 */
export function relabelShuffledOptions<T extends { id: string; label: string; option_text: string }>(
  questionType: Question['question_type'],
  options: T[],
): T[] {
  if (questionType !== 'pilihan_ganda' && questionType !== 'pilihan_ganda_kompleks') {
    return options;
  }
  return options.map((opt, idx) => ({
    ...opt,
    label: String.fromCharCode(65 + idx),
  }));
}

/**
 * Deduplicates matching (menjodohkan) right-hand dropdown choices by trimmed text
 * while preserving first-seen order and omitting blank entries.
 */
export function deduplicateMatchChoices(
  choices: Array<string | null | undefined>,
): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of choices) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    unique.push(trimmed);
  }
  return unique;
}



