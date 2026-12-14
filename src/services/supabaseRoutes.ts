export type SupabaseRouteTarget =
  | { kind: 'public_brand' }
  | { kind: 'claim_status' }
  | { kind: 'claim_admin' }
  | { kind: 'login' }
  | { kind: 'logout' }
  | { kind: 'me' }
  | { kind: 'rpc'; action: string; params: Record<string, string> };

export function parseSupabaseRoute(rawUrl: string, method = 'GET'): SupabaseRouteTarget | null {
  const upperMethod = method.toUpperCase();
  const parsed = new URL(rawUrl, 'http://localhost');
  const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
  const queryParams: Record<string, string> = {};
  parsed.searchParams.forEach((value, key) => {
    queryParams[key] = value;
  });

  if (pathname === '/api/public/school-profile' && upperMethod === 'GET') {
    return { kind: 'public_brand' };
  }
  if (pathname === '/api/auth/claim-status' && upperMethod === 'GET') {
    return { kind: 'claim_status' };
  }
  if (pathname === '/api/auth/claim-admin' && upperMethod === 'POST') {
    return { kind: 'claim_admin' };
  }
  if (pathname === '/api/auth/login' && upperMethod === 'POST') {
    return { kind: 'login' };
  }
  if (pathname === '/api/auth/logout' && upperMethod === 'POST') {
    return { kind: 'logout' };
  }
  if (pathname === '/api/auth/me' && upperMethod === 'GET') {
    return { kind: 'me' };
  }

  if (pathname === '/api/dashboard' && upperMethod === 'GET') {
    return { kind: 'rpc', action: 'dashboard', params: queryParams };
  }
  if (pathname === '/api/school-profile') {
    if (upperMethod === 'GET') return { kind: 'rpc', action: 'get_school_profile', params: {} };
    if (upperMethod === 'PUT') return { kind: 'rpc', action: 'update_school_profile', params: {} };
  }
  if (pathname === '/api/academic-years' && upperMethod === 'POST') {
    return { kind: 'rpc', action: 'create_academic_year', params: {} };
  }

  if (pathname === '/api/participants') {
    if (upperMethod === 'GET') return { kind: 'rpc', action: 'list_participants', params: {} };
    if (upperMethod === 'POST') return { kind: 'rpc', action: 'create_participant', params: {} };
  }
  if (pathname === '/api/participants/import' && upperMethod === 'POST') {
    return { kind: 'rpc', action: 'import_participants', params: {} };
  }
  let m = pathname.match(/^\/api\/participants\/([^/]+)\/reset-password$/);
  if (m && upperMethod === 'POST') {
    return { kind: 'rpc', action: 'reset_participant_password', params: { id: decodeURIComponent(m[1]) } };
  }
  m = pathname.match(/^\/api\/participants\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (upperMethod === 'PUT') return { kind: 'rpc', action: 'update_participant', params: { id } };
    if (upperMethod === 'DELETE') return { kind: 'rpc', action: 'delete_participant', params: { id } };
  }

  if (pathname === '/api/users') {
    if (upperMethod === 'GET') return { kind: 'rpc', action: 'list_users', params: {} };
    if (upperMethod === 'POST') return { kind: 'rpc', action: 'create_user', params: {} };
  }
  m = pathname.match(/^\/api\/users\/([^/]+)\/reset-password$/);
  if (m && upperMethod === 'POST') {
    return { kind: 'rpc', action: 'reset_user_password', params: { id: decodeURIComponent(m[1]) } };
  }
  m = pathname.match(/^\/api\/users\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (upperMethod === 'PUT') return { kind: 'rpc', action: 'update_user', params: { id } };
    if (upperMethod === 'DELETE') return { kind: 'rpc', action: 'delete_user', params: { id } };
  }

  if (pathname === '/api/question-banks') {
    if (upperMethod === 'GET') return { kind: 'rpc', action: 'list_question_banks', params: {} };
    if (upperMethod === 'POST') return { kind: 'rpc', action: 'create_question_bank', params: {} };
  }
  m = pathname.match(/^\/api\/question-banks\/([^/]+)\/duplicate$/);
  if (m && upperMethod === 'POST') {
    return { kind: 'rpc', action: 'duplicate_question_bank', params: { id: decodeURIComponent(m[1]) } };
  }
  m = pathname.match(/^\/api\/question-banks\/([^/]+)\/questions\/import$/);
  if (m && upperMethod === 'POST') {
    return { kind: 'rpc', action: 'import_questions', params: { id: decodeURIComponent(m[1]) } };
  }
  m = pathname.match(/^\/api\/question-banks\/([^/]+)\/questions$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (upperMethod === 'GET') return { kind: 'rpc', action: 'get_bank_questions', params: { id } };
    if (upperMethod === 'POST') return { kind: 'rpc', action: 'create_question', params: { id } };
  }
  m = pathname.match(/^\/api\/question-banks\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (upperMethod === 'PUT') return { kind: 'rpc', action: 'update_question_bank', params: { id } };
    if (upperMethod === 'DELETE') return { kind: 'rpc', action: 'delete_question_bank', params: { id } };
  }
  m = pathname.match(/^\/api\/questions\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (upperMethod === 'PUT') return { kind: 'rpc', action: 'update_question', params: { id } };
    if (upperMethod === 'DELETE') return { kind: 'rpc', action: 'delete_question', params: { id } };
  }

  if (pathname === '/api/schedules') {
    if (upperMethod === 'GET') return { kind: 'rpc', action: 'list_schedules', params: {} };
    if (upperMethod === 'POST') return { kind: 'rpc', action: 'create_schedule', params: {} };
  }
  m = pathname.match(/^\/api\/schedules\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (upperMethod === 'PUT') return { kind: 'rpc', action: 'update_schedule', params: { id } };
    if (upperMethod === 'DELETE') return { kind: 'rpc', action: 'delete_schedule', params: { id } };
  }

  if (pathname === '/api/tokens' && upperMethod === 'GET') {
    return { kind: 'rpc', action: 'list_tokens', params: {} };
  }
  if (pathname === '/api/tokens/generate' && upperMethod === 'POST') {
    return { kind: 'rpc', action: 'generate_token', params: {} };
  }
  m = pathname.match(/^\/api\/tokens\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (upperMethod === 'PUT') return { kind: 'rpc', action: 'update_token', params: { id } };
    if (upperMethod === 'DELETE') return { kind: 'rpc', action: 'delete_token', params: { id } };
  }

  if (pathname === '/api/monitoring' && upperMethod === 'GET') {
    return { kind: 'rpc', action: 'get_monitoring', params: {} };
  }
  m = pathname.match(/^\/api\/monitoring\/sessions\/([^/]+)\/(detail|force-finish|unblock|reset)$/);
  if (m) {
    const sessionId = decodeURIComponent(m[1]);
    const sub = m[2];
    if (sub === 'detail' && upperMethod === 'GET') {
      return { kind: 'rpc', action: 'get_session_detail', params: { sessionId } };
    }
    if (sub === 'force-finish' && upperMethod === 'POST') {
      return { kind: 'rpc', action: 'force_finish_session', params: { sessionId } };
    }
    if (sub === 'unblock' && upperMethod === 'POST') {
      return { kind: 'rpc', action: 'unblock_session', params: { sessionId } };
    }
    if (sub === 'reset' && upperMethod === 'POST') {
      return { kind: 'rpc', action: 'reset_session', params: { sessionId } };
    }
  }

  if (pathname === '/api/audit-logs' && upperMethod === 'GET') {
    return { kind: 'rpc', action: 'list_audit_logs', params: {} };
  }
  if (pathname === '/api/results' && upperMethod === 'GET') {
    return { kind: 'rpc', action: 'list_results', params: {} };
  }
  m = pathname.match(/^\/api\/results\/schedule\/([^/]+)\/analysis$/);
  if (m && upperMethod === 'GET') {
    return {
      kind: 'rpc',
      action: 'admin_schedule_item_analysis',
      params: { scheduleId: decodeURIComponent(m[1]) },
    };
  }
  m = pathname.match(/^\/api\/results\/schedule\/([^/]+)\/recap$/);
  if (m && upperMethod === 'GET') {
    return {
      kind: 'rpc',
      action: 'admin_schedule_answer_recap',
      params: { scheduleId: decodeURIComponent(m[1]) },
    };
  }
  m = pathname.match(/^\/api\/results\/([^/]+)\/review$/);
  if (m && upperMethod === 'GET') {
    return {
      kind: 'rpc',
      action: 'admin_session_review',
      params: { sessionId: decodeURIComponent(m[1]) },
    };
  }
  if (pathname === '/api/backup/logs' && upperMethod === 'GET') {
    return { kind: 'rpc', action: 'list_backup_logs', params: {} };
  }
  if (pathname === '/api/backup/export' && upperMethod === 'POST') {
    return { kind: 'rpc', action: 'export_backup', params: {} };
  }
  if (pathname === '/api/backup/restore' && upperMethod === 'POST') {
    return { kind: 'rpc', action: 'restore_backup', params: {} };
  }

  if (pathname === '/api/student/dashboard' && upperMethod === 'GET') {
    return { kind: 'rpc', action: 'student_dashboard', params: {} };
  }
  m = pathname.match(/^\/api\/student\/exam\/([^/]+)\/start$/);
  if (m && upperMethod === 'POST') {
    return { kind: 'rpc', action: 'student_start_exam', params: { scheduleId: decodeURIComponent(m[1]) } };
  }
  m = pathname.match(/^\/api\/student\/exam\/([^/]+)\/(state|answer|violation|submit|review)$/);
  if (m) {
    const sessionId = decodeURIComponent(m[1]);
    const sub = m[2];
    if (sub === 'state' && upperMethod === 'GET') {
      return { kind: 'rpc', action: 'student_exam_state', params: { sessionId } };
    }
    if (sub === 'answer' && upperMethod === 'POST') {
      return { kind: 'rpc', action: 'student_save_answer', params: { sessionId } };
    }
    if (sub === 'violation' && upperMethod === 'POST') {
      return { kind: 'rpc', action: 'student_record_violation', params: { sessionId } };
    }
    if (sub === 'submit' && upperMethod === 'POST') {
      return { kind: 'rpc', action: 'student_submit_exam', params: { sessionId } };
    }
    if (sub === 'review' && upperMethod === 'GET') {
      return { kind: 'rpc', action: 'student_session_review', params: { sessionId } };
    }
  }

  return null;
}
