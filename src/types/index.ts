export type EducationUnit = 'Pra Dasar' | 'SD' | 'SMP' | 'SMA';

export const EDUCATION_UNITS: EducationUnit[] = ['Pra Dasar', 'SD', 'SMP', 'SMA'];

export type BankEducationUnit = EducationUnit | 'Semua Unit';

export const BANK_EDUCATION_UNITS: BankEducationUnit[] = [...EDUCATION_UNITS, 'Semua Unit'];

export type StaffRole = 'administrator' | 'operator';

export type UserRole = StaffRole | 'peserta';

export type ParticipantCategory = 'Siswa' | 'Guru';

export function formatRoleLabel(role: UserRole | string): string {
  switch (role) {
    case 'administrator':
      return 'Administrator';
    case 'operator':
      return 'Operator Soal';
    case 'peserta':
      return 'Peserta Ujian';
    default:
      return role;
  }
}

export type QuestionType =
  | 'pilihan_ganda'
  | 'pilihan_ganda_kompleks'
  | 'benar_salah'
  | 'menjodohkan'
  | 'isian_singkat'
  | 'uraian';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  pilihan_ganda: 'Pilihan Ganda',
  pilihan_ganda_kompleks: 'Pilihan Ganda Kompleks',
  benar_salah: 'Benar / Salah',
  menjodohkan: 'Menjodohkan',
  isian_singkat: 'Isian Singkat',
  uraian: 'Uraian',
};

export type DifficultyLevel = 'mudah' | 'sedang' | 'sulit';

export type ExamScheduleStatus = 'draft' | 'terjadwal' | 'berlangsung' | 'selesai' | 'arsip';

export type ExamSessionStatus =
  | 'belum_mulai'
  | 'sedang_ujian'
  | 'selesai'
  | 'diblokir'
  | 'dihentikan_paksa';

export interface SchoolProfile {
  id: string;
  school_name: string;
  app_name: string;
  address: string;
  logo_url: string;
  email: string;
  phone: string;
  website: string;
  system_info: string;
  active_academic_year_id: string;
  active_semester_id: string;
  updated_at: string;
}

export interface AcademicYear {
  id: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Semester {
  id: string;
  academic_year_id: string;
  name: 'Ganjil' | 'Genap';
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  username: string;
  role: StaffRole;
  unit: 'Semua Unit';
  is_active: boolean;
  permissions: string[];
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Participant {
  id: string;
  full_name: string;
  participant_code: string;
  unit: EducationUnit;
  class_name: string;
  category: ParticipantCategory;
  username: string;
  is_active: boolean;
  has_password: boolean;
  created_at: string;
  updated_at: string;
}

export interface QuestionBank {
  id: string;
  code: string;
  name: string;
  exam_title: string;
  description: string;
  unit: BankEducationUnit;
  subject: string;
  class_name: string;
  academic_year_id: string;
  semester_id: string;
  kkm: number;
  status: 'aktif' | 'draft' | 'arsip';
  created_by: string;
  question_count?: number;
  created_at: string;
  updated_at: string;
}

export interface QuestionOption {
  id: string;
  question_id: string;
  label: string;
  option_text: string;
  match_target?: string;
  is_correct: boolean;
  order_index: number;
}

export interface Question {
  id: string;
  bank_id: string;
  question_type: QuestionType;
  prompt: string;
  media_url?: string;
  options: QuestionOption[];
  correct_answer?: string | string[] | Record<string, string>;
  weight: number;
  explanation: string;
  difficulty: DifficultyLevel;
  order_index: number;
  created_at: string;
  updated_at: string;
}

export interface AntiCheatConfig {
  detect_tab_switch: boolean;
  detect_focus_loss: boolean;
  block_copy_paste: boolean;
  block_right_click: boolean;
  require_fullscreen: boolean;
  detect_fullscreen_exit: boolean;
  max_violations: number;
}

export interface ExamSchedule {
  id: string;
  name: string;
  bank_id: string;
  exam_type: string;
  unit: BankEducationUnit;
  target_classes: string[];
  academic_year_id: string;
  semester_id: string;
  exam_date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  status: ExamScheduleStatus;
  require_token: boolean;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  show_results: boolean;
  show_explanation: boolean;
  max_attempts: number;
  auto_save: boolean;
  kkm_override: number | null;
  allow_navigation_jump: boolean;
  anti_cheat: AntiCheatConfig;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ExamToken {
  id: string;
  schedule_id: string;
  token_code: string;
  is_active: boolean;
  validity_minutes: number;
  auto_refresh_minutes: number;
  created_at: string;
  expires_at: string;
  updated_at: string;
}

export interface ExamSession {
  id: string;
  schedule_id: string;
  participant_id: string;
  attempt_number: number;
  status: ExamSessionStatus;
  started_at: string | null;
  last_active_at: string | null;
  finished_at: string | null;
  violation_count: number;
  connection_status: 'online' | 'offline';
  question_order: string[];
  created_at: string;
  updated_at: string;
}

export interface ExamAnswer {
  id: string;
  session_id: string;
  question_id: string;
  answer_value: string | string[] | Record<string, string> | null;
  is_flagged: boolean;
  is_correct: boolean | null;
  points_earned: number;
  updated_at: string;
}

export interface ExamResult {
  id: string;
  session_id: string;
  schedule_id: string;
  participant_id: string;
  score: number;
  max_score: number;
  percentage: number;
  kkm: number;
  is_passed: boolean;
  started_at: string;
  finished_at: string;
  duration_seconds: number;
  created_at: string;
  updated_at: string;
}

export interface ExamViolation {
  id: string;
  session_id: string;
  participant_id: string;
  schedule_id: string;
  violation_type: string;
  description: string;
  occurred_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string;
  actor_name: string;
  actor_role: UserRole;
  action: string;
  target_type: string;
  target_id: string;
  details: string;
  created_at: string;
}

export interface BackupLog {
  id: string;
  backup_type: string;
  scope: string;
  record_count: number;
  size_bytes: number;
  created_by: string;
  action_kind: 'backup' | 'restore';
  status: 'berhasil' | 'gagal';
  created_at: string;
}

export interface AuthUser {
  id: string;
  full_name: string;
  username: string;
  email?: string;
  role: UserRole;
  unit: EducationUnit | 'Semua Unit';
  class_name?: string;
  participant_code?: string;
  category?: ParticipantCategory;
  permissions: string[];
}

export interface MonitoringRow {
  session: ExamSession;
  participant: Participant;
  schedule: ExamSchedule;
  answered_count: number;
  total_questions: number;
}

export interface ResultRow {
  result: ExamResult;
  participant: Participant;
  schedule: ExamSchedule;
  bank: QuestionBank;
  session_status?: ExamSessionStatus;
}

export interface SessionReviewOption {
  id: string;
  label: string;
  option_text: string;
  match_target?: string;
  is_correct?: boolean;
}

export interface SessionReviewItem {
  question_id: string;
  number: number;
  question_type: QuestionType;
  prompt: string;
  media_url?: string;
  weight: number;
  options: SessionReviewOption[];
  answer_value: string | string[] | Record<string, string> | null;
  is_flagged: boolean;
  is_correct: boolean | null;
  points_earned: number;
  correct_answer?: string | string[] | Record<string, string> | null;
  explanation?: string;
}

export interface SessionReviewData {
  session: ExamSession;
  result: ExamResult | null;
  participant: Participant;
  schedule: ExamSchedule;
  bank: QuestionBank;
  can_show_explanation: boolean;
  items: SessionReviewItem[];
}

export interface ScheduleQuestionAnalysis {
  question_id: string;
  number: number;
  question_type: QuestionType;
  prompt: string;
  weight: number;
  attempts: number;
  answered_count: number;
  correct_count: number;
  incorrect_count: number;
  manual_count: number;
  unanswered_count: number;
  avg_points: number;
  correct_rate: number;
}

export interface ScheduleRecapAnswerEntry {
  question_id: string;
  answer_value: string | string[] | Record<string, string> | null;
  is_flagged: boolean;
  is_correct: boolean | null;
  points_earned: number;
}

export interface ScheduleRecapParticipantRow {
  session: ExamSession;
  result: ExamResult;
  participant: Participant;
  answers: ScheduleRecapAnswerEntry[];
}

export interface ScheduleAnswerRecapData {
  schedule: ExamSchedule;
  bank: QuestionBank;
  school_profile?: SchoolProfile;
  questions: Question[];
  participants: ScheduleRecapParticipantRow[];
}

export interface ScheduleOptionDistributionEntry {
  option_id: string;
  label: string;
  option_text: string;
  is_correct: boolean;
  count: number;
  percentage: number;
}

export interface ScheduleOptionDistribution {
  question_id: string;
  number: number;
  question_type: QuestionType;
  total_attempts: number;
  blank_count: number;
  entries: ScheduleOptionDistributionEntry[];
}


