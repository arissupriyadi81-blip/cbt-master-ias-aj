export const SUPABASE_SCHEMA_SQL = `-- ============================================================================
-- SISTEM UJIAN ONLINE AL-JANNAH — SUPABASE POSTGRESQL SCHEMA & RLS
-- Jalankan script ini di Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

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

-- 5. Tabel User Profiles (Administrator & Operator Soal) terhubung ke auth.users
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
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

-- 6. Tabel Peserta Ujian (participants) terhubung ke auth.users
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
  unit TEXT NOT NULL CHECK (unit IN ('Pra Dasar', 'SD', 'SMP', 'SMA')),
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
  unit TEXT NOT NULL CHECK (unit IN ('Pra Dasar', 'SD', 'SMP', 'SMA')),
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

-- ============================================================================
-- HELPER FUNCTIONS UNTUK ROW LEVEL SECURITY (RLS)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS TEXT AS $$
  SELECT role FROM public.user_profiles
  WHERE id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.current_staff_unit()
RETURNS TEXT AS $$
  SELECT unit FROM public.user_profiles
  WHERE id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.current_participant_id()
RETURNS UUID AS $$
  SELECT id FROM public.participants
  WHERE auth_user_id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- ============================================================================
-- VIEW AMAN UNTUK PESERTA (MENYEMBUNYIKAN KUNCI JAWABAN & PEMBAHASAN)
-- ============================================================================
CREATE OR REPLACE VIEW public.student_questions_safe AS
SELECT
  q.id,
  q.bank_id,
  q.question_type,
  q.prompt,
  q.media_url,
  q.weight,
  q.difficulty,
  q.order_index
FROM public.questions q;

CREATE OR REPLACE VIEW public.student_question_options_safe AS
SELECT
  o.id,
  o.question_id,
  o.label,
  o.option_text,
  o.match_target,
  o.order_index
FROM public.question_options o;

-- ============================================================================
-- AKTIFKAN ROW LEVEL SECURITY (RLS) PADA SEMUA TABEL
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

-- Kebijakan School Profiles: Semua pengguna login bisa baca, hanya Admin bisa ubah
CREATE POLICY "Read school profile" ON public.school_profiles FOR SELECT USING (true);
CREATE POLICY "Admin manage school profile" ON public.school_profiles FOR ALL
  USING (public.current_staff_role() = 'administrator');

-- Kebijakan User Profiles: hanya Admin kelola semua, user baca profilnya sendiri
CREATE POLICY "Staff read own profile" ON public.user_profiles FOR SELECT
  USING (id = auth.uid() OR public.current_staff_role() = 'administrator');
CREATE POLICY "Admin manage users" ON public.user_profiles FOR ALL
  USING (public.current_staff_role() = 'administrator');

-- Kebijakan Participants: Admin & Operator Soal akses penuh, Peserta hanya miliknya
CREATE POLICY "Admin full participants" ON public.participants FOR ALL
  USING (public.current_staff_role() = 'administrator');
CREATE POLICY "Staff read unit participants" ON public.participants FOR SELECT
  USING (
    public.current_staff_role() = 'operator'
    AND (public.current_staff_unit() = 'Semua Unit' OR unit = public.current_staff_unit())
  );
CREATE POLICY "Student read own participant" ON public.participants FOR SELECT
  USING (auth_user_id = auth.uid());

-- Kebijakan Bank Soal & Kunci Jawaban: HANYA staff (Peserta DILARANG akses tabel questions/options langsung!)
CREATE POLICY "Staff manage question banks" ON public.question_banks FOR ALL
  USING (
    public.current_staff_role() = 'administrator'
    OR (public.current_staff_role() = 'operator'
        AND (public.current_staff_unit() = 'Semua Unit' OR unit = public.current_staff_unit()))
  );
CREATE POLICY "Staff manage questions" ON public.questions FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
CREATE POLICY "Staff manage options" ON public.question_options FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));

-- Kebijakan Jadwal Ujian: Staff kelola, Peserta baca jadwal unitnya
CREATE POLICY "Staff manage schedules" ON public.exam_schedules FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
CREATE POLICY "Student read unit schedules" ON public.exam_schedules FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.participants p
      WHERE p.auth_user_id = auth.uid() AND p.unit = exam_schedules.unit AND p.is_active = TRUE
    )
  );

-- Kebijakan Token: Hanya staff yang dapat membaca/mengelola token secara langsung
CREATE POLICY "Staff manage tokens" ON public.exam_tokens FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));

-- Kebijakan Sesi & Jawaban: Peserta hanya miliknya sendiri, tidak bisa mengubah nilai/status selesai
CREATE POLICY "Staff manage sessions" ON public.exam_sessions FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
CREATE POLICY "Student read own sessions" ON public.exam_sessions FOR SELECT
  USING (participant_id = public.current_participant_id());
CREATE POLICY "Student insert own session" ON public.exam_sessions FOR INSERT
  WITH CHECK (participant_id = public.current_participant_id() AND status = 'sedang_ujian');

CREATE POLICY "Staff manage answers" ON public.exam_answers FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
CREATE POLICY "Student manage own answers" ON public.exam_answers FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.exam_sessions s
      WHERE s.id = exam_answers.session_id
        AND s.participant_id = public.current_participant_id()
        AND s.status = 'sedang_ujian'
    )
  );

-- Kebijakan Hasil Ujian: Peserta hanya baca hasil sendiri jika jadwal mengizinkan (show_results)
CREATE POLICY "Staff read/manage results" ON public.exam_results FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
CREATE POLICY "Student read own allowed results" ON public.exam_results FOR SELECT
  USING (
    participant_id = public.current_participant_id()
    AND EXISTS (
      SELECT 1 FROM public.exam_schedules sch
      WHERE sch.id = exam_results.schedule_id AND sch.show_results = TRUE
    )
  );

-- Kebijakan Pelanggaran, Audit Logs, Backup Logs
CREATE POLICY "Staff manage violations" ON public.exam_violations FOR ALL
  USING (public.current_staff_role() IN ('administrator', 'operator'));
CREATE POLICY "Student insert own violation" ON public.exam_violations FOR INSERT
  WITH CHECK (participant_id = public.current_participant_id());

CREATE POLICY "Admin read audit logs" ON public.audit_logs FOR SELECT
  USING (public.current_staff_role() = 'administrator');
CREATE POLICY "Staff insert audit logs" ON public.audit_logs FOR INSERT
  WITH CHECK (public.current_staff_role() IN ('administrator', 'operator'));

CREATE POLICY "Admin manage backup logs" ON public.backup_logs FOR ALL
  USING (public.current_staff_role() = 'administrator');

-- ============================================================================
-- REALTIME PUBLICATION UNTUK MONITORING LANGSUNG
-- ============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_violations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.exam_tokens;
`;
