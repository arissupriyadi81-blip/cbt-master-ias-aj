import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSupabaseRoute } from './supabaseRoutes';
import { SUPABASE_SCHEMA_SQL } from '../data/supabaseSchemaSql';

test('parseSupabaseRoute maps public, auth, admin, and student endpoints accurately', () => {
  assert.deepEqual(parseSupabaseRoute('/api/public/school-profile', 'GET'), {
    kind: 'public_brand',
  });
  assert.deepEqual(parseSupabaseRoute('/api/auth/claim-status', 'GET'), {
    kind: 'claim_status',
  });
  assert.deepEqual(parseSupabaseRoute('/api/auth/claim-admin', 'POST'), {
    kind: 'claim_admin',
  });
  assert.deepEqual(parseSupabaseRoute('/api/auth/login', 'POST'), {
    kind: 'login',
  });
  assert.deepEqual(parseSupabaseRoute('/api/auth/logout', 'POST'), {
    kind: 'logout',
  });
  assert.deepEqual(parseSupabaseRoute('/api/auth/me', 'GET'), {
    kind: 'me',
  });

  assert.deepEqual(
    parseSupabaseRoute('/api/dashboard?unit=SD&academic_year_id=ay1&semester_id=sem1', 'GET'),
    {
      kind: 'rpc',
      action: 'dashboard',
      params: { unit: 'SD', academic_year_id: 'ay1', semester_id: 'sem1' },
    },
  );

  assert.deepEqual(parseSupabaseRoute('/api/participants/abc-123/reset-password', 'POST'), {
    kind: 'rpc',
    action: 'reset_participant_password',
    params: { id: 'abc-123' },
  });

  assert.deepEqual(parseSupabaseRoute('/api/question-banks/bank-1/questions/import', 'POST'), {
    kind: 'rpc',
    action: 'import_questions',
    params: { id: 'bank-1' },
  });

  assert.deepEqual(parseSupabaseRoute('/api/monitoring/sessions/ses-9/force-finish', 'POST'), {
    kind: 'rpc',
    action: 'force_finish_session',
    params: { sessionId: 'ses-9' },
  });

  assert.deepEqual(parseSupabaseRoute('/api/student/exam/sch-1/start', 'POST'), {
    kind: 'rpc',
    action: 'student_start_exam',
    params: { scheduleId: 'sch-1' },
  });

  assert.deepEqual(parseSupabaseRoute('/api/student/exam/ses-1/submit', 'POST'), {
    kind: 'rpc',
    action: 'student_submit_exam',
    params: { sessionId: 'ses-1' },
  });

  assert.equal(parseSupabaseRoute('/api/unknown-endpoint', 'GET'), null);
});

test('SUPABASE_SCHEMA_SQL grants school_profiles permissions, secures credentials, and implements all RPC actions', () => {
  assert.match(SUPABASE_SCHEMA_SQL, /GRANT USAGE ON SCHEMA public TO anon, authenticated/);
  assert.match(SUPABASE_SCHEMA_SQL, /GRANT SELECT ON public\.school_profiles.*TO anon, authenticated/);
  assert.match(SUPABASE_SCHEMA_SQL, /CREATE POLICY "Read academic years" ON public\.academic_years/);
  assert.match(SUPABASE_SCHEMA_SQL, /CREATE POLICY "Read semesters" ON public\.semesters/);
  assert.match(SUPABASE_SCHEMA_SQL, /REVOKE ALL ON TABLE public\.app_credentials FROM PUBLIC, anon, authenticated/);
  assert.match(SUPABASE_SCHEMA_SQL, /REVOKE ALL ON TABLE public\.app_sessions FROM PUBLIC, anon, authenticated/);
  assert.match(SUPABASE_SCHEMA_SQL, /DROP POLICY IF EXISTS "Read school profile" ON public\.school_profiles/);

  const sampleRoutes: Array<[string, string]> = [
    ['/api/dashboard', 'GET'],
    ['/api/school-profile', 'GET'],
    ['/api/school-profile', 'PUT'],
    ['/api/academic-years', 'POST'],
    ['/api/participants', 'GET'],
    ['/api/participants', 'POST'],
    ['/api/participants/import', 'POST'],
    ['/api/participants/1', 'PUT'],
    ['/api/participants/1/reset-password', 'POST'],
    ['/api/participants/1', 'DELETE'],
    ['/api/users', 'GET'],
    ['/api/users', 'POST'],
    ['/api/users/1', 'PUT'],
    ['/api/users/1/reset-password', 'POST'],
    ['/api/users/1', 'DELETE'],
    ['/api/question-banks', 'GET'],
    ['/api/question-banks', 'POST'],
    ['/api/question-banks/1', 'PUT'],
    ['/api/question-banks/1/duplicate', 'POST'],
    ['/api/question-banks/1', 'DELETE'],
    ['/api/question-banks/1/questions', 'GET'],
    ['/api/question-banks/1/questions', 'POST'],
    ['/api/question-banks/1/questions/import', 'POST'],
    ['/api/questions/1', 'PUT'],
    ['/api/questions/1', 'DELETE'],
    ['/api/schedules', 'GET'],
    ['/api/schedules', 'POST'],
    ['/api/schedules/1', 'PUT'],
    ['/api/schedules/1', 'DELETE'],
    ['/api/tokens', 'GET'],
    ['/api/tokens/generate', 'POST'],
    ['/api/tokens/1', 'PUT'],
    ['/api/tokens/1', 'DELETE'],
    ['/api/monitoring', 'GET'],
    ['/api/monitoring/sessions/1/detail', 'GET'],
    ['/api/monitoring/sessions/1/force-finish', 'POST'],
    ['/api/monitoring/sessions/1/unblock', 'POST'],
    ['/api/monitoring/sessions/1/reset', 'POST'],
    ['/api/audit-logs', 'GET'],
    ['/api/results', 'GET'],
    ['/api/results/1/review', 'GET'],
    ['/api/results/schedule/1/analysis', 'GET'],
    ['/api/results/schedule/1/recap', 'GET'],
    ['/api/backup/logs', 'GET'],
    ['/api/backup/export', 'POST'],
    ['/api/backup/restore', 'POST'],
    ['/api/student/dashboard', 'GET'],
    ['/api/student/exam/1/start', 'POST'],
    ['/api/student/exam/1/state', 'GET'],
    ['/api/student/exam/1/answer', 'POST'],
    ['/api/student/exam/1/violation', 'POST'],
    ['/api/student/exam/1/submit', 'POST'],
    ['/api/student/exam/1/review', 'GET'],
  ];

  for (const [url, method] of sampleRoutes) {
    const target = parseSupabaseRoute(url, method);
    assert.ok(target && target.kind === 'rpc', `Expected rpc route for ${method} ${url}`);
    assert.ok(
      SUPABASE_SCHEMA_SQL.includes(`p_action = '${target.action}'`),
      `SQL app_rpc must implement action '${target.action}'`,
    );
  }
});

test('SUPABASE_SCHEMA_SQL UPDATE and DELETE statements always include a WHERE clause (pg-safeupdate safe)', () => {
  const statements = SUPABASE_SCHEMA_SQL.split(';');
  for (const rawStmt of statements) {
    // Strip single-line SQL comments so prose or notes never trigger false positives
    const cleaned = rawStmt
      .split('\n')
      .map((line) => line.replace(/--.*$/, ''))
      .join('\n')
      .trim();
    if (!cleaned) continue;

    // Match top-level PL/pgSQL / SQL UPDATE public.<table> or DELETE FROM public.<table>
    if (/^(UPDATE|DELETE\s+FROM)\s+public\./i.test(cleaned)) {
      assert.match(
        cleaned,
        /\bWHERE\b/i,
        `SQL statement missing WHERE clause (violates pg-safeupdate): ${cleaned.slice(0, 120)}`,
      );
    }
  }
});

test('SUPABASE_SCHEMA_SQL supports Semua Unit bank/schedule access and full unblock_session cleanup', () => {
  assert.match(
    SUPABASE_SCHEMA_SQL,
    /CHECK\s*\(unit\s+IN\s*\('Pra Dasar',\s*'SD',\s*'SMP',\s*'SMA',\s*'Semua Unit'\)\)/,
  );
  assert.match(SUPABASE_SCHEMA_SQL, /DROP CONSTRAINT IF EXISTS question_banks_unit_check/);
  assert.match(SUPABASE_SCHEMA_SQL, /DROP CONSTRAINT IF EXISTS exam_schedules_unit_check/);
  assert.match(SUPABASE_SCHEMA_SQL, /LOWER\(TRIM\(s\.unit\)\)\s*=\s*'semua unit'/i);
  assert.match(SUPABASE_SCHEMA_SQL, /LOWER\(TRIM\(v_sch\.unit\)\)\s*<>\s*'semua unit'/i);
  assert.match(SUPABASE_SCHEMA_SQL, /finished_at\s*=\s*NULL/);
  assert.match(SUPABASE_SCHEMA_SQL, /DELETE FROM public\.exam_results WHERE session_id = v_id/);
  assert.match(SUPABASE_SCHEMA_SQL, /SELECT DISTINCT TRIM\(o\.match_target\) AS target/);
});

