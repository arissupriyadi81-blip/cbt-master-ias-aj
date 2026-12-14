export const SUPABASE_SCHEMA_SQL = `-- ============================================================================
-- SISTEM UJIAN ONLINE AL-JANNAH — SUPABASE POSTGRESQL SCHEMA, GRANTS, RLS & RPC
-- Jalankan script ini di Supabase Dashboard -> SQL Editor -> New Query
-- Aman dijalankan berulang kali (idempotent).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Pastikan akses schema public aktif untuk role API Supabase
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 1. Trigger Function untuk updated_at otomatis
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 2. Tabel Profil Instansi (school_profiles)
CREATE TABLE IF NOT EXISTS public.school_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_name TEXT NOT NULL DEFAULT 'Sekolah Islam Al-Jannah',
  app_name TEXT NOT NULL DEFAULT 'Sistem Ujian Online Al-Jannah',
  address TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  system_info TEXT NOT NULL DEFAULT '',
  active_academic_year_id UUID NULL,
  active_semester_id UUID NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabel Tahun Ajaran (academic_years)
CREATE TABLE IF NOT EXISTS public.academic_years (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Tabel Semester (semesters)
CREATE TABLE IF NOT EXISTS public.semesters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID NOT NULL REFERENCES public.academic_years(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (name IN ('Ganjil', 'Genap')),
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tabel User Profiles (Administrator & Operator Soal)
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('administrator', 'operator')),
  unit TEXT NOT NULL DEFAULT 'Semua Unit' CHECK (unit IN ('Semua Unit')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_login_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migrasi aman bila tabel user_profiles sebelumnya memakai FK ke auth.users atau role guru
DO $$
BEGIN
  ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE NULL;
  ALTER TABLE public.user_profiles ALTER COLUMN id SET DEFAULT gen_random_uuid();
  ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_id_fkey;
  ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_role_check;
  UPDATE public.user_profiles SET role = 'operator' WHERE role = 'guru';
  ALTER TABLE public.user_profiles ADD CONSTRAINT user_profiles_role_check CHECK (role IN ('administrator', 'operator'));
  ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_unit_check;
  UPDATE public.user_profiles SET unit = 'Semua Unit' WHERE unit <> 'Semua Unit';
  ALTER TABLE public.user_profiles ADD CONSTRAINT user_profiles_unit_check CHECK (unit IN ('Semua Unit'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 6. Tabel Peserta Ujian (participants)
CREATE TABLE IF NOT EXISTS public.participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  participant_code TEXT NOT NULL UNIQUE,
  unit TEXT NOT NULL CHECK (unit IN ('Pra Dasar', 'SD', 'SMP', 'SMA')),
  class_name TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK (category IN ('Siswa', 'Guru')),
  username TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Tabel Bank Soal (question_banks)
CREATE TABLE IF NOT EXISTS public.question_banks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  exam_title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  unit TEXT NOT NULL CHECK (unit IN ('Pra Dasar', 'SD', 'SMP', 'SMA', 'Semua Unit')),
  subject TEXT NOT NULL,
  class_name TEXT NOT NULL,
  academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
  semester_id UUID REFERENCES public.semesters(id) ON DELETE SET NULL,
  kkm NUMERIC(5,2) NOT NULL DEFAULT 75,
  status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'draft', 'arsip')),
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Tabel Soal (questions)
CREATE TABLE IF NOT EXISTS public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_id UUID NOT NULL REFERENCES public.question_banks(id) ON DELETE CASCADE,
  question_type TEXT NOT NULL CHECK (question_type IN (
    'pilihan_ganda', 'pilihan_ganda_kompleks', 'benar_salah',
    'menjodohkan', 'isian_singkat', 'uraian'
  )),
  prompt TEXT NOT NULL,
  media_url TEXT NULL,
  correct_answer JSONB NULL,
  weight NUMERIC(6,2) NOT NULL DEFAULT 1,
  explanation TEXT NOT NULL DEFAULT '',
  difficulty TEXT NOT NULL DEFAULT 'sedang' CHECK (difficulty IN ('mudah', 'sedang', 'sulit')),
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Tabel Opsi Jawaban (question_options)
CREATE TABLE IF NOT EXISTS public.question_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  option_text TEXT NOT NULL,
  match_target TEXT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Tabel Jadwal Ujian (exam_schedules)
CREATE TABLE IF NOT EXISTS public.exam_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  bank_id UUID NOT NULL REFERENCES public.question_banks(id) ON DELETE RESTRICT,
  exam_type TEXT NOT NULL DEFAULT 'Ujian Tengah Semester',
  unit TEXT NOT NULL CHECK (unit IN ('Pra Dasar', 'SD', 'SMP', 'SMA', 'Semua Unit')),
  target_classes JSONB NOT NULL DEFAULT '[]'::jsonb,
  academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
  semester_id UUID REFERENCES public.semesters(id) ON DELETE SET NULL,
  exam_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  status TEXT NOT NULL DEFAULT 'terjadwal' CHECK (status IN ('draft', 'terjadwal', 'berlangsung', 'selesai', 'arsip')),
  require_token BOOLEAN NOT NULL DEFAULT TRUE,
  shuffle_questions BOOLEAN NOT NULL DEFAULT TRUE,
  shuffle_options BOOLEAN NOT NULL DEFAULT TRUE,
  show_results BOOLEAN NOT NULL DEFAULT TRUE,
  show_explanation BOOLEAN NOT NULL DEFAULT FALSE,
  max_attempts INTEGER NOT NULL DEFAULT 1,
  auto_save BOOLEAN NOT NULL DEFAULT TRUE,
  kkm_override NUMERIC(5,2) NULL,
  allow_navigation_jump BOOLEAN NOT NULL DEFAULT TRUE,
  anti_cheat JSONB NOT NULL DEFAULT '{"detect_tab_switch":true,"detect_focus_loss":true,"block_copy_paste":true,"block_right_click":true,"require_fullscreen":false,"detect_fullscreen_exit":true,"max_violations":3}'::jsonb,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Migrasi idempoten agar constraint unit bank soal & jadwal mendukung 'Semua Unit'
DO $$
BEGIN
  ALTER TABLE public.question_banks DROP CONSTRAINT IF EXISTS question_banks_unit_check;
  ALTER TABLE public.question_banks ADD CONSTRAINT question_banks_unit_check
    CHECK (unit IN ('Pra Dasar', 'SD', 'SMP', 'SMA', 'Semua Unit'));
  ALTER TABLE public.exam_schedules DROP CONSTRAINT IF EXISTS exam_schedules_unit_check;
  ALTER TABLE public.exam_schedules ADD CONSTRAINT exam_schedules_unit_check
    CHECK (unit IN ('Pra Dasar', 'SD', 'SMP', 'SMA', 'Semua Unit'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 11. Tabel Token Ujian (exam_tokens)
CREATE TABLE IF NOT EXISTS public.exam_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES public.exam_schedules(id) ON DELETE CASCADE,
  token_code TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  validity_minutes INTEGER NOT NULL DEFAULT 30,
  auto_refresh_minutes INTEGER NOT NULL DEFAULT 15,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Tabel Sesi Ujian Peserta (exam_sessions)
CREATE TABLE IF NOT EXISTS public.exam_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES public.exam_schedules(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'belum_mulai' CHECK (status IN (
    'belum_mulai', 'sedang_ujian', 'selesai', 'diblokir', 'dihentikan_paksa'
  )),
  started_at TIMESTAMPTZ NULL,
  last_active_at TIMESTAMPTZ NULL,
  finished_at TIMESTAMPTZ NULL,
  violation_count INTEGER NOT NULL DEFAULT 0,
  connection_status TEXT NOT NULL DEFAULT 'online' CHECK (connection_status IN ('online', 'offline')),
  question_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Tabel Jawaban Peserta (exam_answers)
CREATE TABLE IF NOT EXISTS public.exam_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  answer_value JSONB NULL,
  is_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  is_correct BOOLEAN NULL,
  points_earned NUMERIC(6,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, question_id)
);

-- 14. Tabel Hasil Ujian (exam_results)
CREATE TABLE IF NOT EXISTS public.exam_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL UNIQUE REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  schedule_id UUID NOT NULL REFERENCES public.exam_schedules(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  score NUMERIC(8,2) NOT NULL DEFAULT 0,
  max_score NUMERIC(8,2) NOT NULL DEFAULT 0,
  percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  kkm NUMERIC(5,2) NOT NULL DEFAULT 75,
  is_passed BOOLEAN NOT NULL DEFAULT FALSE,
  started_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 15. Tabel Pelanggaran Ujian (exam_violations)
CREATE TABLE IF NOT EXISTS public.exam_violations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  participant_id UUID NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  schedule_id UUID NOT NULL REFERENCES public.exam_schedules(id) ON DELETE CASCADE,
  violation_type TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 16. Tabel Audit Logs & Backup Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.backup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_type TEXT NOT NULL,
  scope TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  action_kind TEXT NOT NULL CHECK (action_kind IN ('backup', 'restore')),
  status TEXT NOT NULL CHECK (status IN ('berhasil', 'gagal')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 17. Tabel Privat Kredensial & Sesi Online (TIDAK PERNAH diekspos ke anon/authenticated)
CREATE TABLE IF NOT EXISTS public.app_credentials (
  account_id UUID PRIMARY KEY,
  account_type TEXT NOT NULL CHECK (account_type IN ('staff', 'participant')),
  password_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.app_sessions (
  token TEXT PRIMARY KEY,
  account_id UUID NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('administrator', 'operator', 'peserta')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- DATA AWAL (IDEMPOTENT SEED)
-- ============================================================================
DO $$
DECLARE
  v_year_id UUID;
  v_sem_ganjil UUID;
BEGIN
  SELECT id INTO v_year_id FROM public.academic_years WHERE is_active = TRUE LIMIT 1;
  IF v_year_id IS NULL THEN
    SELECT id INTO v_year_id FROM public.academic_years ORDER BY created_at DESC LIMIT 1;
  END IF;
  IF v_year_id IS NULL THEN
    INSERT INTO public.academic_years (name, is_active)
    VALUES ('2026/2027', TRUE)
    RETURNING id INTO v_year_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.semesters WHERE academic_year_id = v_year_id) THEN
    INSERT INTO public.semesters (academic_year_id, name, is_active)
    VALUES
      (v_year_id, 'Ganjil', TRUE),
      (v_year_id, 'Genap', FALSE);
  END IF;

  SELECT id INTO v_sem_ganjil
  FROM public.semesters
  WHERE academic_year_id = v_year_id
  ORDER BY is_active DESC, created_at ASC
  LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.school_profiles) THEN
    INSERT INTO public.school_profiles (
      school_name, app_name, address, logo_url, email, phone, website,
      system_info, active_academic_year_id, active_semester_id
    ) VALUES (
      'Sekolah Islam Al-Jannah',
      'Sistem Ujian Online Al-Jannah',
      'Jl. Jambore No. 4, Pondok Ranggon, Cipayung, Jakarta Timur',
      '/src/assets/images/aljannah_school_logo_1796105413648.jpg',
      'info@aljannah.sch.id',
      '(021) 8459-0001',
      'https://aljannah.sch.id',
      'Platform Asesmen Digital Terpadu untuk unit Pra Dasar, SD, SMP, dan SMA.',
      v_year_id,
      v_sem_ganjil
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.user_profiles WHERE role = 'administrator') THEN
    INSERT INTO public.user_profiles (
      full_name, email, username, role, unit, is_active, permissions
    ) VALUES (
      'Administrator Utama',
      'admin@aljannah.sch.id',
      'admin',
      'administrator',
      'Semua Unit',
      TRUE,
      '["all"]'::jsonb
    );
  END IF;
END $$;

-- ============================================================================
-- HELPER FUNCTIONS UNTUK ROW LEVEL SECURITY (RLS)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS TEXT AS $$
  SELECT role FROM public.user_profiles
  WHERE (id = auth.uid() OR auth_user_id = auth.uid()) AND is_active = TRUE
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_staff_unit()
RETURNS TEXT AS $$
  SELECT unit FROM public.user_profiles
  WHERE (id = auth.uid() OR auth_user_id = auth.uid()) AND is_active = TRUE
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.current_participant_id()
RETURNS UUID AS $$
  SELECT id FROM public.participants
  WHERE auth_user_id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- ============================================================================
-- VIEW AMAN UNTUK PESERTA (MENYEMBUNYIKAN KUNCI JAWABAN & PEMBAHASAN)
-- ============================================================================
CREATE OR REPLACE VIEW public.student_questions_safe AS
SELECT
  q.id, q.bank_id, q.question_type, q.prompt, q.media_url,
  q.weight, q.difficulty, q.order_index
FROM public.questions q;

CREATE OR REPLACE VIEW public.student_question_options_safe AS
SELECT
  o.id, o.question_id, o.label, o.option_text, o.match_target, o.order_index
FROM public.question_options o;

-- ============================================================================
-- GRANT PRIVILEGES SCHEMA & TABLES (MEMPERBAIKI PERMISSION DENIED)
-- ============================================================================
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

GRANT SELECT ON public.school_profiles, public.academic_years, public.semesters TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.school_profiles, public.academic_years, public.semesters TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.user_profiles,
  public.participants,
  public.question_banks,
  public.questions,
  public.question_options,
  public.exam_schedules,
  public.exam_tokens,
  public.exam_sessions,
  public.exam_answers,
  public.exam_results,
  public.exam_violations,
  public.audit_logs,
  public.backup_logs
TO authenticated;

GRANT SELECT ON public.student_questions_safe, public.student_question_options_safe TO authenticated;

REVOKE ALL ON TABLE public.app_credentials FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.app_sessions FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- AKTIFKAN ROW LEVEL SECURITY (RLS) & POLICIES PADA SEMUA TABEL
-- ============================================================================
ALTER TABLE public.school_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.semesters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_banks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_violations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_sessions ENABLE ROW LEVEL SECURITY;

-- School Profiles & Tahun Ajaran / Semester
DROP POLICY IF EXISTS "Read school profile" ON public.school_profiles;
CREATE POLICY "Read school profile" ON public.school_profiles FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin manage school profile" ON public.school_profiles;
CREATE POLICY "Admin manage school profile" ON public.school_profiles FOR ALL
  USING (public.current_staff_role() = 'administrator');

DROP POLICY IF EXISTS "Read academic years" ON public.academic_years;
CREATE POLICY "Read academic years" ON public.academic_years FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin manage academic years" ON public.academic_years;
CREATE POLICY "Admin manage academic years" ON public.academic_years FOR ALL
  USING (public.current_staff_role() = 'administrator');

DROP POLICY IF EXISTS "Read semesters" ON public.semesters;
CREATE POLICY "Read semesters" ON public.semesters FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admin manage semesters" ON public.semesters;
CREATE POLICY "Admin manage semesters" ON public.semesters FOR ALL
  USING (public.current_staff_role() = 'administrator');

-- User Profiles
DROP POLICY IF EXISTS "Staff read own profile" ON public.user_profiles;
CREATE POLICY "Staff read own profile" ON public.user_profiles FOR SELECT
  USING (id = auth.uid() OR auth_user_id = auth.uid() OR public.current_staff_role() = 'administrator');
DROP POLICY IF EXISTS "Admin manage users" ON public.user_profiles;
CREATE POLICY "Admin manage users" ON public.user_profiles FOR ALL
  USING (public.current_staff_role() = 'administrator');

-- Participants
DROP POLICY IF EXISTS "Admin full participants" ON public.participants;
CREATE POLICY "Admin full participants" ON public.participants FOR ALL
  USING (public.current_staff_role() = 'administrator');
DROP POLICY IF EXISTS "Staff read unit participants" ON public.participants;
CREATE POLICY "Staff read unit participants" ON public.participants FOR SELECT
  USING (
    public.current_staff_role() = 'operator'
    AND (public.current_staff_unit() = 'Semua Unit' OR unit = public.current_staff_unit())
  );
DROP POLICY IF EXISTS "Student read own participant" ON public.participants;
CREATE POLICY "Student read own participant" ON public.participants FOR SELECT
  USING (auth_user_id = auth.uid());

-- Question Banks, Questions, Options
DROP POLICY IF EXISTS "Staff manage question banks" ON public.question_banks;
CREATE POLICY "Staff manage question banks" ON public.question_banks FOR ALL
  USING (
    public.current_staff_role() = 'administrator'
    OR (public.current_staff_role() = 'operator'
        AND (public.current_staff_unit() = 'Semua Unit' OR unit = 'Semua Unit' OR unit = public.current_staff_unit()))
  );
DROP POLICY IF EXISTS "Staff manage questions" ON public.questions;
CREATE POLICY "Staff manage questions" ON public.questions FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
DROP POLICY IF EXISTS "Staff manage options" ON public.question_options;
CREATE POLICY "Staff manage options" ON public.question_options FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));

-- Schedules & Tokens
DROP POLICY IF EXISTS "Staff manage schedules" ON public.exam_schedules;
CREATE POLICY "Staff manage schedules" ON public.exam_schedules FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
DROP POLICY IF EXISTS "Student read unit schedules" ON public.exam_schedules;
CREATE POLICY "Student read unit schedules" ON public.exam_schedules FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.participants p
      WHERE p.auth_user_id = auth.uid()
        AND (LOWER(TRIM(exam_schedules.unit)) = 'semua unit' OR LOWER(TRIM(p.unit)) = LOWER(TRIM(exam_schedules.unit)))
        AND p.is_active = TRUE
    )
  );

DROP POLICY IF EXISTS "Staff manage tokens" ON public.exam_tokens;
CREATE POLICY "Staff manage tokens" ON public.exam_tokens FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));

-- Sessions, Answers, Results, Violations, Audit, Backup
DROP POLICY IF EXISTS "Staff manage sessions" ON public.exam_sessions;
CREATE POLICY "Staff manage sessions" ON public.exam_sessions FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
DROP POLICY IF EXISTS "Student read own sessions" ON public.exam_sessions;
CREATE POLICY "Student read own sessions" ON public.exam_sessions FOR SELECT
  USING (participant_id = public.current_participant_id());
DROP POLICY IF EXISTS "Student insert own session" ON public.exam_sessions;
CREATE POLICY "Student insert own session" ON public.exam_sessions FOR INSERT
  WITH CHECK (participant_id = public.current_participant_id() AND status = 'sedang_ujian');

DROP POLICY IF EXISTS "Staff manage answers" ON public.exam_answers;
CREATE POLICY "Staff manage answers" ON public.exam_answers FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
DROP POLICY IF EXISTS "Student manage own answers" ON public.exam_answers;
CREATE POLICY "Student manage own answers" ON public.exam_answers FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.exam_sessions s
      WHERE s.id = exam_answers.session_id
        AND s.participant_id = public.current_participant_id()
        AND s.status = 'sedang_ujian'
    )
  );

DROP POLICY IF EXISTS "Staff read/manage results" ON public.exam_results;
CREATE POLICY "Staff read/manage results" ON public.exam_results FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
DROP POLICY IF EXISTS "Student read own allowed results" ON public.exam_results;
CREATE POLICY "Student read own allowed results" ON public.exam_results FOR SELECT
  USING (
    participant_id = public.current_participant_id()
    AND EXISTS (
      SELECT 1 FROM public.exam_schedules sch
      WHERE sch.id = exam_results.schedule_id AND sch.show_results = TRUE
    )
  );

DROP POLICY IF EXISTS "Staff manage violations" ON public.exam_violations;
CREATE POLICY "Staff manage violations" ON public.exam_violations FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
DROP POLICY IF EXISTS "Student insert own violation" ON public.exam_violations;
CREATE POLICY "Student insert own violation" ON public.exam_violations FOR INSERT
  WITH CHECK (participant_id = public.current_participant_id());

DROP POLICY IF EXISTS "Admin read audit logs" ON public.audit_logs;
CREATE POLICY "Admin read audit logs" ON public.audit_logs FOR SELECT
  USING (public.current_staff_role() = 'administrator');
DROP POLICY IF EXISTS "Staff insert audit logs" ON public.audit_logs;
CREATE POLICY "Staff insert audit logs" ON public.audit_logs FOR INSERT
  WITH CHECK (public.current_staff_role() IN ('administrator', 'operator'));

DROP POLICY IF EXISTS "Admin manage backup logs" ON public.backup_logs;
CREATE POLICY "Admin manage backup logs" ON public.backup_logs FOR ALL
  USING (public.current_staff_role() = 'administrator');

-- ============================================================================
-- FUNGSI RPC & OTORISASI ONLINE LANGSUNG (TANPA LOCAL STORAGE)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.app_safe_uuid(p_text TEXT)
RETURNS UUID AS $$
BEGIN
  IF p_text IS NULL OR TRIM(p_text) = '' THEN
    RETURN gen_random_uuid();
  END IF;
  IF TRIM(p_text) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN TRIM(p_text)::uuid;
  END IF;
  RETURN md5(TRIM(p_text))::uuid;
END;
$$ LANGUAGE plpgsql IMMUTABLE SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.app_random_token(p_len INTEGER DEFAULT 6)
RETURNS TEXT AS $$
DECLARE
  v_chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_out TEXT := '';
  v_i INTEGER;
BEGIN
  FOR v_i IN 1..GREATEST(4, p_len) LOOP
    v_out := v_out || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
  END LOOP;
  RETURN v_out;
END;
$$ LANGUAGE plpgsql VOLATILE SET search_path = public;

CREATE OR REPLACE FUNCTION public.app_refresh_auto_tokens()
RETURNS VOID AS $$
DECLARE
  v_tok RECORD;
BEGIN
  FOR v_tok IN
    SELECT * FROM public.exam_tokens
    WHERE is_active = TRUE AND auto_refresh_minutes > 0 AND expires_at <= NOW()
  LOOP
    UPDATE public.exam_tokens
    SET
      token_code = public.app_random_token(6),
      created_at = NOW(),
      expires_at = NOW() + (v_tok.validity_minutes * INTERVAL '1 minute'),
      updated_at = NOW()
    WHERE id = v_tok.id;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.app_grade_question(p_question_id UUID, p_answer JSONB)
RETURNS TABLE(is_correct BOOLEAN, points_earned NUMERIC, max_points NUMERIC) AS $$
DECLARE
  v_q RECORD;
  v_max NUMERIC;
  v_answer_type TEXT;
  v_expected_id TEXT;
  v_expected_label TEXT;
  v_actual TEXT;
  v_correct_ids TEXT[];
  v_selected_ids TEXT[];
  v_wrong BOOLEAN;
  v_pair_count INTEGER;
  v_matched INTEGER;
  v_opt RECORD;
  v_variants TEXT[];
  v_norm_actual TEXT;
  v_kw TEXT;
  v_hits INTEGER;
  v_kw_total INTEGER;
BEGIN
  SELECT * INTO v_q FROM public.questions WHERE id = p_question_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, 0::numeric, 1::numeric;
    RETURN;
  END IF;

  v_max := CASE WHEN v_q.weight > 0 THEN v_q.weight ELSE 1 END;
  v_answer_type := jsonb_typeof(p_answer);

  IF p_answer IS NULL OR v_answer_type = 'null'
     OR (v_answer_type = 'string' AND TRIM(p_answer #>> '{}') = '')
     OR (v_answer_type = 'array' AND jsonb_array_length(p_answer) = 0) THEN
    RETURN QUERY SELECT
      CASE WHEN v_q.question_type = 'uraian' THEN NULL::boolean ELSE FALSE END,
      0::numeric,
      v_max;
    RETURN;
  END IF;

  IF v_q.question_type IN ('pilihan_ganda', 'benar_salah') THEN
    SELECT o.id::text, o.label INTO v_expected_id, v_expected_label
    FROM public.question_options o
    WHERE o.question_id = v_q.id AND o.is_correct = TRUE
    ORDER BY o.order_index ASC
    LIMIT 1;

    v_actual := COALESCE(p_answer #>> '{}', '');
    IF v_actual <> '' AND (
      v_actual = COALESCE(v_q.correct_answer #>> '{}', '')
      OR (v_expected_id IS NOT NULL AND (v_actual = v_expected_id OR v_actual = v_expected_label))
    ) THEN
      RETURN QUERY SELECT TRUE, v_max, v_max;
    ELSE
      RETURN QUERY SELECT FALSE, 0::numeric, v_max;
    END IF;
    RETURN;

  ELSIF v_q.question_type = 'pilihan_ganda_kompleks' THEN
    SELECT COALESCE(array_agg(o.id::text ORDER BY o.id::text), ARRAY[]::text[])
    INTO v_correct_ids
    FROM public.question_options o
    WHERE o.question_id = v_q.id AND o.is_correct = TRUE;

    IF v_answer_type = 'array' THEN
      SELECT COALESCE(array_agg(DISTINCT elem ORDER BY elem), ARRAY[]::text[])
      INTO v_selected_ids
      FROM jsonb_array_elements_text(p_answer) AS elem;
    ELSE
      v_selected_ids := ARRAY[]::text[];
    END IF;

    IF array_length(v_correct_ids, 1) IS NULL THEN
      RETURN QUERY SELECT FALSE, 0::numeric, v_max;
      RETURN;
    END IF;

    IF v_correct_ids = v_selected_ids THEN
      RETURN QUERY SELECT TRUE, v_max, v_max;
      RETURN;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM unnest(v_selected_ids) AS s WHERE NOT (s = ANY(v_correct_ids))
    ) INTO v_wrong;

    IF NOT v_wrong AND COALESCE(array_length(v_selected_ids, 1), 0) > 0 THEN
      RETURN QUERY SELECT FALSE,
        ROUND((array_length(v_selected_ids, 1)::numeric / array_length(v_correct_ids, 1)::numeric) * v_max, 2),
        v_max;
    ELSE
      RETURN QUERY SELECT FALSE, 0::numeric, v_max;
    END IF;
    RETURN;

  ELSIF v_q.question_type = 'menjodohkan' THEN
    SELECT COUNT(*) INTO v_pair_count
    FROM public.question_options o
    WHERE o.question_id = v_q.id AND COALESCE(TRIM(o.match_target), '') <> '';

    IF v_pair_count = 0 OR v_answer_type <> 'object' THEN
      RETURN QUERY SELECT FALSE, 0::numeric, v_max;
      RETURN;
    END IF;

    v_matched := 0;
    FOR v_opt IN
      SELECT id::text AS opt_id, TRIM(match_target) AS match_target
      FROM public.question_options
      WHERE question_id = v_q.id AND COALESCE(TRIM(match_target), '') <> ''
    LOOP
      IF TRIM(COALESCE(p_answer ->> v_opt.opt_id, '')) = v_opt.match_target THEN
        v_matched := v_matched + 1;
      END IF;
    END LOOP;

    RETURN QUERY SELECT
      (v_matched = v_pair_count),
      ROUND((v_matched::numeric / v_pair_count::numeric) * v_max, 2),
      v_max;
    RETURN;

  ELSIF v_q.question_type = 'isian_singkat' THEN
    v_norm_actual := regexp_replace(LOWER(TRIM(COALESCE(p_answer #>> '{}', ''))), '\s+', ' ', 'g');
    SELECT COALESCE(array_agg(TRIM(regexp_replace(LOWER(x), '\s+', ' ', 'g'))), ARRAY[]::text[])
    INTO v_variants
    FROM unnest(string_to_array(COALESCE(v_q.correct_answer #>> '{}', ''), '|')) AS x
    WHERE TRIM(x) <> '';

    IF array_length(v_variants, 1) IS NOT NULL AND v_norm_actual = ANY(v_variants) THEN
      RETURN QUERY SELECT TRUE, v_max, v_max;
    ELSE
      RETURN QUERY SELECT FALSE, 0::numeric, v_max;
    END IF;
    RETURN;

  ELSE
    v_norm_actual := regexp_replace(
      LOWER(TRIM(regexp_replace(COALESCE(p_answer #>> '{}', ''), '<[^>]+>', ' ', 'g'))),
      '\s+',
      ' ',
      'g'
    );
    SELECT COALESCE(array_agg(TRIM(regexp_replace(LOWER(x), '\s+', ' ', 'g'))), ARRAY[]::text[])
    INTO v_variants
    FROM unnest(string_to_array(COALESCE(v_q.correct_answer #>> '{}', ''), '|')) AS x
    WHERE TRIM(x) <> '';

    v_kw_total := COALESCE(array_length(v_variants, 1), 0);
    IF v_kw_total > 0 AND length(v_norm_actual) > 0 THEN
      v_hits := 0;
      FOREACH v_kw IN ARRAY v_variants LOOP
        IF position(v_kw IN v_norm_actual) > 0 THEN
          v_hits := v_hits + 1;
        END IF;
      END LOOP;
      RETURN QUERY SELECT
        (v_hits = v_kw_total),
        ROUND((v_hits::numeric / v_kw_total::numeric) * v_max, 2),
        v_max;
    ELSE
      RETURN QUERY SELECT NULL::boolean, 0::numeric, v_max;
    END IF;
    RETURN;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.app_finalize_session(p_session_id UUID, p_target_status TEXT)
RETURNS JSONB AS $$
DECLARE
  v_session RECORD;
  v_schedule RECORD;
  v_bank_kkm NUMERIC := 75;
  v_kkm NUMERIC := 75;
  v_q RECORD;
  v_ans RECORD;
  v_graded RECORD;
  v_total_possible NUMERIC := 0;
  v_total_earned NUMERIC := 0;
  v_percentage NUMERIC := 0;
  v_is_passed BOOLEAN := FALSE;
  v_now TIMESTAMPTZ := NOW();
  v_duration INTEGER := 1;
  v_result_id UUID;
BEGIN
  SELECT * INTO v_session FROM public.exam_sessions WHERE id = p_session_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT * INTO v_schedule FROM public.exam_schedules WHERE id = v_session.schedule_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT COALESCE(kkm, 75) INTO v_bank_kkm FROM public.question_banks WHERE id = v_schedule.bank_id;
  v_kkm := COALESCE(v_schedule.kkm_override, v_bank_kkm, 75);

  FOR v_q IN SELECT id FROM public.questions WHERE bank_id = v_schedule.bank_id LOOP
    SELECT * INTO v_ans
    FROM public.exam_answers
    WHERE session_id = v_session.id AND question_id = v_q.id;

    SELECT * INTO v_graded FROM public.app_grade_question(v_q.id, v_ans.answer_value);
    v_total_possible := v_total_possible + COALESCE(v_graded.max_points, 0);
    v_total_earned := v_total_earned + COALESCE(v_graded.points_earned, 0);

    IF v_ans.id IS NOT NULL THEN
      UPDATE public.exam_answers
      SET
        is_correct = v_graded.is_correct,
        points_earned = COALESCE(v_graded.points_earned, 0),
        updated_at = v_now
      WHERE id = v_ans.id;
    END IF;
  END LOOP;

  v_total_earned := ROUND(v_total_earned, 2);
  v_percentage := CASE WHEN v_total_possible > 0 THEN ROUND((v_total_earned / v_total_possible) * 100, 2) ELSE 0 END;
  v_is_passed := v_percentage >= v_kkm;

  UPDATE public.exam_sessions
  SET
    status = p_target_status,
    finished_at = v_now,
    last_active_at = v_now,
    updated_at = v_now
  WHERE id = v_session.id;

  v_duration := GREATEST(1, ROUND(EXTRACT(EPOCH FROM (v_now - COALESCE(v_session.started_at, v_now))))::int);

  INSERT INTO public.exam_results (
    session_id, schedule_id, participant_id, score, max_score,
    percentage, kkm, is_passed, started_at, finished_at, duration_seconds
  ) VALUES (
    v_session.id, v_schedule.id, v_session.participant_id, v_total_earned, v_total_possible,
    v_percentage, v_kkm, v_is_passed, COALESCE(v_session.started_at, v_now), v_now, v_duration
  )
  ON CONFLICT (session_id) DO UPDATE SET
    score = EXCLUDED.score,
    max_score = EXCLUDED.max_score,
    percentage = EXCLUDED.percentage,
    kkm = EXCLUDED.kkm,
    is_passed = EXCLUDED.is_passed,
    finished_at = EXCLUDED.finished_at,
    duration_seconds = EXCLUDED.duration_seconds,
    updated_at = v_now
  RETURNING id INTO v_result_id;

  RETURN (SELECT to_jsonb(r) FROM public.exam_results r WHERE r.id = v_result_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.app_matches_target_classes(
  p_target_classes JSONB,
  p_class_name TEXT,
  p_category TEXT DEFAULT 'Siswa'
)
RETURNS BOOLEAN AS $$
DECLARE
  v_norm_class TEXT;
  v_norm_cat TEXT;
  v_item TEXT;
  v_norm_item TEXT;
BEGIN
  IF p_target_classes IS NULL OR jsonb_typeof(p_target_classes) <> 'array' OR jsonb_array_length(p_target_classes) = 0 THEN
    RETURN TRUE;
  END IF;

  v_norm_class := regexp_replace(LOWER(TRIM(COALESCE(p_class_name, ''))), '^kelas\s+', '');
  v_norm_class := regexp_replace(v_norm_class, '\s+', ' ', 'g');
  v_norm_cat := LOWER(TRIM(COALESCE(p_category, 'Siswa')));

  FOR v_item IN SELECT value FROM jsonb_array_elements_text(p_target_classes) LOOP
    v_norm_item := LOWER(TRIM(COALESCE(v_item, '')));
    v_norm_item := regexp_replace(v_norm_item, '\s+', ' ', 'g');
    IF v_norm_item = '' THEN
      CONTINUE;
    END IF;
    IF v_norm_item IN ('semua', 'semua kelas', 'semua peserta', 'all', 'umum', '*', '-') THEN
      RETURN TRUE;
    END IF;
    IF v_norm_cat = 'guru' AND v_norm_item = 'guru' THEN
      RETURN TRUE;
    END IF;
    v_norm_item := regexp_replace(v_norm_item, '^kelas\s+', '');
    IF v_norm_class <> '' AND v_norm_item = v_norm_class THEN
      RETURN TRUE;
    END IF;
  END LOOP;

  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(p_target_classes) t WHERE TRIM(COALESCE(t, '')) <> ''
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql IMMUTABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.app_public_school_profile()
RETURNS JSONB AS $$
DECLARE
  v_sp RECORD;
BEGIN
  SELECT school_name, app_name, logo_url, system_info, address
  INTO v_sp
  FROM public.school_profiles
  ORDER BY created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'school_name', 'Sekolah Islam Al-Jannah',
      'app_name', 'Sistem Ujian Online Al-Jannah',
      'logo_url', '/src/assets/images/aljannah_school_logo_1796105413648.jpg',
      'system_info', 'Platform Asesmen Digital Terpadu untuk Pra Dasar, SD, SMP, dan SMA.',
      'address', ''
    );
  END IF;
  RETURN to_jsonb(v_sp);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.app_claim_status()
RETURNS JSONB AS $$
DECLARE
  v_admin RECORD;
  v_claimed BOOLEAN := FALSE;
BEGIN
  SELECT id, username, email INTO v_admin
  FROM public.user_profiles
  WHERE role = 'administrator'
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_admin.id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.app_credentials WHERE account_id = v_admin.id
    ) INTO v_claimed;
  END IF;

  RETURN jsonb_build_object(
    'admin_claimed', v_claimed,
    'admin_username', COALESCE(v_admin.username, 'admin'),
    'admin_email', COALESCE(v_admin.email, 'admin@aljannah.sch.id')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.app_claim_admin(p_password TEXT)
RETURNS JSONB AS $$
DECLARE
  v_admin RECORD;
  v_token TEXT;
  v_exists BOOLEAN := FALSE;
BEGIN
  IF p_password IS NULL OR length(p_password) < 8 THEN
    RAISE EXCEPTION '400:Kata sandi administrator minimal 8 karakter.';
  END IF;

  SELECT * INTO v_admin
  FROM public.user_profiles
  WHERE role = 'administrator'
  ORDER BY created_at ASC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '404:Akun administrator tidak ditemukan.';
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.app_credentials WHERE account_id = v_admin.id) INTO v_exists;
  IF v_exists THEN
    RAISE EXCEPTION '409:Kata sandi administrator sudah diaktivasi sebelumnya.';
  END IF;

  INSERT INTO public.app_credentials (account_id, account_type, password_hash)
  VALUES (v_admin.id, 'staff', crypt(p_password, gen_salt('bf', 10)));

  UPDATE public.user_profiles SET last_login_at = NOW(), updated_at = NOW() WHERE id = v_admin.id;

  v_token := encode(gen_random_bytes(32), 'hex');
  INSERT INTO public.app_sessions (token, account_id, role, expires_at)
  VALUES (v_token, v_admin.id, 'administrator', NOW() + INTERVAL '12 hours');

  RETURN jsonb_build_object(
    'token', v_token,
    'user', jsonb_build_object(
      'id', v_admin.id,
      'full_name', v_admin.full_name,
      'username', v_admin.username,
      'email', v_admin.email,
      'role', v_admin.role,
      'unit', v_admin.unit,
      'permissions', v_admin.permissions
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.app_login(p_identifier TEXT, p_password TEXT)
RETURNS JSONB AS $$
DECLARE
  v_key TEXT := LOWER(TRIM(COALESCE(p_identifier, '')));
  v_staff RECORD;
  v_part RECORD;
  v_hash TEXT;
  v_token TEXT;
BEGIN
  IF v_key = '' OR p_password IS NULL OR p_password = '' THEN
    RAISE EXCEPTION '400:Username/email dan kata sandi wajib diisi.';
  END IF;

  -- 1. Cek Staff (Administrator / Operator Soal)
  SELECT * INTO v_staff
  FROM public.user_profiles
  WHERE LOWER(username) = v_key OR LOWER(email) = v_key
  LIMIT 1;

  IF FOUND THEN
    IF NOT v_staff.is_active THEN
      RAISE EXCEPTION '403:Akun Anda dinonaktifkan. Hubungi Administrator.';
    END IF;
    SELECT password_hash INTO v_hash
    FROM public.app_credentials
    WHERE account_id = v_staff.id AND account_type = 'staff';

    IF v_hash IS NULL THEN
      RAISE EXCEPTION '401:Akun ini belum memiliki kata sandi yang diaktivasi. Aktivasi kata sandi atau hubungi Administrator.';
    END IF;
    IF crypt(p_password, v_hash) <> v_hash THEN
      RAISE EXCEPTION '401:Username/email atau kata sandi salah.';
    END IF;

    UPDATE public.user_profiles SET last_login_at = NOW(), updated_at = NOW() WHERE id = v_staff.id;
    v_token := encode(gen_random_bytes(32), 'hex');
    INSERT INTO public.app_sessions (token, account_id, role, expires_at)
    VALUES (v_token, v_staff.id, v_staff.role, NOW() + INTERVAL '12 hours');

    RETURN jsonb_build_object(
      'token', v_token,
      'user', jsonb_build_object(
        'id', v_staff.id,
        'full_name', v_staff.full_name,
        'username', v_staff.username,
        'email', v_staff.email,
        'role', v_staff.role,
        'unit', v_staff.unit,
        'permissions', v_staff.permissions
      )
    );
  END IF;

  -- 2. Cek Peserta Ujian
  SELECT * INTO v_part
  FROM public.participants
  WHERE LOWER(username) = v_key OR LOWER(participant_code) = v_key
  LIMIT 1;

  IF FOUND THEN
    IF NOT v_part.is_active THEN
      RAISE EXCEPTION '403:Akun peserta Anda dinonaktifkan. Hubungi pengawas/admin.';
    END IF;
    SELECT password_hash INTO v_hash
    FROM public.app_credentials
    WHERE account_id = v_part.id AND account_type = 'participant';

    IF v_hash IS NULL OR crypt(p_password, v_hash) <> v_hash THEN
      RAISE EXCEPTION '401:Username/kode peserta atau kata sandi salah.';
    END IF;

    v_token := encode(gen_random_bytes(32), 'hex');
    INSERT INTO public.app_sessions (token, account_id, role, expires_at)
    VALUES (v_token, v_part.id, 'peserta', NOW() + INTERVAL '12 hours');

    RETURN jsonb_build_object(
      'token', v_token,
      'user', jsonb_build_object(
        'id', v_part.id,
        'full_name', v_part.full_name,
        'username', v_part.username,
        'role', 'peserta',
        'unit', v_part.unit,
        'class_name', v_part.class_name,
        'participant_code', v_part.participant_code,
        'category', v_part.category,
        'permissions', '["student:exam"]'::jsonb
      )
    );
  END IF;

  RAISE EXCEPTION '401:Username/email atau kata sandi salah.';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.app_me(p_token TEXT)
RETURNS JSONB AS $$
DECLARE
  v_ses RECORD;
  v_staff RECORD;
  v_part RECORD;
BEGIN
  IF p_token IS NULL OR TRIM(p_token) = '' THEN
    RETURN jsonb_build_object('user', NULL);
  END IF;

  SELECT * INTO v_ses FROM public.app_sessions WHERE token = p_token AND expires_at > NOW();
  IF NOT FOUND THEN
    RETURN jsonb_build_object('user', NULL);
  END IF;

  IF v_ses.role = 'peserta' THEN
    SELECT * INTO v_part FROM public.participants WHERE id = v_ses.account_id AND is_active = TRUE;
    IF NOT FOUND THEN RETURN jsonb_build_object('user', NULL); END IF;
    RETURN jsonb_build_object(
      'user', jsonb_build_object(
        'id', v_part.id,
        'full_name', v_part.full_name,
        'username', v_part.username,
        'role', 'peserta',
        'unit', v_part.unit,
        'class_name', v_part.class_name,
        'participant_code', v_part.participant_code,
        'category', v_part.category,
        'permissions', '["student:exam"]'::jsonb
      )
    );
  END IF;

  SELECT * INTO v_staff FROM public.user_profiles WHERE id = v_ses.account_id AND is_active = TRUE;
  IF NOT FOUND THEN RETURN jsonb_build_object('user', NULL); END IF;
  RETURN jsonb_build_object(
    'user', jsonb_build_object(
      'id', v_staff.id,
      'full_name', v_staff.full_name,
      'username', v_staff.username,
      'email', v_staff.email,
      'role', v_staff.role,
      'unit', v_staff.unit,
      'permissions', v_staff.permissions
    )
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.app_logout(p_token TEXT)
RETURNS JSONB AS $$
BEGIN
  IF p_token IS NOT NULL AND p_token <> '' THEN
    DELETE FROM public.app_sessions WHERE token = p_token;
  END IF;
  RETURN jsonb_build_object('ok', TRUE);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.app_rpc(
  p_token TEXT,
  p_action TEXT,
  p_payload JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB AS $$
DECLARE
  v_ses RECORD;
  v_actor_id UUID;
  v_actor_name TEXT;
  v_actor_role TEXT;
  v_actor_unit TEXT := 'Semua Unit';
  v_staff RECORD;
  v_part RECORD;
  v_sp RECORD;
  v_ay_id UUID;
  v_sem_id UUID;
  v_id UUID;
  v_now TIMESTAMPTZ := NOW();
  v_unit_filter TEXT;
  v_year_filter TEXT;
  v_sem_filter TEXT;
  v_cat TEXT;
  v_class TEXT;
  v_pw TEXT;
  v_row JSONB;
  v_inserted INTEGER := 0;
  v_added INTEGER := 0;
  v_idx INTEGER := 0;
  v_opt JSONB;
  v_opt_idx INTEGER := 0;
  v_q_id UUID;
  v_src_bank RECORD;
  v_src_q RECORD;
  v_sch RECORD;
  v_tok RECORD;
  v_code TEXT;
  v_val INTEGER;
  v_auto INTEGER;
  v_sess RECORD;
  v_max_vio INTEGER;
  v_blocked BOOLEAN;
  v_result JSONB;
  v_data JSONB := '{}'::jsonb;
  v_scope TEXT;
  v_record_count INTEGER := 0;
  v_size_bytes INTEGER := 0;
  v_log JSONB;
  v_restored INTEGER := 0;
  v_d JSONB;
  v_item JSONB;
  v_q_order JSONB;
  v_ans RECORD;
BEGIN
  -- 1. Verifikasi Sesi Token
  IF p_token IS NULL OR TRIM(p_token) = '' THEN
    RAISE EXCEPTION '401:Sesi tidak ditemukan. Silakan login terlebih dahulu.';
  END IF;

  SELECT * INTO v_ses FROM public.app_sessions WHERE token = p_token AND expires_at > NOW();
  IF NOT FOUND THEN
    RAISE EXCEPTION '401:Sesi telah kedaluwarsa. Silakan login ulang.';
  END IF;

  IF v_ses.role = 'peserta' THEN
    SELECT * INTO v_part FROM public.participants WHERE id = v_ses.account_id;
    IF NOT FOUND THEN RAISE EXCEPTION '401:Akun peserta tidak ditemukan.'; END IF;
    IF NOT v_part.is_active THEN RAISE EXCEPTION '403:Akun peserta dinonaktifkan.'; END IF;
    v_actor_id := v_part.id;
    v_actor_name := v_part.full_name;
    v_actor_role := 'peserta';
    v_actor_unit := v_part.unit;
  ELSE
    SELECT * INTO v_staff FROM public.user_profiles WHERE id = v_ses.account_id;
    IF NOT FOUND THEN RAISE EXCEPTION '401:Akun pengguna tidak ditemukan.'; END IF;
    IF NOT v_staff.is_active THEN RAISE EXCEPTION '403:Akun pengguna dinonaktifkan.'; END IF;
    v_actor_id := v_staff.id;
    v_actor_name := v_staff.full_name;
    v_actor_role := v_staff.role;
    v_actor_unit := v_staff.unit;
  END IF;

  -- 2. Routing Aksi & Otorisasi Role
  IF p_action = 'dashboard' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN
      RAISE EXCEPTION '403:Anda tidak memiliki hak akses untuk tindakan ini.';
    END IF;
    PERFORM public.app_refresh_auto_tokens();

    v_unit_filter := CASE
      WHEN v_actor_unit <> 'Semua Unit' THEN v_actor_unit
      WHEN NULLIF(p_payload->>'unit', '') IS NOT NULL AND p_payload->>'unit' <> 'Semua' THEN p_payload->>'unit'
      ELSE NULL
    END;
    v_year_filter := CASE
      WHEN NULLIF(p_payload->>'academic_year_id', '') IS NOT NULL AND p_payload->>'academic_year_id' <> 'Semua'
      THEN p_payload->>'academic_year_id' ELSE NULL END;
    v_sem_filter := CASE
      WHEN NULLIF(p_payload->>'semester_id', '') IS NOT NULL AND p_payload->>'semester_id' <> 'Semua'
      THEN p_payload->>'semester_id' ELSE NULL END;

    SELECT * INTO v_sp FROM public.school_profiles ORDER BY created_at ASC LIMIT 1;

    RETURN jsonb_build_object(
      'participants', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', p.id, 'full_name', p.full_name, 'participant_code', p.participant_code,
          'unit', p.unit, 'class_name', p.class_name, 'category', p.category,
          'username', p.username, 'is_active', p.is_active,
          'has_password', EXISTS(SELECT 1 FROM public.app_credentials c WHERE c.account_id = p.id),
          'created_at', p.created_at, 'updated_at', p.updated_at
        ) ORDER BY p.created_at DESC)
        FROM public.participants p
        WHERE v_unit_filter IS NULL OR p.unit = v_unit_filter
      ), '[]'::jsonb),
      'question_banks', COALESCE((
        SELECT jsonb_agg(to_jsonb(b) ORDER BY b.created_at DESC)
        FROM public.question_banks b
        WHERE (v_unit_filter IS NULL OR b.unit = v_unit_filter OR b.unit = 'Semua Unit')
          AND (v_year_filter IS NULL OR b.academic_year_id::text = v_year_filter)
          AND (v_sem_filter IS NULL OR b.semester_id::text = v_sem_filter)
      ), '[]'::jsonb),
      'exam_schedules', COALESCE((
        SELECT jsonb_agg((to_jsonb(s) || jsonb_build_object(
          'exam_date', s.exam_date::text,
          'start_time', to_char(s.start_time, 'HH24:MI'),
          'end_time', to_char(s.end_time, 'HH24:MI')
        )) ORDER BY s.created_at DESC)
        FROM public.exam_schedules s
        WHERE (v_unit_filter IS NULL OR s.unit = v_unit_filter OR s.unit = 'Semua Unit')
          AND (v_year_filter IS NULL OR s.academic_year_id::text = v_year_filter)
          AND (v_sem_filter IS NULL OR s.semester_id::text = v_sem_filter)
      ), '[]'::jsonb),
      'active_tokens_count', (
        SELECT COUNT(*) FROM public.exam_tokens t
        JOIN public.exam_schedules s ON s.id = t.schedule_id
        WHERE t.is_active = TRUE AND t.expires_at > NOW()
          AND (v_unit_filter IS NULL OR s.unit = v_unit_filter OR s.unit = 'Semua Unit')
          AND (v_year_filter IS NULL OR s.academic_year_id::text = v_year_filter)
          AND (v_sem_filter IS NULL OR s.semester_id::text = v_sem_filter)
      ),
      'exam_sessions', COALESCE((
        SELECT jsonb_agg(to_jsonb(ses) ORDER BY ses.created_at DESC)
        FROM public.exam_sessions ses
        JOIN public.exam_schedules s ON s.id = ses.schedule_id
        JOIN public.participants p ON p.id = ses.participant_id
        WHERE (v_unit_filter IS NULL OR p.unit = v_unit_filter)
          AND (v_year_filter IS NULL OR s.academic_year_id::text = v_year_filter)
          AND (v_sem_filter IS NULL OR s.semester_id::text = v_sem_filter)
      ), '[]'::jsonb),
      'exam_results', COALESCE((
        SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC)
        FROM public.exam_results r
        JOIN public.exam_schedules s ON s.id = r.schedule_id
        JOIN public.participants p ON p.id = r.participant_id
        WHERE (v_unit_filter IS NULL OR p.unit = v_unit_filter)
          AND (v_year_filter IS NULL OR s.academic_year_id::text = v_year_filter)
          AND (v_sem_filter IS NULL OR s.semester_id::text = v_sem_filter)
      ), '[]'::jsonb),
      'academic_years', COALESCE((SELECT jsonb_agg(to_jsonb(ay) ORDER BY ay.created_at DESC) FROM public.academic_years ay), '[]'::jsonb),
      'semesters', COALESCE((SELECT jsonb_agg(to_jsonb(sem) ORDER BY sem.created_at ASC) FROM public.semesters sem), '[]'::jsonb),
      'school_profile', to_jsonb(v_sp)
    );

  ELSIF p_action = 'get_school_profile' THEN
    SELECT * INTO v_sp FROM public.school_profiles ORDER BY created_at ASC LIMIT 1;
    RETURN jsonb_build_object(
      'school_profile', to_jsonb(v_sp),
      'academic_years', COALESCE((SELECT jsonb_agg(to_jsonb(ay) ORDER BY ay.created_at DESC) FROM public.academic_years ay), '[]'::jsonb),
      'semesters', COALESCE((SELECT jsonb_agg(to_jsonb(sem) ORDER BY sem.created_at ASC) FROM public.semesters sem), '[]'::jsonb)
    );

  ELSIF p_action = 'update_school_profile' THEN
    IF v_actor_role <> 'administrator' THEN RAISE EXCEPTION '403:Hanya Administrator yang dapat mengubah profil instansi.'; END IF;
    SELECT * INTO v_sp FROM public.school_profiles ORDER BY created_at ASC LIMIT 1;

    IF v_sp.id IS NULL THEN
      INSERT INTO public.school_profiles (school_name, app_name)
      VALUES ('Al-Jannah', 'Sistem Ujian Online Al-Jannah')
      RETURNING * INTO v_sp;
    END IF;

    UPDATE public.school_profiles
    SET
      school_name = COALESCE(p_payload->>'school_name', school_name),
      app_name = COALESCE(p_payload->>'app_name', app_name),
      address = COALESCE(p_payload->>'address', address),
      logo_url = COALESCE(p_payload->>'logo_url', logo_url),
      email = COALESCE(p_payload->>'email', email),
      phone = COALESCE(p_payload->>'phone', phone),
      website = COALESCE(p_payload->>'website', website),
      system_info = COALESCE(p_payload->>'system_info', system_info),
      active_academic_year_id = COALESCE(NULLIF(p_payload->>'active_academic_year_id', '')::uuid, active_academic_year_id),
      active_semester_id = COALESCE(NULLIF(p_payload->>'active_semester_id', '')::uuid, active_semester_id),
      updated_at = v_now
    WHERE id = v_sp.id
    RETURNING * INTO v_sp;

    UPDATE public.academic_years SET is_active = (id = v_sp.active_academic_year_id), updated_at = v_now WHERE id IS NOT NULL;
    UPDATE public.semesters SET is_active = (id = v_sp.active_semester_id), updated_at = v_now WHERE id IS NOT NULL;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'UPDATE_SCHOOL_PROFILE', 'school_profile', v_sp.id::text, 'Memperbarui profil instansi ' || v_sp.school_name);

    RETURN jsonb_build_object(
      'school_profile', to_jsonb(v_sp),
      'academic_years', COALESCE((SELECT jsonb_agg(to_jsonb(ay) ORDER BY ay.created_at DESC) FROM public.academic_years ay), '[]'::jsonb),
      'semesters', COALESCE((SELECT jsonb_agg(to_jsonb(sem) ORDER BY sem.created_at ASC) FROM public.semesters sem), '[]'::jsonb)
    );

  ELSIF p_action = 'create_academic_year' THEN
    IF v_actor_role <> 'administrator' THEN RAISE EXCEPTION '403:Hanya Administrator yang dapat menambah tahun ajaran.'; END IF;
    IF NULLIF(TRIM(p_payload->>'name'), '') IS NULL THEN RAISE EXCEPTION '400:Nama tahun ajaran wajib diisi.'; END IF;

    INSERT INTO public.academic_years (name, is_active) VALUES (TRIM(p_payload->>'name'), FALSE) RETURNING id INTO v_ay_id;
    INSERT INTO public.semesters (academic_year_id, name, is_active)
    VALUES (v_ay_id, 'Ganjil', FALSE), (v_ay_id, 'Genap', FALSE);

    RETURN jsonb_build_object(
      'academic_years', COALESCE((SELECT jsonb_agg(to_jsonb(ay) ORDER BY ay.created_at DESC) FROM public.academic_years ay), '[]'::jsonb),
      'semesters', COALESCE((SELECT jsonb_agg(to_jsonb(sem) ORDER BY sem.created_at ASC) FROM public.semesters sem), '[]'::jsonb)
    );

  ELSIF p_action = 'list_participants' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    RETURN jsonb_build_object(
      'participants', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', p.id, 'full_name', p.full_name, 'participant_code', p.participant_code,
          'unit', p.unit, 'class_name', p.class_name, 'category', p.category,
          'username', p.username, 'is_active', p.is_active,
          'has_password', EXISTS(SELECT 1 FROM public.app_credentials c WHERE c.account_id = p.id),
          'created_at', p.created_at, 'updated_at', p.updated_at
        ) ORDER BY p.created_at DESC)
        FROM public.participants p
      ), '[]'::jsonb)
    );

  ELSIF p_action = 'create_participant' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_cat := CASE WHEN p_payload->>'category' = 'Guru' THEN 'Guru' ELSE 'Siswa' END;
    v_class := TRIM(COALESCE(p_payload->>'class_name', ''));

    IF NULLIF(TRIM(p_payload->>'full_name'), '') IS NULL
       OR NULLIF(TRIM(p_payload->>'participant_code'), '') IS NULL
       OR NULLIF(TRIM(p_payload->>'unit'), '') IS NULL
       OR NULLIF(TRIM(p_payload->>'username'), '') IS NULL
       OR (v_cat = 'Siswa' AND v_class = '') THEN
      RAISE EXCEPTION '400:%', CASE WHEN v_cat = 'Siswa'
        THEN 'Semua kolom wajib peserta (termasuk kelas untuk siswa) harus diisi.'
        ELSE 'Nama, kode peserta, unit, dan username wajib diisi.' END;
    END IF;

    IF EXISTS (SELECT 1 FROM public.participants WHERE LOWER(participant_code) = LOWER(TRIM(p_payload->>'participant_code'))) THEN
      RAISE EXCEPTION '409:Kode peserta sudah terdaftar.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.participants WHERE LOWER(username) = LOWER(TRIM(p_payload->>'username'))) THEN
      RAISE EXCEPTION '409:Username peserta sudah digunakan.';
    END IF;

    INSERT INTO public.participants (full_name, participant_code, unit, class_name, category, username, is_active)
    VALUES (
      TRIM(p_payload->>'full_name'),
      TRIM(p_payload->>'participant_code'),
      TRIM(p_payload->>'unit'),
      v_class,
      v_cat,
      LOWER(TRIM(p_payload->>'username')),
      COALESCE((p_payload->>'is_active')::boolean, TRUE)
    ) RETURNING id INTO v_id;

    v_pw := p_payload->>'password';
    IF v_pw IS NOT NULL AND length(v_pw) >= 6 THEN
      INSERT INTO public.app_credentials (account_id, account_type, password_hash)
      VALUES (v_id, 'participant', crypt(v_pw, gen_salt('bf', 10)));
    END IF;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'CREATE_PARTICIPANT', 'participant', v_id::text,
      'Menambahkan peserta ' || TRIM(p_payload->>'full_name') || ' (' || TRIM(p_payload->>'participant_code') || ')');

    SELECT jsonb_build_object(
      'id', p.id, 'full_name', p.full_name, 'participant_code', p.participant_code,
      'unit', p.unit, 'class_name', p.class_name, 'category', p.category,
      'username', p.username, 'is_active', p.is_active,
      'has_password', EXISTS(SELECT 1 FROM public.app_credentials c WHERE c.account_id = p.id),
      'created_at', p.created_at, 'updated_at', p.updated_at
    ) INTO v_row FROM public.participants p WHERE p.id = v_id;

    RETURN jsonb_build_object('participant', v_row);

  ELSIF p_action = 'import_participants' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    IF jsonb_typeof(p_payload->'rows') <> 'array' OR jsonb_array_length(p_payload->'rows') = 0 THEN
      RAISE EXCEPTION '400:Tidak ada data valid untuk diimpor.';
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_payload->'rows') LOOP
      IF EXISTS (
        SELECT 1 FROM public.participants
        WHERE LOWER(participant_code) = LOWER(TRIM(v_item->>'participant_code'))
           OR LOWER(username) = LOWER(TRIM(v_item->>'username'))
      ) THEN
        CONTINUE;
      END IF;

      INSERT INTO public.participants (full_name, participant_code, unit, class_name, category, username, is_active)
      VALUES (
        TRIM(v_item->>'full_name'),
        TRIM(v_item->>'participant_code'),
        TRIM(v_item->>'unit'),
        TRIM(COALESCE(v_item->>'class_name', '')),
        CASE WHEN v_item->>'category' = 'Guru' THEN 'Guru' ELSE 'Siswa' END,
        LOWER(TRIM(v_item->>'username')),
        COALESCE((v_item->>'is_active')::boolean, TRUE)
      ) RETURNING id INTO v_id;

      v_pw := v_item->>'password';
      IF v_pw IS NOT NULL AND length(v_pw) >= 6 THEN
        INSERT INTO public.app_credentials (account_id, account_type, password_hash)
        VALUES (v_id, 'participant', crypt(v_pw, gen_salt('bf', 10)));
      END IF;
      v_inserted := v_inserted + 1;
    END LOOP;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'IMPORT_PARTICIPANTS', 'participant', 'batch',
      'Mengimpor ' || v_inserted || ' peserta dari Excel');

    RETURN jsonb_build_object('inserted', v_inserted);

  ELSIF p_action = 'update_participant' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    SELECT * INTO v_part FROM public.participants WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Peserta tidak ditemukan.'; END IF;

    IF NULLIF(TRIM(p_payload->>'participant_code'), '') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.participants WHERE id <> v_id AND LOWER(participant_code) = LOWER(TRIM(p_payload->>'participant_code'))
    ) THEN RAISE EXCEPTION '409:Kode peserta sudah digunakan peserta lain.'; END IF;

    IF NULLIF(TRIM(p_payload->>'username'), '') IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.participants WHERE id <> v_id AND LOWER(username) = LOWER(TRIM(p_payload->>'username'))
    ) THEN RAISE EXCEPTION '409:Username sudah digunakan peserta lain.'; END IF;

    v_cat := COALESCE(CASE WHEN p_payload->>'category' = 'Guru' THEN 'Guru' WHEN p_payload->>'category' = 'Siswa' THEN 'Siswa' END, v_part.category);
    v_class := CASE WHEN p_payload ? 'class_name' THEN TRIM(COALESCE(p_payload->>'class_name', '')) ELSE v_part.class_name END;
    IF v_cat = 'Siswa' AND v_class = '' THEN
      RAISE EXCEPTION '400:Kelas wajib diisi untuk peserta dengan status Siswa.';
    END IF;

    UPDATE public.participants
    SET
      full_name = COALESCE(NULLIF(TRIM(p_payload->>'full_name'), ''), full_name),
      participant_code = COALESCE(NULLIF(TRIM(p_payload->>'participant_code'), ''), participant_code),
      unit = COALESCE(NULLIF(TRIM(p_payload->>'unit'), ''), unit),
      category = v_cat,
      class_name = v_class,
      username = COALESCE(LOWER(NULLIF(TRIM(p_payload->>'username'), '')), username),
      is_active = COALESCE((p_payload->>'is_active')::boolean, is_active),
      updated_at = v_now
    WHERE id = v_id;

    v_pw := p_payload->>'password';
    IF v_pw IS NOT NULL AND length(v_pw) >= 6 THEN
      INSERT INTO public.app_credentials (account_id, account_type, password_hash, updated_at)
      VALUES (v_id, 'participant', crypt(v_pw, gen_salt('bf', 10)), v_now)
      ON CONFLICT (account_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = v_now;
    END IF;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'UPDATE_PARTICIPANT', 'participant', v_id::text, 'Memperbarui peserta');

    SELECT jsonb_build_object(
      'id', p.id, 'full_name', p.full_name, 'participant_code', p.participant_code,
      'unit', p.unit, 'class_name', p.class_name, 'category', p.category,
      'username', p.username, 'is_active', p.is_active,
      'has_password', EXISTS(SELECT 1 FROM public.app_credentials c WHERE c.account_id = p.id),
      'created_at', p.created_at, 'updated_at', p.updated_at
    ) INTO v_row FROM public.participants p WHERE p.id = v_id;

    RETURN jsonb_build_object('participant', v_row);

  ELSIF p_action = 'reset_participant_password' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    v_pw := p_payload->>'new_password';
    IF v_pw IS NULL OR length(v_pw) < 6 THEN RAISE EXCEPTION '400:Password baru minimal 6 karakter.'; END IF;
    SELECT * INTO v_part FROM public.participants WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Peserta tidak ditemukan.'; END IF;

    INSERT INTO public.app_credentials (account_id, account_type, password_hash, updated_at)
    VALUES (v_id, 'participant', crypt(v_pw, gen_salt('bf', 10)), v_now)
    ON CONFLICT (account_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = v_now;

    UPDATE public.participants SET updated_at = v_now WHERE id = v_id;
    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'RESET_PARTICIPANT_PASSWORD', 'participant', v_id::text, 'Mereset password peserta ' || v_part.full_name);

    SELECT jsonb_build_object(
      'id', p.id, 'full_name', p.full_name, 'participant_code', p.participant_code,
      'unit', p.unit, 'class_name', p.class_name, 'category', p.category,
      'username', p.username, 'is_active', p.is_active,
      'has_password', TRUE, 'created_at', p.created_at, 'updated_at', p.updated_at
    ) INTO v_row FROM public.participants p WHERE p.id = v_id;
    RETURN jsonb_build_object('participant', v_row);

  ELSIF p_action = 'delete_participant' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    SELECT * INTO v_part FROM public.participants WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Peserta tidak ditemukan.'; END IF;
    DELETE FROM public.participants WHERE id = v_id;
    DELETE FROM public.app_credentials WHERE account_id = v_id;
    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'DELETE_PARTICIPANT', 'participant', v_id::text, 'Menghapus peserta ' || v_part.full_name);
    RETURN jsonb_build_object('ok', TRUE);

  ELSIF p_action = 'list_users' THEN
    IF v_actor_role <> 'administrator' THEN RAISE EXCEPTION '403:Hanya Administrator yang dapat mengakses manajemen user.'; END IF;
    RETURN jsonb_build_object(
      'users', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', u.id, 'full_name', u.full_name, 'email', u.email,
          'username', u.username, 'role', u.role, 'unit', u.unit,
          'is_active', u.is_active, 'permissions', u.permissions,
          'last_login_at', u.last_login_at, 'created_at', u.created_at, 'updated_at', u.updated_at
        ) ORDER BY u.created_at DESC)
        FROM public.user_profiles u
      ), '[]'::jsonb)
    );

  ELSIF p_action = 'create_user' THEN
    IF v_actor_role <> 'administrator' THEN RAISE EXCEPTION '403:Hanya Administrator yang dapat membuat pengguna.'; END IF;
    IF NULLIF(TRIM(p_payload->>'full_name'), '') IS NULL OR NULLIF(TRIM(p_payload->>'email'), '') IS NULL OR NULLIF(TRIM(p_payload->>'username'), '') IS NULL THEN
      RAISE EXCEPTION '400:Semua kolom pengguna wajib diisi.';
    END IF;
    IF p_payload->>'role' NOT IN ('administrator', 'operator') THEN
      RAISE EXCEPTION '400:Role pengguna hanya boleh Administrator atau Operator Soal.';
    END IF;
    v_pw := p_payload->>'password';
    IF v_pw IS NULL OR length(v_pw) < 8 THEN RAISE EXCEPTION '400:Kata sandi pengguna minimal 8 karakter.'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE LOWER(email) = LOWER(TRIM(p_payload->>'email')) OR LOWER(username) = LOWER(TRIM(p_payload->>'username'))
    ) THEN RAISE EXCEPTION '409:Email atau username sudah terdaftar.'; END IF;

    INSERT INTO public.user_profiles (full_name, email, username, role, unit, is_active, permissions)
    VALUES (
      TRIM(p_payload->>'full_name'),
      LOWER(TRIM(p_payload->>'email')),
      LOWER(TRIM(p_payload->>'username')),
      p_payload->>'role',
      'Semua Unit',
      COALESCE((p_payload->>'is_active')::boolean, TRUE),
      CASE WHEN p_payload->>'role' = 'administrator'
        THEN '["all"]'::jsonb
        ELSE '["participants:read","banks:manage","schedules:manage","monitoring:read","results:read"]'::jsonb END
    ) RETURNING id INTO v_id;

    INSERT INTO public.app_credentials (account_id, account_type, password_hash)
    VALUES (v_id, 'staff', crypt(v_pw, gen_salt('bf', 10)));

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'CREATE_USER', 'user', v_id::text, 'Menambahkan pengguna ' || TRIM(p_payload->>'full_name'));

    SELECT to_jsonb(u) INTO v_row FROM public.user_profiles u WHERE u.id = v_id;
    RETURN jsonb_build_object('user', v_row);

  ELSIF p_action = 'update_user' THEN
    IF v_actor_role <> 'administrator' THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    SELECT * INTO v_staff FROM public.user_profiles WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Pengguna tidak ditemukan.'; END IF;
    IF p_payload ? 'role' AND p_payload->>'role' NOT IN ('administrator', 'operator') THEN
      RAISE EXCEPTION '400:Role pengguna hanya boleh Administrator atau Operator Soal.';
    END IF;

    UPDATE public.user_profiles
    SET
      full_name = COALESCE(NULLIF(TRIM(p_payload->>'full_name'), ''), full_name),
      email = COALESCE(LOWER(NULLIF(TRIM(p_payload->>'email'), '')), email),
      username = COALESCE(LOWER(NULLIF(TRIM(p_payload->>'username'), '')), username),
      role = COALESCE(NULLIF(p_payload->>'role', ''), role),
      unit = 'Semua Unit',
      is_active = COALESCE((p_payload->>'is_active')::boolean, is_active),
      permissions = CASE
        WHEN p_payload ? 'permissions' AND jsonb_typeof(p_payload->'permissions') = 'array' THEN p_payload->'permissions'
        WHEN p_payload->>'role' = 'administrator' THEN '["all"]'::jsonb
        WHEN p_payload->>'role' = 'operator' THEN '["participants:read","banks:manage","schedules:manage","monitoring:read","results:read"]'::jsonb
        ELSE permissions END,
      updated_at = v_now
    WHERE id = v_id
    RETURNING * INTO v_staff;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'UPDATE_USER', 'user', v_id::text, 'Memperbarui data pengguna ' || v_staff.full_name);

    RETURN jsonb_build_object('user', to_jsonb(v_staff));

  ELSIF p_action = 'reset_user_password' THEN
    IF v_actor_role <> 'administrator' THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    v_pw := p_payload->>'new_password';
    IF v_pw IS NULL OR length(v_pw) < 8 THEN RAISE EXCEPTION '400:Kata sandi baru minimal 8 karakter.'; END IF;
    SELECT * INTO v_staff FROM public.user_profiles WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Pengguna tidak ditemukan.'; END IF;

    INSERT INTO public.app_credentials (account_id, account_type, password_hash, updated_at)
    VALUES (v_id, 'staff', crypt(v_pw, gen_salt('bf', 10)), v_now)
    ON CONFLICT (account_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = v_now;

    UPDATE public.user_profiles SET updated_at = v_now WHERE id = v_id;
    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'RESET_USER_PASSWORD', 'user', v_id::text, 'Mereset kata sandi pengguna ' || v_staff.full_name);
    RETURN jsonb_build_object('user', to_jsonb(v_staff));

  ELSIF p_action = 'delete_user' THEN
    IF v_actor_role <> 'administrator' THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    IF v_id = v_actor_id THEN RAISE EXCEPTION '400:Anda tidak dapat menghapus akun yang sedang aktif.'; END IF;
    SELECT * INTO v_staff FROM public.user_profiles WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Pengguna tidak ditemukan.'; END IF;
    DELETE FROM public.user_profiles WHERE id = v_id;
    DELETE FROM public.app_credentials WHERE account_id = v_id;
    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'DELETE_USER', 'user', v_id::text, 'Menghapus pengguna ' || v_staff.full_name);
    RETURN jsonb_build_object('ok', TRUE);

  ELSIF p_action = 'list_question_banks' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    RETURN jsonb_build_object(
      'question_banks', COALESCE((
        SELECT jsonb_agg((to_jsonb(b) || jsonb_build_object(
          'question_count', (SELECT COUNT(*) FROM public.questions q WHERE q.bank_id = b.id)
        )) ORDER BY b.created_at DESC)
        FROM public.question_banks b
      ), '[]'::jsonb),
      'academic_years', COALESCE((SELECT jsonb_agg(to_jsonb(ay) ORDER BY ay.created_at DESC) FROM public.academic_years ay), '[]'::jsonb),
      'semesters', COALESCE((SELECT jsonb_agg(to_jsonb(sem) ORDER BY sem.created_at ASC) FROM public.semesters sem), '[]'::jsonb)
    );

  ELSIF p_action = 'create_question_bank' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    IF NULLIF(TRIM(p_payload->>'name'), '') IS NULL OR NULLIF(TRIM(p_payload->>'code'), '') IS NULL
       OR NULLIF(TRIM(p_payload->>'unit'), '') IS NULL OR NULLIF(TRIM(p_payload->>'subject'), '') IS NULL THEN
      RAISE EXCEPTION '400:Nama, kode, unit, dan mata pelajaran bank soal wajib diisi.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.question_banks WHERE LOWER(code) = LOWER(TRIM(p_payload->>'code'))) THEN
      RAISE EXCEPTION '409:Kode bank soal sudah digunakan.';
    END IF;
    SELECT * INTO v_sp FROM public.school_profiles ORDER BY created_at ASC LIMIT 1;

    INSERT INTO public.question_banks (
      code, name, exam_title, description, unit, subject, class_name,
      academic_year_id, semester_id, kkm, status, created_by
    ) VALUES (
      UPPER(TRIM(p_payload->>'code')),
      TRIM(p_payload->>'name'),
      COALESCE(NULLIF(TRIM(p_payload->>'exam_title'), ''), TRIM(p_payload->>'name')),
      COALESCE(TRIM(p_payload->>'description'), ''),
      TRIM(p_payload->>'unit'),
      TRIM(p_payload->>'subject'),
      COALESCE(NULLIF(TRIM(p_payload->>'class_name'), ''), 'Umum'),
      COALESCE(NULLIF(p_payload->>'academic_year_id', '')::uuid, v_sp.active_academic_year_id),
      COALESCE(NULLIF(p_payload->>'semester_id', '')::uuid, v_sp.active_semester_id),
      COALESCE((p_payload->>'kkm')::numeric, 75),
      COALESCE(NULLIF(p_payload->>'status', ''), 'aktif'),
      v_actor_id
    ) RETURNING id INTO v_id;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'CREATE_QUESTION_BANK', 'question_bank', v_id::text, 'Membuat bank soal ' || TRIM(p_payload->>'name'));

    SELECT to_jsonb(b) || jsonb_build_object('question_count', 0) INTO v_row FROM public.question_banks b WHERE b.id = v_id;
    RETURN jsonb_build_object('question_bank', v_row);

  ELSIF p_action = 'update_question_bank' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    UPDATE public.question_banks
    SET
      name = COALESCE(NULLIF(TRIM(p_payload->>'name'), ''), name),
      code = COALESCE(UPPER(NULLIF(TRIM(p_payload->>'code'), '')), code),
      exam_title = COALESCE(p_payload->>'exam_title', exam_title),
      description = COALESCE(p_payload->>'description', description),
      unit = COALESCE(NULLIF(p_payload->>'unit', ''), unit),
      subject = COALESCE(NULLIF(TRIM(p_payload->>'subject'), ''), subject),
      class_name = COALESCE(NULLIF(TRIM(p_payload->>'class_name'), ''), class_name),
      academic_year_id = COALESCE(NULLIF(p_payload->>'academic_year_id', '')::uuid, academic_year_id),
      semester_id = COALESCE(NULLIF(p_payload->>'semester_id', '')::uuid, semester_id),
      kkm = COALESCE((p_payload->>'kkm')::numeric, kkm),
      status = COALESCE(NULLIF(p_payload->>'status', ''), status),
      updated_at = v_now
    WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Bank soal tidak ditemukan.'; END IF;

    SELECT to_jsonb(b) || jsonb_build_object('question_count', (SELECT COUNT(*) FROM public.questions q WHERE q.bank_id = b.id))
    INTO v_row FROM public.question_banks b WHERE b.id = v_id;
    RETURN jsonb_build_object('question_bank', v_row);

  ELSIF p_action = 'duplicate_question_bank' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    SELECT * INTO v_src_bank FROM public.question_banks WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Bank soal tidak ditemukan.'; END IF;

    INSERT INTO public.question_banks (
      code, name, exam_title, description, unit, subject, class_name,
      academic_year_id, semester_id, kkm, status, created_by
    ) VALUES (
      v_src_bank.code || '-COPY-' || (10 + floor(random() * 89)::int),
      v_src_bank.name || ' (Salinan)',
      v_src_bank.exam_title, v_src_bank.description, v_src_bank.unit, v_src_bank.subject,
      v_src_bank.class_name, v_src_bank.academic_year_id, v_src_bank.semester_id,
      v_src_bank.kkm, v_src_bank.status, v_actor_id
    ) RETURNING id INTO v_ay_id;

    FOR v_src_q IN SELECT * FROM public.questions WHERE bank_id = v_src_bank.id ORDER BY order_index ASC LOOP
      INSERT INTO public.questions (
        bank_id, question_type, prompt, media_url, correct_answer, weight, explanation, difficulty, order_index
      ) VALUES (
        v_ay_id, v_src_q.question_type, v_src_q.prompt, v_src_q.media_url, v_src_q.correct_answer,
        v_src_q.weight, v_src_q.explanation, v_src_q.difficulty, v_src_q.order_index
      ) RETURNING id INTO v_q_id;

      INSERT INTO public.question_options (question_id, label, option_text, match_target, is_correct, order_index)
      SELECT v_q_id, label, option_text, match_target, is_correct, order_index
      FROM public.question_options WHERE question_id = v_src_q.id ORDER BY order_index ASC;
    END LOOP;

    SELECT to_jsonb(b) || jsonb_build_object('question_count', (SELECT COUNT(*) FROM public.questions q WHERE q.bank_id = b.id))
    INTO v_row FROM public.question_banks b WHERE b.id = v_ay_id;
    RETURN jsonb_build_object('question_bank', v_row);

  ELSIF p_action = 'delete_question_bank' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    SELECT * INTO v_src_bank FROM public.question_banks WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Bank soal tidak ditemukan.'; END IF;
    DELETE FROM public.question_banks WHERE id = v_id;
    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'DELETE_QUESTION_BANK', 'question_bank', v_id::text, 'Menghapus bank soal ' || v_src_bank.name);
    RETURN jsonb_build_object('ok', TRUE);

  ELSIF p_action = 'get_bank_questions' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    SELECT * INTO v_src_bank FROM public.question_banks WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Bank soal tidak ditemukan.'; END IF;
    RETURN jsonb_build_object(
      'bank', to_jsonb(v_src_bank),
      'questions', COALESCE((
        SELECT jsonb_agg((to_jsonb(q) || jsonb_build_object(
          'options', COALESCE((
            SELECT jsonb_agg(to_jsonb(o) ORDER BY o.order_index ASC)
            FROM public.question_options o WHERE o.question_id = q.id
          ), '[]'::jsonb)
        )) ORDER BY q.order_index ASC)
        FROM public.questions q WHERE q.bank_id = v_id
      ), '[]'::jsonb)
    );

  ELSIF p_action = 'create_question' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    IF NOT EXISTS (SELECT 1 FROM public.question_banks WHERE id = v_id) THEN RAISE EXCEPTION '404:Bank soal tidak ditemukan.'; END IF;
    IF NULLIF(TRIM(p_payload->>'prompt'), '') IS NULL OR NULLIF(p_payload->>'question_type', '') IS NULL THEN
      RAISE EXCEPTION '400:Pertanyaan dan jenis soal wajib diisi.';
    END IF;
    SELECT COALESCE(COUNT(*), 0) INTO v_idx FROM public.questions WHERE bank_id = v_id;

    INSERT INTO public.questions (
      bank_id, question_type, prompt, media_url, correct_answer, weight, explanation, difficulty, order_index
    ) VALUES (
      v_id,
      p_payload->>'question_type',
      TRIM(p_payload->>'prompt'),
      p_payload->>'media_url',
      p_payload->'correct_answer',
      COALESCE((p_payload->>'weight')::numeric, 10),
      COALESCE(TRIM(p_payload->>'explanation'), ''),
      COALESCE(NULLIF(p_payload->>'difficulty', ''), 'sedang'),
      v_idx
    ) RETURNING id INTO v_q_id;

    IF jsonb_typeof(p_payload->'options') = 'array' THEN
      v_opt_idx := 0;
      FOR v_opt IN SELECT value FROM jsonb_array_elements(p_payload->'options') LOOP
        INSERT INTO public.question_options (question_id, label, option_text, match_target, is_correct, order_index)
        VALUES (
          v_q_id,
          COALESCE(v_opt->>'label', ''),
          COALESCE(v_opt->>'option_text', ''),
          v_opt->>'match_target',
          COALESCE((v_opt->>'is_correct')::boolean, FALSE),
          v_opt_idx
        );
        v_opt_idx := v_opt_idx + 1;
      END LOOP;
    END IF;

    SELECT to_jsonb(q) || jsonb_build_object(
      'options', COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.order_index ASC) FROM public.question_options o WHERE o.question_id = q.id), '[]'::jsonb)
    ) INTO v_row FROM public.questions q WHERE q.id = v_q_id;
    RETURN jsonb_build_object('question', v_row);

  ELSIF p_action = 'import_questions' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    IF NOT EXISTS (SELECT 1 FROM public.question_banks WHERE id = v_id) THEN RAISE EXCEPTION '404:Bank soal tidak ditemukan.'; END IF;
    IF jsonb_typeof(p_payload->'questions') <> 'array' OR jsonb_array_length(p_payload->'questions') = 0 THEN
      RAISE EXCEPTION '400:Daftar soal impor kosong.';
    END IF;
    SELECT COALESCE(COUNT(*), 0) INTO v_idx FROM public.questions WHERE bank_id = v_id;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_payload->'questions') LOOP
      IF NULLIF(TRIM(v_item->>'prompt'), '') IS NULL THEN CONTINUE; END IF;
      INSERT INTO public.questions (
        bank_id, question_type, prompt, media_url, correct_answer, weight, explanation, difficulty, order_index
      ) VALUES (
        v_id,
        COALESCE(NULLIF(v_item->>'question_type', ''), 'pilihan_ganda'),
        TRIM(v_item->>'prompt'),
        v_item->>'media_url',
        v_item->'correct_answer',
        COALESCE((v_item->>'weight')::numeric, 10),
        COALESCE(v_item->>'explanation', ''),
        COALESCE(NULLIF(v_item->>'difficulty', ''), 'sedang'),
        v_idx
      ) RETURNING id INTO v_q_id;
      v_idx := v_idx + 1;

      IF jsonb_typeof(v_item->'options') = 'array' THEN
        v_opt_idx := 0;
        FOR v_opt IN SELECT value FROM jsonb_array_elements(v_item->'options') LOOP
          INSERT INTO public.question_options (question_id, label, option_text, match_target, is_correct, order_index)
          VALUES (
            v_q_id, COALESCE(v_opt->>'label', ''), COALESCE(v_opt->>'option_text', ''),
            v_opt->>'match_target', COALESCE((v_opt->>'is_correct')::boolean, FALSE), v_opt_idx
          );
          v_opt_idx := v_opt_idx + 1;
        END LOOP;
      END IF;
      v_added := v_added + 1;
    END LOOP;
    RETURN jsonb_build_object('added', v_added);

  ELSIF p_action = 'update_question' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_q_id := (p_payload->>'id')::uuid;
    UPDATE public.questions
    SET
      question_type = COALESCE(NULLIF(p_payload->>'question_type', ''), question_type),
      prompt = CASE WHEN p_payload ? 'prompt' THEN TRIM(COALESCE(p_payload->>'prompt', '')) ELSE prompt END,
      media_url = CASE WHEN p_payload ? 'media_url' THEN p_payload->>'media_url' ELSE media_url END,
      correct_answer = CASE WHEN p_payload ? 'correct_answer' THEN p_payload->'correct_answer' ELSE correct_answer END,
      weight = COALESCE((p_payload->>'weight')::numeric, weight),
      explanation = CASE WHEN p_payload ? 'explanation' THEN COALESCE(p_payload->>'explanation', '') ELSE explanation END,
      difficulty = COALESCE(NULLIF(p_payload->>'difficulty', ''), difficulty),
      updated_at = v_now
    WHERE id = v_q_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Soal tidak ditemukan.'; END IF;

    IF p_payload ? 'options' AND jsonb_typeof(p_payload->'options') = 'array' THEN
      DELETE FROM public.question_options WHERE question_id = v_q_id;
      v_opt_idx := 0;
      FOR v_opt IN SELECT value FROM jsonb_array_elements(p_payload->'options') LOOP
        INSERT INTO public.question_options (question_id, label, option_text, match_target, is_correct, order_index)
        VALUES (
          v_q_id, COALESCE(v_opt->>'label', ''), COALESCE(v_opt->>'option_text', ''),
          v_opt->>'match_target', COALESCE((v_opt->>'is_correct')::boolean, FALSE), v_opt_idx
        );
        v_opt_idx := v_opt_idx + 1;
      END LOOP;
    END IF;

    SELECT to_jsonb(q) || jsonb_build_object(
      'options', COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.order_index ASC) FROM public.question_options o WHERE o.question_id = q.id), '[]'::jsonb)
    ) INTO v_row FROM public.questions q WHERE q.id = v_q_id;
    RETURN jsonb_build_object('question', v_row);

  ELSIF p_action = 'delete_question' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_q_id := (p_payload->>'id')::uuid;
    DELETE FROM public.questions WHERE id = v_q_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Soal tidak ditemukan.'; END IF;
    RETURN jsonb_build_object('ok', TRUE);

  ELSIF p_action = 'list_schedules' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    RETURN jsonb_build_object(
      'schedules', COALESCE((
        SELECT jsonb_agg((to_jsonb(s) || jsonb_build_object(
          'exam_date', s.exam_date::text,
          'start_time', to_char(s.start_time, 'HH24:MI'),
          'end_time', to_char(s.end_time, 'HH24:MI')
        )) ORDER BY s.created_at DESC)
        FROM public.exam_schedules s
      ), '[]'::jsonb),
      'question_banks', COALESCE((
        SELECT jsonb_agg(
          (to_jsonb(b) || jsonb_build_object(
            'question_count', (SELECT COUNT(*) FROM public.questions q WHERE q.bank_id = b.id)
          )) ORDER BY b.created_at DESC
        )
        FROM public.question_banks b
      ), '[]'::jsonb),
      'academic_years', COALESCE((SELECT jsonb_agg(to_jsonb(ay) ORDER BY ay.created_at DESC) FROM public.academic_years ay), '[]'::jsonb),
      'semesters', COALESCE((SELECT jsonb_agg(to_jsonb(sem) ORDER BY sem.created_at ASC) FROM public.semesters sem), '[]'::jsonb)
    );

  ELSIF p_action = 'create_schedule' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    IF NULLIF(TRIM(p_payload->>'name'), '') IS NULL OR NULLIF(p_payload->>'bank_id', '') IS NULL
       OR NULLIF(p_payload->>'unit', '') IS NULL OR NULLIF(p_payload->>'exam_date', '') IS NULL THEN
      RAISE EXCEPTION '400:Nama ujian, bank soal, unit, dan tanggal ujian wajib diisi.';
    END IF;
    SELECT * INTO v_sp FROM public.school_profiles ORDER BY created_at ASC LIMIT 1;

    INSERT INTO public.exam_schedules (
      name, bank_id, exam_type, unit, target_classes, academic_year_id, semester_id,
      exam_date, start_time, end_time, duration_minutes, status,
      require_token, shuffle_questions, shuffle_options, show_results, show_explanation,
      max_attempts, auto_save, kkm_override, allow_navigation_jump, anti_cheat, created_by
    ) VALUES (
      TRIM(p_payload->>'name'),
      (p_payload->>'bank_id')::uuid,
      COALESCE(NULLIF(p_payload->>'exam_type', ''), 'Penilaian Harian'),
      p_payload->>'unit',
      COALESCE(p_payload->'target_classes', '[]'::jsonb),
      COALESCE(NULLIF(p_payload->>'academic_year_id', '')::uuid, v_sp.active_academic_year_id),
      COALESCE(NULLIF(p_payload->>'semester_id', '')::uuid, v_sp.active_semester_id),
      (p_payload->>'exam_date')::date,
      COALESCE(NULLIF(p_payload->>'start_time', '')::time, '07:30'::time),
      COALESCE(NULLIF(p_payload->>'end_time', '')::time, '23:59'::time),
      COALESCE((p_payload->>'duration_minutes')::int, 60),
      COALESCE(NULLIF(p_payload->>'status', ''), 'terjadwal'),
      COALESCE((p_payload->>'require_token')::boolean, TRUE),
      COALESCE((p_payload->>'shuffle_questions')::boolean, TRUE),
      COALESCE((p_payload->>'shuffle_options')::boolean, TRUE),
      COALESCE((p_payload->>'show_results')::boolean, TRUE),
      COALESCE((p_payload->>'show_explanation')::boolean, FALSE),
      COALESCE((p_payload->>'max_attempts')::int, 1),
      COALESCE((p_payload->>'auto_save')::boolean, TRUE),
      CASE WHEN NULLIF(p_payload->>'kkm_override', '') IS NOT NULL THEN (p_payload->>'kkm_override')::numeric ELSE NULL END,
      COALESCE((p_payload->>'allow_navigation_jump')::boolean, TRUE),
      COALESCE(p_payload->'anti_cheat', '{"detect_tab_switch":true,"detect_focus_loss":true,"block_copy_paste":true,"block_right_click":true,"require_fullscreen":false,"detect_fullscreen_exit":true,"max_violations":3}'::jsonb),
      v_actor_id
    ) RETURNING * INTO v_sch;

    IF v_sch.require_token THEN
      INSERT INTO public.exam_tokens (schedule_id, token_code, is_active, validity_minutes, auto_refresh_minutes, expires_at)
      VALUES (v_sch.id, public.app_random_token(6), TRUE, 60, 30, v_now + INTERVAL '60 minutes');
    END IF;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'CREATE_SCHEDULE', 'exam_schedule', v_sch.id::text, 'Membuat jadwal ujian ' || v_sch.name);

    RETURN jsonb_build_object('schedule', to_jsonb(v_sch) || jsonb_build_object(
      'exam_date', v_sch.exam_date::text,
      'start_time', to_char(v_sch.start_time, 'HH24:MI'),
      'end_time', to_char(v_sch.end_time, 'HH24:MI')
    ));

  ELSIF p_action = 'update_schedule' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    UPDATE public.exam_schedules
    SET
      name = COALESCE(NULLIF(TRIM(p_payload->>'name'), ''), name),
      bank_id = COALESCE(NULLIF(p_payload->>'bank_id', '')::uuid, bank_id),
      exam_type = COALESCE(NULLIF(p_payload->>'exam_type', ''), exam_type),
      unit = COALESCE(NULLIF(p_payload->>'unit', ''), unit),
      target_classes = CASE WHEN p_payload ? 'target_classes' THEN p_payload->'target_classes' ELSE target_classes END,
      academic_year_id = COALESCE(NULLIF(p_payload->>'academic_year_id', '')::uuid, academic_year_id),
      semester_id = COALESCE(NULLIF(p_payload->>'semester_id', '')::uuid, semester_id),
      exam_date = COALESCE(NULLIF(p_payload->>'exam_date', '')::date, exam_date),
      start_time = COALESCE(NULLIF(p_payload->>'start_time', '')::time, start_time),
      end_time = COALESCE(NULLIF(p_payload->>'end_time', '')::time, end_time),
      duration_minutes = COALESCE((p_payload->>'duration_minutes')::int, duration_minutes),
      status = COALESCE(NULLIF(p_payload->>'status', ''), status),
      require_token = COALESCE((p_payload->>'require_token')::boolean, require_token),
      shuffle_questions = COALESCE((p_payload->>'shuffle_questions')::boolean, shuffle_questions),
      shuffle_options = COALESCE((p_payload->>'shuffle_options')::boolean, shuffle_options),
      show_results = COALESCE((p_payload->>'show_results')::boolean, show_results),
      show_explanation = COALESCE((p_payload->>'show_explanation')::boolean, show_explanation),
      max_attempts = COALESCE((p_payload->>'max_attempts')::int, max_attempts),
      auto_save = COALESCE((p_payload->>'auto_save')::boolean, auto_save),
      kkm_override = CASE
        WHEN p_payload ? 'kkm_override' THEN
          CASE WHEN NULLIF(p_payload->>'kkm_override', '') IS NULL THEN NULL ELSE (p_payload->>'kkm_override')::numeric END
        ELSE kkm_override END,
      allow_navigation_jump = COALESCE((p_payload->>'allow_navigation_jump')::boolean, allow_navigation_jump),
      anti_cheat = CASE WHEN p_payload ? 'anti_cheat' THEN p_payload->'anti_cheat' ELSE anti_cheat END,
      updated_at = v_now
    WHERE id = v_id
    RETURNING * INTO v_sch;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Jadwal ujian tidak ditemukan.'; END IF;

    RETURN jsonb_build_object('schedule', to_jsonb(v_sch) || jsonb_build_object(
      'exam_date', v_sch.exam_date::text,
      'start_time', to_char(v_sch.start_time, 'HH24:MI'),
      'end_time', to_char(v_sch.end_time, 'HH24:MI')
    ));

  ELSIF p_action = 'delete_schedule' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    DELETE FROM public.exam_schedules WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Jadwal ujian tidak ditemukan.'; END IF;
    RETURN jsonb_build_object('ok', TRUE);

  ELSIF p_action = 'list_tokens' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    PERFORM public.app_refresh_auto_tokens();
    RETURN jsonb_build_object(
      'tokens', COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC) FROM public.exam_tokens t), '[]'::jsonb),
      'schedules', COALESCE((
        SELECT jsonb_agg((to_jsonb(s) || jsonb_build_object(
          'exam_date', s.exam_date::text,
          'start_time', to_char(s.start_time, 'HH24:MI'),
          'end_time', to_char(s.end_time, 'HH24:MI')
        )) ORDER BY s.created_at DESC)
        FROM public.exam_schedules s
      ), '[]'::jsonb)
    );

  ELSIF p_action = 'generate_token' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    IF NULLIF(p_payload->>'schedule_id', '') IS NULL THEN RAISE EXCEPTION '400:Jadwal ujian wajib dipilih.'; END IF;
    v_id := (p_payload->>'schedule_id')::uuid;
    v_val := GREATEST(5, COALESCE((p_payload->>'validity_minutes')::int, 60));
    v_auto := GREATEST(0, COALESCE((p_payload->>'auto_refresh_minutes')::int, 0));

    IF NULLIF(TRIM(p_payload->>'manual_code'), '') IS NOT NULL THEN
      v_code := substr(regexp_replace(UPPER(TRIM(p_payload->>'manual_code')), '[^A-Z0-9]', '', 'g'), 1, 10);
    ELSE
      v_code := public.app_random_token(6);
    END IF;
    IF length(v_code) < 4 THEN RAISE EXCEPTION '400:Kode token minimal 4 karakter alfanumerik.'; END IF;

    UPDATE public.exam_tokens SET is_active = FALSE, updated_at = v_now WHERE schedule_id = v_id;

    INSERT INTO public.exam_tokens (schedule_id, token_code, is_active, validity_minutes, auto_refresh_minutes, expires_at)
    VALUES (v_id, v_code, TRUE, v_val, v_auto, v_now + (v_val * INTERVAL '1 minute'))
    RETURNING * INTO v_tok;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'GENERATE_TOKEN', 'exam_token', v_tok.id::text, 'Membuat token baru untuk jadwal ' || v_id::text);

    RETURN jsonb_build_object('token', to_jsonb(v_tok));

  ELSIF p_action = 'update_token' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    SELECT * INTO v_tok FROM public.exam_tokens WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Token tidak ditemukan.'; END IF;

    v_val := GREATEST(5, COALESCE((p_payload->>'validity_minutes')::int, v_tok.validity_minutes));
    v_auto := GREATEST(0, COALESCE((p_payload->>'auto_refresh_minutes')::int, v_tok.auto_refresh_minutes));

    UPDATE public.exam_tokens
    SET
      is_active = CASE WHEN COALESCE((p_payload->>'refresh_now')::boolean, FALSE) THEN TRUE ELSE COALESCE((p_payload->>'is_active')::boolean, is_active) END,
      validity_minutes = v_val,
      auto_refresh_minutes = v_auto,
      token_code = CASE WHEN COALESCE((p_payload->>'refresh_now')::boolean, FALSE) THEN public.app_random_token(6) ELSE token_code END,
      created_at = CASE WHEN COALESCE((p_payload->>'refresh_now')::boolean, FALSE) THEN v_now ELSE created_at END,
      expires_at = CASE WHEN COALESCE((p_payload->>'refresh_now')::boolean, FALSE) THEN v_now + (v_val * INTERVAL '1 minute') ELSE expires_at END,
      updated_at = v_now
    WHERE id = v_id
    RETURNING * INTO v_tok;
    RETURN jsonb_build_object('token', to_jsonb(v_tok));

  ELSIF p_action = 'delete_token' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'id')::uuid;
    DELETE FROM public.exam_tokens WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Token tidak ditemukan.'; END IF;
    RETURN jsonb_build_object('ok', TRUE);

  ELSIF p_action = 'get_monitoring' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    RETURN jsonb_build_object(
      'rows', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'session', to_jsonb(ses),
          'participant', jsonb_build_object(
            'id', p.id, 'full_name', p.full_name, 'participant_code', p.participant_code,
            'unit', p.unit, 'class_name', p.class_name, 'category', p.category,
            'username', p.username, 'is_active', p.is_active,
            'has_password', EXISTS(SELECT 1 FROM public.app_credentials c WHERE c.account_id = p.id),
            'created_at', p.created_at, 'updated_at', p.updated_at
          ),
          'schedule', to_jsonb(sch) || jsonb_build_object(
            'exam_date', sch.exam_date::text,
            'start_time', to_char(sch.start_time, 'HH24:MI'),
            'end_time', to_char(sch.end_time, 'HH24:MI')
          ),
          'answered_count', (
            SELECT COUNT(*) FROM public.exam_answers a
            WHERE a.session_id = ses.id AND a.answer_value IS NOT NULL
              AND jsonb_typeof(a.answer_value) <> 'null'
              AND a.answer_value::text <> '""'
              AND (
                jsonb_typeof(a.answer_value) <> 'string'
                OR NULLIF(TRIM(regexp_replace(a.answer_value #>> '{}', '<[^>]+>', '', 'g')), '') IS NOT NULL
              )
          ),
          'total_questions', (
            SELECT COUNT(*) FROM public.questions q WHERE q.bank_id = sch.bank_id
          )
        ) ORDER BY ses.created_at DESC)
        FROM public.exam_sessions ses
        JOIN public.exam_schedules sch ON sch.id = ses.schedule_id
        JOIN public.participants p ON p.id = ses.participant_id
      ), '[]'::jsonb),
      'summary', jsonb_build_object(
        'registered', (SELECT COUNT(*) FROM public.participants WHERE is_active = TRUE),
        'belum_mulai', (
          SELECT COUNT(*) FROM public.participants p
          WHERE p.is_active = TRUE AND NOT EXISTS (SELECT 1 FROM public.exam_sessions ses WHERE ses.participant_id = p.id)
        ),
        'sedang_ujian', (SELECT COUNT(*) FROM public.exam_sessions WHERE status = 'sedang_ujian'),
        'selesai', (SELECT COUNT(*) FROM public.exam_sessions WHERE status IN ('selesai', 'dihentikan_paksa')),
        'diblokir', (SELECT COUNT(*) FROM public.exam_sessions WHERE status = 'diblokir'),
        'total_violations', COALESCE((SELECT SUM(violation_count) FROM public.exam_sessions), 0)
      ),
      'schedules', COALESCE((
        SELECT jsonb_agg((to_jsonb(s) || jsonb_build_object(
          'exam_date', s.exam_date::text,
          'start_time', to_char(s.start_time, 'HH24:MI'),
          'end_time', to_char(s.end_time, 'HH24:MI')
        )) ORDER BY s.created_at DESC)
        FROM public.exam_schedules s
      ), '[]'::jsonb)
    );

  ELSIF p_action = 'get_session_detail' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'sessionId')::uuid;
    SELECT * INTO v_sess FROM public.exam_sessions WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Sesi ujian tidak ditemukan.'; END IF;

    SELECT * INTO v_sch FROM public.exam_schedules WHERE id = v_sess.schedule_id;
    SELECT jsonb_build_object(
      'id', p.id, 'full_name', p.full_name, 'participant_code', p.participant_code,
      'unit', p.unit, 'class_name', p.class_name, 'category', p.category,
      'username', p.username, 'is_active', p.is_active,
      'has_password', EXISTS(SELECT 1 FROM public.app_credentials c WHERE c.account_id = p.id),
      'created_at', p.created_at, 'updated_at', p.updated_at
    ) INTO v_row FROM public.participants p WHERE p.id = v_sess.participant_id;

    RETURN jsonb_build_object(
      'session', to_jsonb(v_sess),
      'participant', v_row,
      'schedule', to_jsonb(v_sch) || jsonb_build_object(
        'exam_date', v_sch.exam_date::text,
        'start_time', to_char(v_sch.start_time, 'HH24:MI'),
        'end_time', to_char(v_sch.end_time, 'HH24:MI')
      ),
      'violations', COALESCE((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.occurred_at DESC) FROM public.exam_violations v WHERE v.session_id = v_id), '[]'::jsonb),
      'answers_count', (SELECT COUNT(*) FROM public.exam_answers a WHERE a.session_id = v_id)
    );

  ELSIF p_action = 'force_finish_session' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'sessionId')::uuid;
    v_result := public.app_finalize_session(v_id, 'dihentikan_paksa');
    IF v_result IS NULL THEN RAISE EXCEPTION '404:Sesi ujian tidak ditemukan.'; END IF;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'FORCE_FINISH_SESSION', 'exam_session', v_id::text,
      'Menghentikan paksa sesi ujian dan menyimpan nilai (' || COALESCE(v_result->>'percentage', '0') || '%)');
    RETURN jsonb_build_object('result', v_result);

  ELSIF p_action = 'unblock_session' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'sessionId')::uuid;
    SELECT * INTO v_sess FROM public.exam_sessions WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Sesi ujian tidak ditemukan.'; END IF;

    DELETE FROM public.exam_results WHERE session_id = v_id;

    UPDATE public.exam_sessions
    SET
      status = 'sedang_ujian',
      violation_count = 0,
      started_at = CASE
        WHEN v_sess.finished_at IS NOT NULL AND v_sess.started_at IS NOT NULL
          THEN v_now - (v_sess.finished_at - v_sess.started_at)
        ELSE COALESCE(v_sess.started_at, v_now)
      END,
      finished_at = NULL,
      last_active_at = v_now,
      updated_at = v_now
    WHERE id = v_id
    RETURNING * INTO v_sess;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'UNBLOCK_PARTICIPANT', 'exam_session', v_id::text,
      'Membuka blokir sesi peserta ' || v_sess.participant_id::text);
    RETURN jsonb_build_object('session', to_jsonb(v_sess));

  ELSIF p_action = 'reset_session' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'sessionId')::uuid;
    SELECT * INTO v_sess FROM public.exam_sessions WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Sesi ujian tidak ditemukan.'; END IF;
    DELETE FROM public.exam_sessions WHERE id = v_id;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'RESET_EXAM_SESSION', 'exam_session', v_id::text,
      'Mereset sesi ujian peserta ' || v_sess.participant_id::text);
    RETURN jsonb_build_object('ok', TRUE);

  ELSIF p_action = 'list_audit_logs' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    RETURN jsonb_build_object(
      'audit_logs', COALESCE((
        SELECT jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC)
        FROM (SELECT * FROM public.audit_logs ORDER BY created_at DESC LIMIT 100) l
      ), '[]'::jsonb)
    );

  ELSIF p_action = 'list_results' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    SELECT * INTO v_sp FROM public.school_profiles ORDER BY created_at ASC LIMIT 1;
    RETURN jsonb_build_object(
      'rows', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'result', to_jsonb(r),
          'session_status', (SELECT ses.status FROM public.exam_sessions ses WHERE ses.id = r.session_id),
          'participant', jsonb_build_object(
            'id', p.id, 'full_name', p.full_name, 'participant_code', p.participant_code,
            'unit', p.unit, 'class_name', p.class_name, 'category', p.category,
            'username', p.username, 'is_active', p.is_active,
            'has_password', EXISTS(SELECT 1 FROM public.app_credentials c WHERE c.account_id = p.id),
            'created_at', p.created_at, 'updated_at', p.updated_at
          ),
          'schedule', to_jsonb(sch) || jsonb_build_object(
            'exam_date', sch.exam_date::text,
            'start_time', to_char(sch.start_time, 'HH24:MI'),
            'end_time', to_char(sch.end_time, 'HH24:MI')
          ),
          'bank', to_jsonb(b)
        ) ORDER BY r.finished_at DESC)
        FROM public.exam_results r
        JOIN public.participants p ON p.id = r.participant_id
        JOIN public.exam_schedules sch ON sch.id = r.schedule_id
        JOIN public.question_banks b ON b.id = sch.bank_id
      ), '[]'::jsonb),
      'academic_years', COALESCE((SELECT jsonb_agg(to_jsonb(ay) ORDER BY ay.created_at DESC) FROM public.academic_years ay), '[]'::jsonb),
      'semesters', COALESCE((SELECT jsonb_agg(to_jsonb(sem) ORDER BY sem.created_at ASC) FROM public.semesters sem), '[]'::jsonb),
      'schedules', COALESCE((
        SELECT jsonb_agg((to_jsonb(s) || jsonb_build_object(
          'exam_date', s.exam_date::text,
          'start_time', to_char(s.start_time, 'HH24:MI'),
          'end_time', to_char(s.end_time, 'HH24:MI')
        )) ORDER BY s.created_at DESC)
        FROM public.exam_schedules s
      ), '[]'::jsonb),
      'school_profile', to_jsonb(v_sp)
    );

  ELSIF p_action = 'admin_session_review' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'sessionId')::uuid;
    SELECT * INTO v_sess FROM public.exam_sessions WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Sesi ujian tidak ditemukan.'; END IF;
    SELECT * INTO v_sch FROM public.exam_schedules WHERE id = v_sess.schedule_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Jadwal ujian tidak ditemukan.'; END IF;
    SELECT * INTO v_src_bank FROM public.question_banks WHERE id = v_sch.bank_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Bank soal tidak ditemukan.'; END IF;
    SELECT * INTO v_part FROM public.participants WHERE id = v_sess.participant_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Peserta tidak ditemukan.'; END IF;
    IF v_actor_unit <> 'Semua Unit' AND LOWER(TRIM(v_part.unit)) <> LOWER(TRIM(v_actor_unit)) THEN
      RAISE EXCEPTION '403:Akses ditolak untuk unit ini.';
    END IF;

    SELECT to_jsonb(r) INTO v_result FROM public.exam_results r WHERE r.session_id = v_sess.id LIMIT 1;

    RETURN jsonb_build_object(
      'session', to_jsonb(v_sess),
      'result', v_result,
      'participant', jsonb_build_object(
        'id', v_part.id, 'full_name', v_part.full_name, 'participant_code', v_part.participant_code,
        'unit', v_part.unit, 'class_name', v_part.class_name, 'category', v_part.category,
        'username', v_part.username, 'is_active', v_part.is_active,
        'has_password', EXISTS(SELECT 1 FROM public.app_credentials c WHERE c.account_id = v_part.id),
        'created_at', v_part.created_at, 'updated_at', v_part.updated_at
      ),
      'schedule', to_jsonb(v_sch) || jsonb_build_object(
        'exam_date', v_sch.exam_date::text,
        'start_time', to_char(v_sch.start_time, 'HH24:MI'),
        'end_time', to_char(v_sch.end_time, 'HH24:MI')
      ),
      'bank', to_jsonb(v_src_bank),
      'can_show_explanation', TRUE,
      'items', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'question_id', q_ord.id,
            'number', q_ord.q_num,
            'question_type', q_ord.question_type,
            'prompt', q_ord.prompt,
            'media_url', q_ord.media_url,
            'weight', q_ord.weight,
            'options', COALESCE((
              SELECT jsonb_agg(
                jsonb_build_object(
                  'id', ord_opt.id,
                  'label', CASE
                    WHEN q_ord.question_type IN ('pilihan_ganda', 'pilihan_ganda_kompleks')
                      THEN chr(64 + ord_opt.rn::int)
                    ELSE ord_opt.label
                  END,
                  'option_text', ord_opt.option_text,
                  'match_target', ord_opt.match_target,
                  'is_correct', ord_opt.is_correct
                )
                ORDER BY ord_opt.rn ASC
              )
              FROM (
                SELECT
                  o.id, o.label, o.option_text, o.match_target, o.is_correct,
                  ROW_NUMBER() OVER (
                    ORDER BY CASE
                      WHEN v_sch.shuffle_options AND q_ord.question_type <> 'benar_salah'
                        THEN md5(v_sess.id::text || ':' || q_ord.id::text || ':' || o.id::text)
                      ELSE lpad(o.order_index::text, 6, '0')
                    END ASC
                  ) AS rn
                FROM public.question_options o WHERE o.question_id = q_ord.id
              ) ord_opt
            ), '[]'::jsonb),
            'answer_value', q_ord.answer_value,
            'is_flagged', q_ord.is_flagged,
            'is_correct', q_ord.is_correct,
            'points_earned', q_ord.points_earned,
            'correct_answer', q_ord.correct_answer_text,
            'explanation', q_ord.explanation
          )
          ORDER BY q_ord.q_num ASC
        )
        FROM (
          SELECT
            q.id, q.question_type, q.prompt, q.media_url, q.weight, q.explanation,
            CASE
              WHEN q.correct_answer IS NULL OR jsonb_typeof(q.correct_answer) = 'null' THEN NULL
              WHEN jsonb_typeof(q.correct_answer) = 'string' THEN q.correct_answer #>> '{}'
              ELSE q.correct_answer::text
            END AS correct_answer_text,
            a.answer_value,
            COALESCE(a.is_flagged, FALSE) AS is_flagged,
            CASE
              WHEN a.id IS NOT NULL THEN a.is_correct
              WHEN q.question_type = 'uraian' THEN NULL
              ELSE FALSE
            END AS is_correct,
            COALESCE(a.points_earned, 0) AS points_earned,
            ROW_NUMBER() OVER (ORDER BY COALESCE(ord.pos, 999999) ASC, q.order_index ASC) AS q_num
          FROM public.questions q
          LEFT JOIN jsonb_array_elements_text(COALESCE(v_sess.question_order, '[]'::jsonb)) WITH ORDINALITY AS ord(qid, pos)
            ON ord.qid = q.id::text
          LEFT JOIN public.exam_answers a
            ON a.session_id = v_sess.id AND a.question_id = q.id
          WHERE q.bank_id = v_sch.bank_id
        ) q_ord
      ), '[]'::jsonb)
    );

  ELSIF p_action = 'admin_schedule_item_analysis' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'scheduleId')::uuid;
    SELECT * INTO v_sch FROM public.exam_schedules WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Jadwal ujian tidak ditemukan.'; END IF;
    IF v_actor_unit <> 'Semua Unit'
       AND LOWER(TRIM(v_sch.unit)) <> 'semua unit'
       AND LOWER(TRIM(v_sch.unit)) <> LOWER(TRIM(v_actor_unit)) THEN
      RAISE EXCEPTION '403:Akses ditolak untuk unit ini.';
    END IF;
    SELECT * INTO v_src_bank FROM public.question_banks WHERE id = v_sch.bank_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Bank soal tidak ditemukan.'; END IF;

    RETURN jsonb_build_object(
      'schedule', to_jsonb(v_sch) || jsonb_build_object(
        'exam_date', v_sch.exam_date::text,
        'start_time', to_char(v_sch.start_time, 'HH24:MI'),
        'end_time', to_char(v_sch.end_time, 'HH24:MI')
      ),
      'bank', to_jsonb(v_src_bank),
      'total_participants', (
        SELECT COUNT(*) FROM public.exam_results r WHERE r.schedule_id = v_sch.id
      ),
      'items', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'question_id', st.question_id,
            'number', st.q_num,
            'question_type', st.question_type,
            'prompt', st.prompt,
            'weight', st.weight,
            'attempts', st.attempts,
            'answered_count', st.answered_count,
            'unanswered_count', st.unanswered_count,
            'correct_count', st.correct_count,
            'incorrect_count', st.incorrect_count,
            'manual_count', st.manual_count,
            'avg_points', st.avg_points,
            'correct_rate', st.correct_rate
          )
          ORDER BY st.q_num ASC
        )
        FROM (
          SELECT
            q.id AS question_id,
            ROW_NUMBER() OVER (ORDER BY q.order_index ASC, q.created_at ASC) AS q_num,
            q.question_type,
            q.prompt,
            q.weight,
            COUNT(r.id)::int AS attempts,
            COUNT(r.id) FILTER (
              WHERE a.answer_value IS NOT NULL
                AND jsonb_typeof(a.answer_value) <> 'null'
                AND a.answer_value::text <> '""'
                AND (
                  jsonb_typeof(a.answer_value) <> 'string'
                  OR NULLIF(TRIM(regexp_replace(a.answer_value #>> '{}', '<[^>]+>', '', 'g')), '') IS NOT NULL
                )
            )::int AS answered_count,
            COUNT(r.id) FILTER (
              WHERE a.id IS NULL
                OR a.answer_value IS NULL
                OR jsonb_typeof(a.answer_value) = 'null'
                OR a.answer_value::text = '""'
                OR (
                  jsonb_typeof(a.answer_value) = 'string'
                  AND NULLIF(TRIM(regexp_replace(a.answer_value #>> '{}', '<[^>]+>', '', 'g')), '') IS NULL
                )
            )::int AS unanswered_count,
            COUNT(r.id) FILTER (WHERE a.is_correct = TRUE)::int AS correct_count,
            COUNT(r.id) FILTER (WHERE a.is_correct = FALSE)::int AS incorrect_count,
            COUNT(r.id) FILTER (WHERE q.question_type = 'uraian' AND a.is_correct IS NULL)::int AS manual_count,
            CASE WHEN COUNT(r.id) > 0 THEN ROUND(AVG(COALESCE(a.points_earned, 0)), 2) ELSE 0 END AS avg_points,
            CASE WHEN COUNT(r.id) > 0 THEN ROUND((COUNT(r.id) FILTER (WHERE a.is_correct = TRUE)::numeric / COUNT(r.id)::numeric) * 100, 1) ELSE 0 END AS correct_rate
          FROM public.questions q
          LEFT JOIN public.exam_results r ON r.schedule_id = v_sch.id
          LEFT JOIN public.exam_answers a ON a.session_id = r.session_id AND a.question_id = q.id
          WHERE q.bank_id = v_sch.bank_id
          GROUP BY q.id, q.question_type, q.prompt, q.weight, q.order_index, q.created_at
        ) st
      ), '[]'::jsonb)
    );

  ELSIF p_action = 'admin_schedule_answer_recap' THEN
    IF v_actor_role NOT IN ('administrator', 'operator') THEN RAISE EXCEPTION '403:Akses ditolak.'; END IF;
    v_id := (p_payload->>'scheduleId')::uuid;
    SELECT * INTO v_sch FROM public.exam_schedules WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Jadwal ujian tidak ditemukan.'; END IF;
    IF v_actor_unit <> 'Semua Unit'
       AND LOWER(TRIM(v_sch.unit)) <> 'semua unit'
       AND LOWER(TRIM(v_sch.unit)) <> LOWER(TRIM(v_actor_unit)) THEN
      RAISE EXCEPTION '403:Akses ditolak untuk unit ini.';
    END IF;
    SELECT * INTO v_src_bank FROM public.question_banks WHERE id = v_sch.bank_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Bank soal tidak ditemukan.'; END IF;
    SELECT * INTO v_sp FROM public.school_profiles ORDER BY created_at ASC LIMIT 1;

    RETURN jsonb_build_object(
      'schedule', to_jsonb(v_sch) || jsonb_build_object(
        'exam_date', v_sch.exam_date::text,
        'start_time', to_char(v_sch.start_time, 'HH24:MI'),
        'end_time', to_char(v_sch.end_time, 'HH24:MI')
      ),
      'bank', to_jsonb(v_src_bank),
      'school_profile', to_jsonb(v_sp),
      'questions', COALESCE((
        SELECT jsonb_agg(
          to_jsonb(q) || jsonb_build_object(
            'correct_answer', CASE
              WHEN q.correct_answer IS NULL OR jsonb_typeof(q.correct_answer) = 'null' THEN NULL
              WHEN jsonb_typeof(q.correct_answer) = 'string' THEN q.correct_answer #>> '{}'
              ELSE q.correct_answer::text
            END,
            'options', COALESCE((
              SELECT jsonb_agg(to_jsonb(o) ORDER BY o.order_index ASC)
              FROM public.question_options o WHERE o.question_id = q.id
            ), '[]'::jsonb)
          )
          ORDER BY q.order_index ASC, q.created_at ASC
        )
        FROM public.questions q
        WHERE q.bank_id = v_sch.bank_id
      ), '[]'::jsonb),
      'participants', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'session', to_jsonb(ses),
            'result', to_jsonb(r),
            'participant', jsonb_build_object(
              'id', p.id, 'full_name', p.full_name, 'participant_code', p.participant_code,
              'unit', p.unit, 'class_name', p.class_name, 'category', p.category,
              'username', p.username, 'is_active', p.is_active,
              'has_password', EXISTS(SELECT 1 FROM public.app_credentials c WHERE c.account_id = p.id),
              'created_at', p.created_at, 'updated_at', p.updated_at
            ),
            'answers', COALESCE((
              SELECT jsonb_agg(
                jsonb_build_object(
                  'question_id', q.id,
                  'answer_value', a.answer_value,
                  'is_flagged', COALESCE(a.is_flagged, FALSE),
                  'is_correct', CASE
                    WHEN a.id IS NOT NULL THEN a.is_correct
                    WHEN q.question_type = 'uraian' THEN NULL
                    ELSE FALSE
                  END,
                  'points_earned', COALESCE(a.points_earned, 0)
                )
                ORDER BY q.order_index ASC, q.created_at ASC
              )
              FROM public.questions q
              LEFT JOIN public.exam_answers a ON a.session_id = ses.id AND a.question_id = q.id
              WHERE q.bank_id = v_sch.bank_id
            ), '[]'::jsonb)
          )
          ORDER BY p.full_name ASC
        )
        FROM public.exam_results r
        JOIN public.exam_sessions ses ON ses.id = r.session_id
        JOIN public.participants p ON p.id = r.participant_id
        WHERE r.schedule_id = v_sch.id
          AND (v_actor_unit = 'Semua Unit' OR LOWER(TRIM(p.unit)) = LOWER(TRIM(v_actor_unit)))
      ), '[]'::jsonb)
    );

  ELSIF p_action = 'list_backup_logs' THEN
    IF v_actor_role <> 'administrator' THEN RAISE EXCEPTION '403:Hanya Administrator yang dapat mengakses backup.'; END IF;
    RETURN jsonb_build_object(
      'backup_logs', COALESCE((SELECT jsonb_agg(to_jsonb(bl) ORDER BY bl.created_at DESC) FROM public.backup_logs bl), '[]'::jsonb),
      'academic_years', COALESCE((SELECT jsonb_agg(to_jsonb(ay) ORDER BY ay.created_at DESC) FROM public.academic_years ay), '[]'::jsonb),
      'semesters', COALESCE((SELECT jsonb_agg(to_jsonb(sem) ORDER BY sem.created_at ASC) FROM public.semesters sem), '[]'::jsonb)
    );

  ELSIF p_action = 'export_backup' THEN
    IF v_actor_role <> 'administrator' THEN RAISE EXCEPTION '403:Hanya Administrator yang dapat mengekspor backup.'; END IF;
    v_scope := COALESCE(NULLIF(p_payload->>'scope', ''), 'all');
    v_year_filter := CASE WHEN NULLIF(p_payload->>'academic_year_id', '') IS NOT NULL AND p_payload->>'academic_year_id' <> 'Semua' THEN p_payload->>'academic_year_id' ELSE NULL END;
    v_sem_filter := CASE WHEN NULLIF(p_payload->>'semester_id', '') IS NOT NULL AND p_payload->>'semester_id' <> 'Semua' THEN p_payload->>'semester_id' ELSE NULL END;

    IF v_scope IN ('all', 'participants') THEN
      v_data := v_data || jsonb_build_object('participants', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', p.id, 'full_name', p.full_name, 'participant_code', p.participant_code,
          'unit', p.unit, 'class_name', p.class_name, 'category', p.category,
          'username', p.username, 'is_active', p.is_active,
          'has_password', EXISTS(SELECT 1 FROM public.app_credentials c WHERE c.account_id = p.id),
          'created_at', p.created_at, 'updated_at', p.updated_at
        )) FROM public.participants p
      ), '[]'::jsonb));
      v_record_count := v_record_count + jsonb_array_length(v_data->'participants');
    END IF;

    IF v_scope IN ('all', 'question_banks') THEN
      v_data := v_data || jsonb_build_object(
        'question_banks', COALESCE((
          SELECT jsonb_agg(to_jsonb(b)) FROM public.question_banks b
          WHERE (v_year_filter IS NULL OR b.academic_year_id::text = v_year_filter)
            AND (v_sem_filter IS NULL OR b.semester_id::text = v_sem_filter)
        ), '[]'::jsonb),
        'questions', COALESCE((
          SELECT jsonb_agg(to_jsonb(q) || jsonb_build_object(
            'options', COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.order_index ASC) FROM public.question_options o WHERE o.question_id = q.id), '[]'::jsonb)
          )) FROM public.questions q
          JOIN public.question_banks b ON b.id = q.bank_id
          WHERE (v_year_filter IS NULL OR b.academic_year_id::text = v_year_filter)
            AND (v_sem_filter IS NULL OR b.semester_id::text = v_sem_filter)
        ), '[]'::jsonb)
      );
      v_record_count := v_record_count + jsonb_array_length(v_data->'question_banks') + jsonb_array_length(v_data->'questions');
    END IF;

    IF v_scope IN ('all', 'exam_schedules') THEN
      v_data := v_data || jsonb_build_object(
        'exam_schedules', COALESCE((
          SELECT jsonb_agg(to_jsonb(s) || jsonb_build_object(
            'exam_date', s.exam_date::text,
            'start_time', to_char(s.start_time, 'HH24:MI'),
            'end_time', to_char(s.end_time, 'HH24:MI')
          )) FROM public.exam_schedules s
          WHERE (v_year_filter IS NULL OR s.academic_year_id::text = v_year_filter)
            AND (v_sem_filter IS NULL OR s.semester_id::text = v_sem_filter)
        ), '[]'::jsonb),
        'exam_tokens', COALESCE((
          SELECT jsonb_agg(to_jsonb(t)) FROM public.exam_tokens t
          JOIN public.exam_schedules s ON s.id = t.schedule_id
          WHERE (v_year_filter IS NULL OR s.academic_year_id::text = v_year_filter)
            AND (v_sem_filter IS NULL OR s.semester_id::text = v_sem_filter)
        ), '[]'::jsonb)
      );
      v_record_count := v_record_count + jsonb_array_length(v_data->'exam_schedules') + jsonb_array_length(v_data->'exam_tokens');
    END IF;

    IF v_scope IN ('all', 'exam_results') THEN
      v_data := v_data || jsonb_build_object(
        'exam_results', COALESCE((
          SELECT jsonb_agg(to_jsonb(r)) FROM public.exam_results r
          JOIN public.exam_schedules s ON s.id = r.schedule_id
          WHERE (v_year_filter IS NULL OR s.academic_year_id::text = v_year_filter)
            AND (v_sem_filter IS NULL OR s.semester_id::text = v_sem_filter)
        ), '[]'::jsonb),
        'exam_sessions', COALESCE((
          SELECT jsonb_agg(to_jsonb(ses)) FROM public.exam_sessions ses
          JOIN public.exam_schedules s ON s.id = ses.schedule_id
          WHERE (v_year_filter IS NULL OR s.academic_year_id::text = v_year_filter)
            AND (v_sem_filter IS NULL OR s.semester_id::text = v_sem_filter)
        ), '[]'::jsonb)
      );
      v_record_count := v_record_count + jsonb_array_length(v_data->'exam_results') + jsonb_array_length(v_data->'exam_sessions');
    END IF;

    IF v_scope = 'all' THEN
      SELECT * INTO v_sp FROM public.school_profiles ORDER BY created_at ASC LIMIT 1;
      v_data := v_data || jsonb_build_object(
        'school_profile', to_jsonb(v_sp),
        'academic_years', COALESCE((SELECT jsonb_agg(to_jsonb(ay)) FROM public.academic_years ay), '[]'::jsonb),
        'semesters', COALESCE((SELECT jsonb_agg(to_jsonb(sem)) FROM public.semesters sem), '[]'::jsonb)
      );
      v_record_count := v_record_count + 1 + jsonb_array_length(v_data->'academic_years') + jsonb_array_length(v_data->'semesters');
    END IF;

    v_result := jsonb_build_object(
      'app', 'Sistem Ujian Online Al-Jannah',
      'version', '1.0.0',
      'exported_at', v_now,
      'scope', v_scope,
      'filters', jsonb_build_object(
        'academic_year_id', COALESCE(v_year_filter, 'Semua'),
        'semester_id', COALESCE(v_sem_filter, 'Semua')
      ),
      'data', v_data
    );
    v_size_bytes := octet_length(v_result::text);

    INSERT INTO public.backup_logs (backup_type, scope, record_count, size_bytes, created_by, action_kind, status)
    VALUES (
      v_scope,
      COALESCE(v_year_filter, 'Semua Tahun') || ' · ' || COALESCE(v_sem_filter, 'Semua Semester'),
      v_record_count, v_size_bytes, v_actor_name, 'backup', 'berhasil'
    ) RETURNING to_jsonb(backup_logs) INTO v_log;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'EXPORT_BACKUP', 'backup', v_log->>'id',
      'Membuat backup (' || v_scope || ') sebanyak ' || v_record_count || ' data');

    RETURN jsonb_build_object('payload', v_result, 'log', v_log);

  ELSIF p_action = 'restore_backup' THEN
    IF v_actor_role <> 'administrator' THEN RAISE EXCEPTION '403:Hanya Administrator yang dapat merestore backup.'; END IF;
    IF p_payload->'payload'->>'app' <> 'Sistem Ujian Online Al-Jannah' OR jsonb_typeof(p_payload->'payload'->'data') <> 'object' THEN
      RAISE EXCEPTION '400:Struktur file backup tidak valid atau bukan milik Al-Jannah.';
    END IF;
    v_d := p_payload->'payload'->'data';

    IF jsonb_typeof(v_d->'academic_years') = 'array' THEN
      FOR v_item IN SELECT value FROM jsonb_array_elements(v_d->'academic_years') LOOP
        INSERT INTO public.academic_years (id, name, is_active)
        VALUES (public.app_safe_uuid(v_item->>'id'), v_item->>'name', COALESCE((v_item->>'is_active')::boolean, FALSE))
        ON CONFLICT (name) DO UPDATE SET is_active = EXCLUDED.is_active, updated_at = v_now;
        v_restored := v_restored + 1;
      END LOOP;
    END IF;

    IF jsonb_typeof(v_d->'semesters') = 'array' THEN
      FOR v_item IN SELECT value FROM jsonb_array_elements(v_d->'semesters') LOOP
        INSERT INTO public.semesters (id, academic_year_id, name, is_active)
        VALUES (
          public.app_safe_uuid(v_item->>'id'),
          public.app_safe_uuid(v_item->>'academic_year_id'),
          CASE WHEN v_item->>'name' = 'Genap' THEN 'Genap' ELSE 'Ganjil' END,
          COALESCE((v_item->>'is_active')::boolean, FALSE)
        )
        ON CONFLICT (id) DO UPDATE SET is_active = EXCLUDED.is_active, updated_at = v_now;
        v_restored := v_restored + 1;
      END LOOP;
    END IF;

    IF jsonb_typeof(v_d->'participants') = 'array' THEN
      FOR v_item IN SELECT value FROM jsonb_array_elements(v_d->'participants') LOOP
        INSERT INTO public.participants (id, full_name, participant_code, unit, class_name, category, username, is_active)
        VALUES (
          public.app_safe_uuid(v_item->>'id'),
          v_item->>'full_name',
          v_item->>'participant_code',
          v_item->>'unit',
          COALESCE(v_item->>'class_name', ''),
          CASE WHEN v_item->>'category' = 'Guru' THEN 'Guru' ELSE 'Siswa' END,
          LOWER(v_item->>'username'),
          COALESCE((v_item->>'is_active')::boolean, TRUE)
        )
        ON CONFLICT (participant_code) DO UPDATE SET
          full_name = EXCLUDED.full_name, unit = EXCLUDED.unit, class_name = EXCLUDED.class_name,
          category = EXCLUDED.category, is_active = EXCLUDED.is_active, updated_at = v_now;
        v_restored := v_restored + 1;
      END LOOP;
    END IF;

    IF jsonb_typeof(v_d->'question_banks') = 'array' THEN
      FOR v_item IN SELECT value FROM jsonb_array_elements(v_d->'question_banks') LOOP
        INSERT INTO public.question_banks (
          id, code, name, exam_title, description, unit, subject, class_name,
          academic_year_id, semester_id, kkm, status
        ) VALUES (
          public.app_safe_uuid(v_item->>'id'),
          v_item->>'code', v_item->>'name', COALESCE(v_item->>'exam_title', v_item->>'name'),
          COALESCE(v_item->>'description', ''), v_item->>'unit', v_item->>'subject',
          COALESCE(v_item->>'class_name', 'Umum'),
          CASE WHEN NULLIF(v_item->>'academic_year_id', '') IS NOT NULL THEN public.app_safe_uuid(v_item->>'academic_year_id') ELSE NULL END,
          CASE WHEN NULLIF(v_item->>'semester_id', '') IS NOT NULL THEN public.app_safe_uuid(v_item->>'semester_id') ELSE NULL END,
          COALESCE((v_item->>'kkm')::numeric, 75),
          COALESCE(v_item->>'status', 'aktif')
        )
        ON CONFLICT (code) DO UPDATE SET
          name = EXCLUDED.name, exam_title = EXCLUDED.exam_title, description = EXCLUDED.description,
          kkm = EXCLUDED.kkm, status = EXCLUDED.status, updated_at = v_now;
        v_restored := v_restored + 1;
      END LOOP;
    END IF;

    IF jsonb_typeof(v_d->'questions') = 'array' THEN
      FOR v_item IN SELECT value FROM jsonb_array_elements(v_d->'questions') LOOP
        v_q_id := public.app_safe_uuid(v_item->>'id');
        INSERT INTO public.questions (
          id, bank_id, question_type, prompt, media_url, correct_answer, weight, explanation, difficulty, order_index
        ) VALUES (
          v_q_id, public.app_safe_uuid(v_item->>'bank_id'), v_item->>'question_type',
          v_item->>'prompt', v_item->>'media_url', v_item->'correct_answer',
          COALESCE((v_item->>'weight')::numeric, 1), COALESCE(v_item->>'explanation', ''),
          COALESCE(v_item->>'difficulty', 'sedang'), COALESCE((v_item->>'order_index')::int, 0)
        )
        ON CONFLICT (id) DO UPDATE SET
          prompt = EXCLUDED.prompt, correct_answer = EXCLUDED.correct_answer,
          weight = EXCLUDED.weight, explanation = EXCLUDED.explanation, updated_at = v_now;

        IF jsonb_typeof(v_item->'options') = 'array' THEN
          DELETE FROM public.question_options WHERE question_id = v_q_id;
          v_opt_idx := 0;
          FOR v_opt IN SELECT value FROM jsonb_array_elements(v_item->'options') LOOP
            INSERT INTO public.question_options (id, question_id, label, option_text, match_target, is_correct, order_index)
            VALUES (
              public.app_safe_uuid(COALESCE(NULLIF(v_opt->>'id', ''), gen_random_uuid()::text)),
              v_q_id, COALESCE(v_opt->>'label', ''), COALESCE(v_opt->>'option_text', ''),
              v_opt->>'match_target', COALESCE((v_opt->>'is_correct')::boolean, FALSE), v_opt_idx
            );
            v_opt_idx := v_opt_idx + 1;
          END LOOP;
        END IF;
        v_restored := v_restored + 1;
      END LOOP;
    END IF;

    IF jsonb_typeof(v_d->'exam_schedules') = 'array' THEN
      FOR v_item IN SELECT value FROM jsonb_array_elements(v_d->'exam_schedules') LOOP
        INSERT INTO public.exam_schedules (
          id, name, bank_id, exam_type, unit, target_classes, academic_year_id, semester_id,
          exam_date, start_time, end_time, duration_minutes, status,
          require_token, shuffle_questions, shuffle_options, show_results, show_explanation,
          max_attempts, auto_save, kkm_override, allow_navigation_jump, anti_cheat
        ) VALUES (
          public.app_safe_uuid(v_item->>'id'),
          v_item->>'name',
          public.app_safe_uuid(v_item->>'bank_id'),
          COALESCE(v_item->>'exam_type', 'Penilaian Harian'),
          v_item->>'unit',
          COALESCE(v_item->'target_classes', '[]'::jsonb),
          CASE WHEN NULLIF(v_item->>'academic_year_id', '') IS NOT NULL THEN public.app_safe_uuid(v_item->>'academic_year_id') ELSE NULL END,
          CASE WHEN NULLIF(v_item->>'semester_id', '') IS NOT NULL THEN public.app_safe_uuid(v_item->>'semester_id') ELSE NULL END,
          (v_item->>'exam_date')::date,
          (v_item->>'start_time')::time,
          (v_item->>'end_time')::time,
          COALESCE((v_item->>'duration_minutes')::int, 60),
          COALESCE(v_item->>'status', 'terjadwal'),
          COALESCE((v_item->>'require_token')::boolean, TRUE),
          COALESCE((v_item->>'shuffle_questions')::boolean, TRUE),
          COALESCE((v_item->>'shuffle_options')::boolean, TRUE),
          COALESCE((v_item->>'show_results')::boolean, TRUE),
          COALESCE((v_item->>'show_explanation')::boolean, FALSE),
          COALESCE((v_item->>'max_attempts')::int, 1),
          COALESCE((v_item->>'auto_save')::boolean, TRUE),
          CASE WHEN NULLIF(v_item->>'kkm_override', '') IS NOT NULL THEN (v_item->>'kkm_override')::numeric ELSE NULL END,
          COALESCE((v_item->>'allow_navigation_jump')::boolean, TRUE),
          COALESCE(v_item->'anti_cheat', '{}'::jsonb)
        ) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, updated_at = v_now;
        v_restored := v_restored + 1;
      END LOOP;
    END IF;

    INSERT INTO public.backup_logs (backup_type, scope, record_count, size_bytes, created_by, action_kind, status)
    VALUES ('restore', 'Restore Data JSON', v_restored, octet_length(p_payload::text), v_actor_name, 'restore', 'berhasil')
    RETURNING to_jsonb(backup_logs) INTO v_log;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (v_actor_id, v_actor_name, v_actor_role, 'RESTORE_BACKUP', 'backup', v_log->>'id',
      'Merestore ' || v_restored || ' entri dari file backup');

    RETURN jsonb_build_object('restored_count', v_restored, 'log', v_log);

  -- ==================== PORTAL PESERTA UJIAN ====================

  ELSIF p_action = 'student_dashboard' THEN
    IF v_actor_role <> 'peserta' THEN RAISE EXCEPTION '403:Khusus peserta ujian.'; END IF;
    SELECT * INTO v_sp FROM public.school_profiles ORDER BY created_at ASC LIMIT 1;
    RETURN jsonb_build_object(
      'participant', jsonb_build_object(
        'id', v_part.id, 'full_name', v_part.full_name, 'participant_code', v_part.participant_code,
        'unit', v_part.unit, 'class_name', v_part.class_name, 'category', v_part.category,
        'username', v_part.username, 'is_active', v_part.is_active,
        'has_password', TRUE, 'created_at', v_part.created_at, 'updated_at', v_part.updated_at
      ),
      'school_profile', jsonb_build_object(
        'school_name', COALESCE(v_sp.school_name, 'Sekolah Islam Al-Jannah'),
        'app_name', COALESCE(v_sp.app_name, 'Sistem Ujian Online Al-Jannah'),
        'logo_url', COALESCE(v_sp.logo_url, '')
      ),
      'exams', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'schedule', to_jsonb(s) || jsonb_build_object(
            'exam_date', s.exam_date::text,
            'start_time', to_char(s.start_time, 'HH24:MI'),
            'end_time', to_char(s.end_time, 'HH24:MI')
          ),
          'subject', COALESCE((SELECT b.subject FROM public.question_banks b WHERE b.id = s.bank_id), '-'),
          'question_count', (SELECT COUNT(*) FROM public.questions q WHERE q.bank_id = s.bank_id),
          'attempts_used', (SELECT COUNT(*) FROM public.exam_sessions ses WHERE ses.schedule_id = s.id AND ses.participant_id = v_part.id),
          'active_session', (
            SELECT to_jsonb(ses) FROM public.exam_sessions ses
            WHERE ses.schedule_id = s.id AND ses.participant_id = v_part.id AND ses.status = 'sedang_ujian'
            ORDER BY ses.created_at DESC LIMIT 1
          ),
          'is_blocked', EXISTS (
            SELECT 1 FROM public.exam_sessions ses
            WHERE ses.schedule_id = s.id AND ses.participant_id = v_part.id AND ses.status = 'diblokir'
          ),
          'latest_result', CASE WHEN s.show_results THEN (
            SELECT to_jsonb(r) FROM public.exam_results r
            WHERE r.schedule_id = s.id AND r.participant_id = v_part.id
            ORDER BY r.finished_at DESC LIMIT 1
          ) ELSE NULL END
        ) ORDER BY s.exam_date DESC, s.start_time DESC)
        FROM public.exam_schedules s
        WHERE (LOWER(TRIM(s.unit)) = 'semua unit' OR LOWER(TRIM(s.unit)) = LOWER(TRIM(v_part.unit)))
          AND s.status IN ('terjadwal', 'berlangsung', 'selesai')
          AND public.app_matches_target_classes(s.target_classes, v_part.class_name, v_part.category)
      ), '[]'::jsonb)
    );

  ELSIF p_action = 'student_start_exam' THEN
    IF v_actor_role <> 'peserta' THEN RAISE EXCEPTION '403:Khusus peserta ujian.'; END IF;
    PERFORM public.app_refresh_auto_tokens();
    v_id := (p_payload->>'scheduleId')::uuid;
    SELECT * INTO v_sch FROM public.exam_schedules WHERE id = v_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Jadwal ujian tidak ditemukan.'; END IF;
    IF LOWER(TRIM(v_sch.unit)) <> 'semua unit' AND LOWER(TRIM(v_sch.unit)) <> LOWER(TRIM(v_part.unit)) THEN
      RAISE EXCEPTION '403:Ujian ini tidak ditujukan untuk unit Anda.';
    END IF;
    IF NOT public.app_matches_target_classes(v_sch.target_classes, v_part.class_name, v_part.category) THEN RAISE EXCEPTION '403:Jadwal ujian ini tidak ditujukan untuk kelas Anda.'; END IF;
    IF v_sch.status IN ('selesai', 'arsip', 'draft') THEN RAISE EXCEPTION '400:Ujian belum dimulai atau telah berakhir.'; END IF;

    IF EXISTS (SELECT 1 FROM public.exam_sessions WHERE schedule_id = v_id AND participant_id = v_part.id AND status = 'diblokir') THEN
      RAISE EXCEPTION '403:Sesi Anda sedang diblokir karena pelanggaran. Hubungi pengawas untuk membuka blokir.';
    END IF;

    SELECT * INTO v_sess FROM public.exam_sessions WHERE schedule_id = v_id AND participant_id = v_part.id AND status = 'sedang_ujian' LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object('session', to_jsonb(v_sess));
    END IF;

    SELECT COUNT(*) INTO v_idx FROM public.exam_sessions WHERE schedule_id = v_id AND participant_id = v_part.id;
    IF v_idx >= v_sch.max_attempts THEN
      RAISE EXCEPTION '400:Batas percobaan ujian Anda telah habis.';
    END IF;

    IF v_sch.require_token THEN
      v_code := UPPER(TRIM(COALESCE(p_payload->>'token_code', '')));
      IF NOT EXISTS (
        SELECT 1 FROM public.exam_tokens
        WHERE schedule_id = v_id AND is_active = TRUE AND token_code = v_code AND expires_at > NOW()
      ) THEN
        RAISE EXCEPTION '400:Token ujian tidak valid atau sudah kedaluwarsa.';
      END IF;
    END IF;

    v_ay_id := gen_random_uuid();
    IF v_sch.shuffle_questions THEN
      SELECT COALESCE(jsonb_agg(q.id::text ORDER BY md5(v_ay_id::text || ':' || q.id::text)), '[]'::jsonb)
      INTO v_q_order FROM public.questions q WHERE q.bank_id = v_sch.bank_id;
    ELSE
      SELECT COALESCE(jsonb_agg(q.id::text ORDER BY q.order_index ASC), '[]'::jsonb)
      INTO v_q_order FROM public.questions q WHERE q.bank_id = v_sch.bank_id;
    END IF;

    INSERT INTO public.exam_sessions (
      id, schedule_id, participant_id, attempt_number, status,
      started_at, last_active_at, violation_count, connection_status, question_order
    ) VALUES (
      v_ay_id, v_sch.id, v_part.id, v_idx + 1, 'sedang_ujian',
      v_now, v_now, 0, 'online', v_q_order
    ) RETURNING * INTO v_sess;

    RETURN jsonb_build_object('session', to_jsonb(v_sess));

  ELSIF p_action = 'student_exam_state' THEN
    IF v_actor_role <> 'peserta' THEN RAISE EXCEPTION '403:Khusus peserta ujian.'; END IF;
    v_id := (p_payload->>'sessionId')::uuid;
    SELECT * INTO v_sess FROM public.exam_sessions WHERE id = v_id AND participant_id = v_part.id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Sesi ujian tidak ditemukan.'; END IF;
    SELECT * INTO v_sch FROM public.exam_schedules WHERE id = v_sess.schedule_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Jadwal ujian tidak ditemukan.'; END IF;

    RETURN jsonb_build_object(
      'session', to_jsonb(v_sess),
      'schedule', to_jsonb(v_sch) || jsonb_build_object(
        'exam_date', v_sch.exam_date::text,
        'start_time', to_char(v_sch.start_time, 'HH24:MI'),
        'end_time', to_char(v_sch.end_time, 'HH24:MI')
      ),
      'questions', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', q.id,
            'question_type', q.question_type,
            'prompt', q.prompt,
            'media_url', q.media_url,
            'weight', q.weight,
            'match_choices', CASE WHEN q.question_type = 'menjodohkan' THEN (
              SELECT COALESCE(jsonb_agg(dedup.target ORDER BY md5(v_sess.id::text || ':match:' || q.id::text || ':' || dedup.target)), '[]'::jsonb)
              FROM (
                SELECT DISTINCT TRIM(o.match_target) AS target
                FROM public.question_options o
                WHERE o.question_id = q.id AND COALESCE(TRIM(o.match_target), '') <> ''
              ) dedup
            ) ELSE NULL END,
            'options', COALESCE((
              SELECT jsonb_agg(
                jsonb_build_object(
                  'id', ord_opt.id,
                  'label', CASE
                    WHEN q.question_type IN ('pilihan_ganda', 'pilihan_ganda_kompleks')
                      THEN chr(64 + ord_opt.rn::int)
                    ELSE ord_opt.label
                  END,
                  'option_text', ord_opt.option_text
                )
                ORDER BY ord_opt.rn ASC
              )
              FROM (
                SELECT
                  o.id,
                  o.label,
                  o.option_text,
                  ROW_NUMBER() OVER (
                    ORDER BY CASE
                      WHEN v_sch.shuffle_options AND q.question_type <> 'benar_salah'
                        THEN md5(v_sess.id::text || ':' || q.id::text || ':' || o.id::text)
                      ELSE lpad(o.order_index::text, 6, '0')
                    END ASC
                  ) AS rn
                FROM public.question_options o
                WHERE o.question_id = q.id
              ) ord_opt
            ), '[]'::jsonb)
          )
          ORDER BY ord.pos ASC
        )
        FROM jsonb_array_elements_text(v_sess.question_order) WITH ORDINALITY AS ord(qid, pos)
        JOIN public.questions q ON q.id::text = ord.qid AND q.bank_id = v_sch.bank_id
      ), '[]'::jsonb),
      'answers', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('question_id', a.question_id, 'answer_value', a.answer_value, 'is_flagged', a.is_flagged))
        FROM public.exam_answers a WHERE a.session_id = v_sess.id
      ), '[]'::jsonb),
      'result', CASE WHEN v_sess.status IN ('selesai', 'dihentikan_paksa', 'diblokir') AND v_sch.show_results THEN (
        SELECT to_jsonb(r) FROM public.exam_results r WHERE r.session_id = v_sess.id LIMIT 1
      ) ELSE NULL END
    );

  ELSIF p_action = 'student_save_answer' THEN
    IF v_actor_role <> 'peserta' THEN RAISE EXCEPTION '403:Khusus peserta ujian.'; END IF;
    v_id := (p_payload->>'sessionId')::uuid;
    IF NULLIF(p_payload->>'question_id', '') IS NULL THEN RAISE EXCEPTION '400:ID soal wajib diisi.'; END IF;
    v_q_id := (p_payload->>'question_id')::uuid;

    SELECT * INTO v_sess FROM public.exam_sessions WHERE id = v_id AND participant_id = v_part.id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Sesi ujian tidak ditemukan.'; END IF;
    IF v_sess.status <> 'sedang_ujian' THEN RAISE EXCEPTION '403:Sesi ujian sudah berakhir atau diblokir.'; END IF;

    UPDATE public.exam_sessions SET last_active_at = v_now, updated_at = v_now WHERE id = v_id;

    SELECT * INTO v_ans FROM public.exam_answers WHERE session_id = v_id AND question_id = v_q_id;
    IF FOUND THEN
      UPDATE public.exam_answers
      SET
        answer_value = CASE WHEN p_payload ? 'answer_value' THEN p_payload->'answer_value' ELSE answer_value END,
        is_flagged = CASE WHEN p_payload ? 'is_flagged' THEN COALESCE((p_payload->>'is_flagged')::boolean, FALSE) ELSE is_flagged END,
        updated_at = v_now
      WHERE id = v_ans.id;
    ELSE
      INSERT INTO public.exam_answers (session_id, question_id, answer_value, is_flagged)
      VALUES (v_id, v_q_id, p_payload->'answer_value', COALESCE((p_payload->>'is_flagged')::boolean, FALSE));
    END IF;
    RETURN jsonb_build_object('ok', TRUE, 'saved_at', v_now);

  ELSIF p_action = 'student_record_violation' THEN
    IF v_actor_role <> 'peserta' THEN RAISE EXCEPTION '403:Khusus peserta ujian.'; END IF;
    v_id := (p_payload->>'sessionId')::uuid;
    SELECT * INTO v_sess FROM public.exam_sessions WHERE id = v_id AND participant_id = v_part.id;
    IF NOT FOUND OR v_sess.status <> 'sedang_ujian' THEN
      RETURN jsonb_build_object('ok', FALSE);
    END IF;
    SELECT * INTO v_sch FROM public.exam_schedules WHERE id = v_sess.schedule_id;
    v_max_vio := COALESCE((v_sch.anti_cheat->>'max_violations')::int, 3);

    INSERT INTO public.exam_violations (session_id, participant_id, schedule_id, violation_type, description, occurred_at)
    VALUES (
      v_id, v_part.id, v_sess.schedule_id,
      COALESCE(NULLIF(p_payload->>'violation_type', ''), 'focus_loss'),
      COALESCE(NULLIF(p_payload->>'description', ''), 'Pelanggaran fokus terdeteksi.'),
      v_now
    );

    v_blocked := (v_sess.violation_count + 1) >= v_max_vio;
    UPDATE public.exam_sessions
    SET
      violation_count = v_sess.violation_count + 1,
      status = CASE WHEN v_blocked THEN 'diblokir' ELSE status END,
      last_active_at = v_now,
      updated_at = v_now
    WHERE id = v_id
    RETURNING * INTO v_sess;

    IF v_blocked THEN
      v_result := public.app_finalize_session(v_id, 'diblokir');
    ELSE
      v_result := NULL;
    END IF;

    RETURN jsonb_build_object(
      'violation_count', v_sess.violation_count,
      'max_violations', v_max_vio,
      'blocked', v_blocked,
      'show_results', COALESCE(v_sch.show_results, FALSE),
      'result', CASE WHEN v_blocked AND COALESCE(v_sch.show_results, FALSE) THEN v_result ELSE NULL END
    );

  ELSIF p_action = 'student_submit_exam' THEN
    IF v_actor_role <> 'peserta' THEN RAISE EXCEPTION '403:Khusus peserta ujian.'; END IF;
    v_id := (p_payload->>'sessionId')::uuid;
    SELECT * INTO v_sess FROM public.exam_sessions WHERE id = v_id AND participant_id = v_part.id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Sesi ujian tidak ditemukan.'; END IF;
    IF v_sess.status = 'diblokir' THEN RAISE EXCEPTION '403:Sesi ujian sedang diblokir.'; END IF;
    SELECT * INTO v_sch FROM public.exam_schedules WHERE id = v_sess.schedule_id;

    v_result := public.app_finalize_session(v_id, 'selesai');
    RETURN jsonb_build_object(
      'ok', TRUE,
      'show_results', COALESCE(v_sch.show_results, FALSE),
      'result', CASE WHEN COALESCE(v_sch.show_results, FALSE) THEN v_result ELSE NULL END
    );

  ELSIF p_action = 'student_session_review' THEN
    IF v_actor_role <> 'peserta' THEN RAISE EXCEPTION '403:Khusus peserta ujian.'; END IF;
    v_id := (p_payload->>'sessionId')::uuid;
    SELECT * INTO v_sess FROM public.exam_sessions WHERE id = v_id AND participant_id = v_part.id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Sesi ujian tidak ditemukan.'; END IF;
    IF v_sess.status NOT IN ('selesai', 'dihentikan_paksa', 'diblokir') THEN
      RAISE EXCEPTION '403:Rekap dan analisis hasil hanya tersedia setelah ujian selesai.';
    END IF;
    SELECT * INTO v_sch FROM public.exam_schedules WHERE id = v_sess.schedule_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Jadwal ujian tidak ditemukan.'; END IF;
    IF NOT COALESCE(v_sch.show_results, FALSE) THEN
      RAISE EXCEPTION '403:Rekap hasil dan analisis tidak ditampilkan sesuai pengaturan ujian.';
    END IF;
    SELECT * INTO v_src_bank FROM public.question_banks WHERE id = v_sch.bank_id;
    IF NOT FOUND THEN RAISE EXCEPTION '404:Bank soal tidak ditemukan.'; END IF;

    SELECT to_jsonb(r) INTO v_result FROM public.exam_results r WHERE r.session_id = v_sess.id LIMIT 1;

    RETURN jsonb_build_object(
      'session', to_jsonb(v_sess),
      'result', v_result,
      'participant', jsonb_build_object(
        'id', v_part.id, 'full_name', v_part.full_name, 'participant_code', v_part.participant_code,
        'unit', v_part.unit, 'class_name', v_part.class_name, 'category', v_part.category,
        'username', v_part.username, 'is_active', v_part.is_active,
        'has_password', TRUE, 'created_at', v_part.created_at, 'updated_at', v_part.updated_at
      ),
      'schedule', to_jsonb(v_sch) || jsonb_build_object(
        'exam_date', v_sch.exam_date::text,
        'start_time', to_char(v_sch.start_time, 'HH24:MI'),
        'end_time', to_char(v_sch.end_time, 'HH24:MI')
      ),
      'bank', to_jsonb(v_src_bank),
      'can_show_explanation', COALESCE(v_sch.show_explanation, FALSE),
      'items', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'question_id', q_ord.id,
            'number', q_ord.q_num,
            'question_type', q_ord.question_type,
            'prompt', q_ord.prompt,
            'media_url', q_ord.media_url,
            'weight', q_ord.weight,
            'options', COALESCE((
              SELECT jsonb_agg(
                CASE WHEN COALESCE(v_sch.show_explanation, FALSE) THEN
                  jsonb_build_object(
                    'id', ord_opt.id,
                    'label', CASE
                      WHEN q_ord.question_type IN ('pilihan_ganda', 'pilihan_ganda_kompleks')
                        THEN chr(64 + ord_opt.rn::int)
                      ELSE ord_opt.label
                    END,
                    'option_text', ord_opt.option_text,
                    'match_target', ord_opt.match_target,
                    'is_correct', ord_opt.is_correct
                  )
                ELSE
                  jsonb_build_object(
                    'id', ord_opt.id,
                    'label', CASE
                      WHEN q_ord.question_type IN ('pilihan_ganda', 'pilihan_ganda_kompleks')
                        THEN chr(64 + ord_opt.rn::int)
                      ELSE ord_opt.label
                    END,
                    'option_text', ord_opt.option_text
                  )
                END
                ORDER BY ord_opt.rn ASC
              )
              FROM (
                SELECT
                  o.id, o.label, o.option_text, o.match_target, o.is_correct,
                  ROW_NUMBER() OVER (
                    ORDER BY CASE
                      WHEN v_sch.shuffle_options AND q_ord.question_type <> 'benar_salah'
                        THEN md5(v_sess.id::text || ':' || q_ord.id::text || ':' || o.id::text)
                      ELSE lpad(o.order_index::text, 6, '0')
                    END ASC
                  ) AS rn
                FROM public.question_options o WHERE o.question_id = q_ord.id
              ) ord_opt
            ), '[]'::jsonb),
            'answer_value', q_ord.answer_value,
            'is_flagged', q_ord.is_flagged,
            'is_correct', q_ord.is_correct,
            'points_earned', q_ord.points_earned,
            'correct_answer', CASE WHEN COALESCE(v_sch.show_explanation, FALSE) THEN q_ord.correct_answer_text ELSE NULL END,
            'explanation', CASE WHEN COALESCE(v_sch.show_explanation, FALSE) THEN q_ord.explanation ELSE NULL END
          )
          ORDER BY q_ord.q_num ASC
        )
        FROM (
          SELECT
            q.id, q.question_type, q.prompt, q.media_url, q.weight, q.explanation,
            CASE
              WHEN q.correct_answer IS NULL OR jsonb_typeof(q.correct_answer) = 'null' THEN NULL
              WHEN jsonb_typeof(q.correct_answer) = 'string' THEN q.correct_answer #>> '{}'
              ELSE q.correct_answer::text
            END AS correct_answer_text,
            a.answer_value,
            COALESCE(a.is_flagged, FALSE) AS is_flagged,
            CASE
              WHEN a.id IS NOT NULL THEN a.is_correct
              WHEN q.question_type = 'uraian' THEN NULL
              ELSE FALSE
            END AS is_correct,
            COALESCE(a.points_earned, 0) AS points_earned,
            ROW_NUMBER() OVER (ORDER BY COALESCE(ord.pos, 999999) ASC, q.order_index ASC) AS q_num
          FROM public.questions q
          LEFT JOIN jsonb_array_elements_text(COALESCE(v_sess.question_order, '[]'::jsonb)) WITH ORDINALITY AS ord(qid, pos)
            ON ord.qid = q.id::text
          LEFT JOIN public.exam_answers a
            ON a.session_id = v_sess.id AND a.question_id = q.id
          WHERE q.bank_id = v_sch.bank_id
        ) q_ord
      ), '[]'::jsonb)
    );

  ELSE
    RAISE EXCEPTION '400:Aksi RPC tidak dikenali: %', p_action;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- Atur hak eksekusi fungsi RPC secara ketat
REVOKE ALL ON FUNCTION public.app_grade_question(UUID, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_finalize_session(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_refresh_auto_tokens() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.app_matches_target_classes(JSONB, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.app_public_school_profile() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_claim_status() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_claim_admin(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_login(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_me(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_logout(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_rpc(TEXT, TEXT, JSONB) TO anon, authenticated;

-- ============================================================================
-- REALTIME PUBLICATION UNTUK MONITORING LANGSUNG (IDEMPOTENT)
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'exam_sessions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_sessions;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'exam_violations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_violations;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'exam_tokens'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_tokens;
  END IF;
END $$;
`;
