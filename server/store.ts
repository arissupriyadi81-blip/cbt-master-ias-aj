import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type EducationUnit = 'Pra Dasar' | 'SD' | 'SMP' | 'SMA';
export type BankEducationUnit = EducationUnit | 'Semua Unit';
export type StaffRole = 'administrator' | 'operator';
export type UserRole = StaffRole | 'peserta';
export type ParticipantCategory = 'Siswa' | 'Guru';
export type QuestionType =
  | 'pilihan_ganda'
  | 'pilihan_ganda_kompleks'
  | 'benar_salah'
  | 'menjodohkan'
  | 'isian_singkat'
  | 'uraian';

export interface StoredUserProfile {
  id: string;
  full_name: string;
  email: string;
  username: string;
  role: StaffRole;
  unit: 'Semua Unit';
  is_active: boolean;
  permissions: string[];
  password_hash: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredParticipant {
  id: string;
  full_name: string;
  participant_code: string;
  unit: EducationUnit;
  class_name: string;
  category: ParticipantCategory;
  username: string;
  is_active: boolean;
  password_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredQuestionOption {
  id: string;
  question_id: string;
  label: string;
  option_text: string;
  match_target?: string;
  is_correct: boolean;
  order_index: number;
}

export interface StoredQuestion {
  id: string;
  bank_id: string;
  question_type: QuestionType;
  prompt: string;
  media_url?: string;
  options: StoredQuestionOption[];
  correct_answer?: string | string[] | Record<string, string>;
  weight: number;
  explanation: string;
  difficulty: 'mudah' | 'sedang' | 'sulit';
  order_index: number;
  created_at: string;
  updated_at: string;
}

export interface StoredDatabase {
  school_profile: {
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
  };
  academic_years: {
    id: string;
    name: string;
    is_active: boolean;
    created_at: string;
    updated_at: string;
  }[];
  semesters: {
    id: string;
    academic_year_id: string;
    name: 'Ganjil' | 'Genap';
    is_active: boolean;
    created_at: string;
    updated_at: string;
  }[];
  user_profiles: StoredUserProfile[];
  participants: StoredParticipant[];
  question_banks: {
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
    created_at: string;
    updated_at: string;
  }[];
  questions: StoredQuestion[];
  exam_schedules: {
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
    status: 'draft' | 'terjadwal' | 'berlangsung' | 'selesai' | 'arsip';
    require_token: boolean;
    shuffle_questions: boolean;
    shuffle_options: boolean;
    show_results: boolean;
    show_explanation: boolean;
    max_attempts: number;
    auto_save: boolean;
    kkm_override: number | null;
    allow_navigation_jump: boolean;
    anti_cheat: {
      detect_tab_switch: boolean;
      detect_focus_loss: boolean;
      block_copy_paste: boolean;
      block_right_click: boolean;
      require_fullscreen: boolean;
      detect_fullscreen_exit: boolean;
      max_violations: number;
    };
    created_by: string;
    created_at: string;
    updated_at: string;
  }[];
  exam_tokens: {
    id: string;
    schedule_id: string;
    token_code: string;
    is_active: boolean;
    validity_minutes: number;
    auto_refresh_minutes: number;
    created_at: string;
    expires_at: string;
    updated_at: string;
  }[];
  exam_sessions: {
    id: string;
    schedule_id: string;
    participant_id: string;
    attempt_number: number;
    status: 'belum_mulai' | 'sedang_ujian' | 'selesai' | 'diblokir' | 'dihentikan_paksa';
    started_at: string | null;
    last_active_at: string | null;
    finished_at: string | null;
    violation_count: number;
    connection_status: 'online' | 'offline';
    question_order: string[];
    created_at: string;
    updated_at: string;
  }[];
  exam_answers: {
    id: string;
    session_id: string;
    question_id: string;
    answer_value: string | string[] | Record<string, string> | null;
    is_flagged: boolean;
    is_correct: boolean | null;
    points_earned: number;
    updated_at: string;
  }[];
  exam_results: {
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
  }[];
  exam_violations: {
    id: string;
    session_id: string;
    participant_id: string;
    schedule_id: string;
    violation_type: string;
    description: string;
    occurred_at: string;
  }[];
  audit_logs: {
    id: string;
    actor_id: string;
    actor_name: string;
    actor_role: UserRole;
    action: string;
    target_type: string;
    target_id: string;
    details: string;
    created_at: string;
  }[];
  backup_logs: {
    id: string;
    backup_type: string;
    scope: string;
    record_count: number;
    size_bytes: number;
    created_by: string;
    action_kind: 'backup' | 'restore';
    status: 'berhasil' | 'gagal';
    created_at: string;
  }[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'aljannah_db.json');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const keyBuf = Buffer.from(key, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function generateTokenCode(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(crypto.randomInt(0, chars.length));
  }
  return result;
}

function createInitialDatabase(): StoredDatabase {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const expiresLater = new Date(Date.now() + 120 * 60 * 1000).toISOString();

  const ayId1 = 'ay-2026-2027';
  const ayId2 = 'ay-2025-2026';
  const semGanjil = 'sem-2026-ganjil';
  const semGenap = 'sem-2026-genap';

  const adminId = 'usr-admin-01';
  const opId = 'usr-op-01';

  const participants: StoredParticipant[] = [
    {
      id: 'prt-pd-01',
      full_name: 'Aisyah Zahra Putri',
      participant_code: 'PD-2026-001',
      unit: 'Pra Dasar',
      class_name: 'TK B1',
      category: 'Siswa',
      username: 'aisyah.pd',
      is_active: true,
      password_hash: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'prt-sd-01',
      full_name: 'Muhammad Fatih Al-Ghazali',
      participant_code: 'SD-2026-001',
      unit: 'SD',
      class_name: '6A',
      category: 'Siswa',
      username: 'fatih.sd6a',
      is_active: true,
      password_hash: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'prt-sd-02',
      full_name: 'Nayla Khairunnisa',
      participant_code: 'SD-2026-002',
      unit: 'SD',
      class_name: '6A',
      category: 'Siswa',
      username: 'nayla.sd6a',
      is_active: true,
      password_hash: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'prt-sd-03',
      full_name: 'Ustadzah Siti Aminah, S.Pd.',
      participant_code: 'SD-GR-001',
      unit: 'SD',
      class_name: 'Staf Pengajar SD',
      category: 'Guru',
      username: 'aminah.guru',
      is_active: true,
      password_hash: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'prt-smp-01',
      full_name: 'Zaidan Rayyan Pratama',
      participant_code: 'SMP-2026-001',
      unit: 'SMP',
      class_name: '9A',
      category: 'Siswa',
      username: 'zaidan.smp9a',
      is_active: true,
      password_hash: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'prt-smp-02',
      full_name: 'Hafizah Salma Dewi',
      participant_code: 'SMP-2026-002',
      unit: 'SMP',
      class_name: '9B',
      category: 'Siswa',
      username: 'hafizah.smp9b',
      is_active: true,
      password_hash: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'prt-sma-01',
      full_name: 'Rafi Akbar Maulana',
      participant_code: 'SMA-2026-001',
      unit: 'SMA',
      class_name: '12 IPA 1',
      category: 'Siswa',
      username: 'rafi.sma12',
      is_active: true,
      password_hash: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'prt-sma-02',
      full_name: 'Fathimah Az-Zahra',
      participant_code: 'SMA-2026-002',
      unit: 'SMA',
      class_name: '12 IPA 1',
      category: 'Siswa',
      username: 'fathimah.sma12',
      is_active: true,
      password_hash: null,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'prt-sma-03',
      full_name: 'Ustadz Ahmad Fauzi, M.Pd.',
      participant_code: 'SMA-GR-002',
      unit: 'SMA',
      class_name: 'Staf Pengajar SMA',
      category: 'Guru',
      username: 'fauzi.guru',
      is_active: false,
      password_hash: null,
      created_at: now,
      updated_at: now,
    },
  ];

  const questions: StoredQuestion[] = [
    {
      id: 'q-sd-01',
      bank_id: 'bank-sd-mtk',
      question_type: 'pilihan_ganda',
      prompt: 'Sebuah taman berbentuk persegi panjang memiliki panjang 18 meter dan lebar 12 meter. Berapakah luas taman tersebut?',
      options: [
        { id: 'opt-sd-1a', question_id: 'q-sd-01', label: 'A', option_text: '60 m²', is_correct: false, order_index: 0 },
        { id: 'opt-sd-1b', question_id: 'q-sd-01', label: 'B', option_text: '216 m²', is_correct: true, order_index: 1 },
        { id: 'opt-sd-1c', question_id: 'q-sd-01', label: 'C', option_text: '186 m²', is_correct: false, order_index: 2 },
        { id: 'opt-sd-1d', question_id: 'q-sd-01', label: 'D', option_text: '240 m²', is_correct: false, order_index: 3 },
      ],
      weight: 20,
      explanation: 'Luas persegi panjang = panjang × lebar = 18 × 12 = 216 m².',
      difficulty: 'mudah',
      order_index: 0,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'q-sd-02',
      bank_id: 'bank-sd-mtk',
      question_type: 'pilihan_ganda_kompleks',
      prompt: 'Pilih semua bilangan di bawah ini yang merupakan kelipatan persekutuan dari 4 dan 6:',
      options: [
        { id: 'opt-sd-2a', question_id: 'q-sd-02', label: 'A', option_text: '12', is_correct: true, order_index: 0 },
        { id: 'opt-sd-2b', question_id: 'q-sd-02', label: 'B', option_text: '18', is_correct: false, order_index: 1 },
        { id: 'opt-sd-2c', question_id: 'q-sd-02', label: 'C', option_text: '24', is_correct: true, order_index: 2 },
        { id: 'opt-sd-2d', question_id: 'q-sd-02', label: 'D', option_text: '30', is_correct: false, order_index: 3 },
      ],
      weight: 20,
      explanation: 'KPK dari 4 dan 6 adalah 12, sehingga kelipatan persekutuannya adalah 12, 24, 36, dan seterusnya.',
      difficulty: 'sedang',
      order_index: 1,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'q-sd-03',
      bank_id: 'bank-sd-mtk',
      question_type: 'benar_salah',
      prompt: 'Jumlah besar sudut dalam sebuah segitiga selalu sama dengan 180 derajat.',
      options: [
        { id: 'opt-sd-3a', question_id: 'q-sd-03', label: 'Benar', option_text: 'Benar', is_correct: true, order_index: 0 },
        { id: 'opt-sd-3b', question_id: 'q-sd-03', label: 'Salah', option_text: 'Salah', is_correct: false, order_index: 1 },
      ],
      weight: 20,
      explanation: 'Dalam geometri Euklides, jumlah ketiga sudut segitiga selalu 180°.',
      difficulty: 'mudah',
      order_index: 2,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'q-sd-04',
      bank_id: 'bank-sd-mtk',
      question_type: 'menjodohkan',
      prompt: 'Pasangkan bangun ruang berikut dengan jumlah sisi yang tepat:',
      options: [
        { id: 'opt-sd-4a', question_id: 'q-sd-04', label: 'Kubus', option_text: 'Kubus', match_target: '6 sisi persegi', is_correct: true, order_index: 0 },
        { id: 'opt-sd-4b', question_id: 'q-sd-04', label: 'Tabung', option_text: 'Tabung', match_target: '3 sisi (2 lingkaran, 1 selimut)', is_correct: true, order_index: 1 },
        { id: 'opt-sd-4c', question_id: 'q-sd-04', label: 'Limas Segitiga', option_text: 'Limas Segitiga', match_target: '4 sisi segitiga', is_correct: true, order_index: 2 },
      ],
      weight: 20,
      explanation: 'Kubus memiliki 6 sisi, tabung memiliki 3 sisi, dan limas segitiga memiliki 4 sisi.',
      difficulty: 'sedang',
      order_index: 3,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'q-sd-05',
      bank_id: 'bank-sd-mtk',
      question_type: 'isian_singkat',
      prompt: 'Jika 3/4 dari suatu bilangan adalah 45, berapakah bilangan tersebut?',
      options: [],
      correct_answer: '60',
      weight: 20,
      explanation: 'Bilangan = 45 × 4 / 3 = 60.',
      difficulty: 'sulit',
      order_index: 4,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'q-smp-01',
      bank_id: 'bank-smp-ipa',
      question_type: 'pilihan_ganda',
      prompt: 'Organel sel yang berfungsi sebagai tempat respirasi seluler dan penghasil energi (ATP) adalah?',
      options: [
        { id: 'opt-smp-1a', question_id: 'q-smp-01', label: 'A', option_text: 'Ribosom', is_correct: false, order_index: 0 },
        { id: 'opt-smp-1b', question_id: 'q-smp-01', label: 'B', option_text: 'Mitokondria', is_correct: true, order_index: 1 },
        { id: 'opt-smp-1c', question_id: 'q-smp-01', label: 'C', option_text: 'Lisosom', is_correct: false, order_index: 2 },
        { id: 'opt-smp-1d', question_id: 'q-smp-01', label: 'D', option_text: 'Badan Golgi', is_correct: false, order_index: 3 },
      ],
      weight: 50,
      explanation: 'Mitokondria menghasilkan energi ATP melalui respirasi seluler.',
      difficulty: 'mudah',
      order_index: 0,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'q-smp-02',
      bank_id: 'bank-smp-ipa',
      question_type: 'uraian',
      prompt: 'Jelaskan perbedaan utama antara sel tumbuhan dan sel hewan (minimal sebutkan dinding sel dan kloroplas)!',
      options: [],
      correct_answer: 'dinding sel|kloroplas',
      weight: 50,
      explanation: 'Sel tumbuhan memiliki dinding sel dan kloroplas untuk fotosintesis, sedangkan sel hewan tidak memilikinya.',
      difficulty: 'sedang',
      order_index: 1,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'q-sma-01',
      bank_id: 'bank-sma-fis',
      question_type: 'pilihan_ganda',
      prompt: 'Sebuah benda bermassa 4 kg bergerak dengan percepatan 3 m/s². Berapakah gaya total yang bekerja pada benda tersebut?',
      options: [
        { id: 'opt-sma-1a', question_id: 'q-sma-01', label: 'A', option_text: '7 N', is_correct: false, order_index: 0 },
        { id: 'opt-sma-1b', question_id: 'q-sma-01', label: 'B', option_text: '12 N', is_correct: true, order_index: 1 },
        { id: 'opt-sma-1c', question_id: 'q-sma-01', label: 'C', option_text: '1,33 N', is_correct: false, order_index: 2 },
        { id: 'opt-sma-1d', question_id: 'q-sma-01', label: 'D', option_text: '24 N', is_correct: false, order_index: 3 },
      ],
      weight: 100,
      explanation: 'Hukum II Newton: F = m × a = 4 × 3 = 12 N.',
      difficulty: 'mudah',
      order_index: 0,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'q-pd-01',
      bank_id: 'bank-pd-lit',
      question_type: 'pilihan_ganda',
      prompt: 'Manakah benda yang memiliki jumlah sebanyak 5 buah?',
      options: [
        { id: 'opt-pd-1a', question_id: 'q-pd-01', label: 'A', option_text: '3 Apel', is_correct: false, order_index: 0 },
        { id: 'opt-pd-1b', question_id: 'q-pd-01', label: 'B', option_text: '5 Pensil Warna', is_correct: true, order_index: 1 },
        { id: 'opt-pd-1c', question_id: 'q-pd-01', label: 'C', option_text: '2 Buku Cerita', is_correct: false, order_index: 2 },
      ],
      weight: 100,
      explanation: '5 Pensil Warna berjumlah tepat 5 buah.',
      difficulty: 'mudah',
      order_index: 0,
      created_at: now,
      updated_at: now,
    },
  ];

  return {
    school_profile: {
      id: 'profile-aljannah',
      school_name: 'Sekolah Islam Al-Jannah',
      app_name: 'Sistem Ujian Online Al-Jannah',
      address: 'Jl. Jambore No. 4, Harjamukti, Cimanggis, Depok, Jawa Barat 16454',
      logo_url: '/src/assets/images/aljannah_school_logo_1796105413648.jpg',
      email: 'ujian@aljannah.sch.id',
      phone: '(021) 8459-6464',
      website: 'https://aljannah.sch.id',
      system_info: 'Platform Asesmen Digital Terpadu untuk unit Pra Dasar, SD, SMP, dan SMA Al-Jannah.',
      active_academic_year_id: ayId1,
      active_semester_id: semGanjil,
      updated_at: now,
    },
    academic_years: [
      { id: ayId1, name: '2026/2027', is_active: true, created_at: now, updated_at: now },
      { id: ayId2, name: '2025/2026', is_active: false, created_at: now, updated_at: now },
    ],
    semesters: [
      { id: semGanjil, academic_year_id: ayId1, name: 'Ganjil', is_active: true, created_at: now, updated_at: now },
      { id: semGenap, academic_year_id: ayId1, name: 'Genap', is_active: false, created_at: now, updated_at: now },
    ],
    user_profiles: [
      {
        id: adminId,
        full_name: 'Aris Supriyadi, S.Kom.',
        email: 'admin@aljannah.sch.id',
        username: 'admin',
        role: 'administrator',
        unit: 'Semua Unit',
        is_active: true,
        permissions: ['all'],
        password_hash: null,
        last_login_at: now,
        created_at: now,
        updated_at: now,
      },
      {
        id: opId,
        full_name: 'Nadia Rahmawati, S.Pd.',
        email: 'operator@aljannah.sch.id',
        username: 'operator',
        role: 'operator',
        unit: 'Semua Unit',
        is_active: true,
        permissions: ['participants:read', 'banks:manage', 'schedules:manage', 'monitoring:read', 'results:read'],
        password_hash: null,
        last_login_at: now,
        created_at: now,
        updated_at: now,
      },
    ],
    participants,
    question_banks: [
      {
        id: 'bank-sd-mtk',
        code: 'BS-SD-MTK6',
        name: 'Bank Soal Matematika Kelas 6',
        exam_title: 'Penilaian Sumatif Akhir Semester Matematika',
        description: 'Mencakup operasi hitung campuran, geometri datar & ruang, serta pecahan.',
        unit: 'SD',
        subject: 'Matematika',
        class_name: '6A',
        academic_year_id: ayId1,
        semester_id: semGanjil,
        kkm: 75,
        status: 'aktif',
        created_by: opId,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'bank-smp-ipa',
        code: 'BS-SMP-IPA9',
        name: 'Bank Soal IPA Biologi Kelas 9',
        exam_title: 'Asesmen Tengah Semester IPA Terpadu',
        description: 'Struktur sel, sistem reproduksi, dan pewarisan sifat.',
        unit: 'SMP',
        subject: 'IPA Terpadu',
        class_name: '9A',
        academic_year_id: ayId1,
        semester_id: semGanjil,
        kkm: 78,
        status: 'aktif',
        created_by: opId,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'bank-sma-fis',
        code: 'BS-SMA-FIS12',
        name: 'Bank Soal Fisika Kelas 12 IPA',
        exam_title: 'Try Out Ujian Sekolah Fisika',
        description: 'Mekanika Newton, listrik statis, dan induksi elektromagnetik.',
        unit: 'SMA',
        subject: 'Fisika',
        class_name: '12 IPA 1',
        academic_year_id: ayId1,
        semester_id: semGanjil,
        kkm: 80,
        status: 'aktif',
        created_by: adminId,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'bank-pd-lit',
        code: 'BS-PD-LIT1',
        name: 'Bank Soal Pengenalan Angka Pra Dasar',
        exam_title: 'Asesmen Kesiapan Belajar TK B',
        description: 'Pengenalan angka dasar dan observasi visual.',
        unit: 'Pra Dasar',
        subject: 'Numerasi Dasar',
        class_name: 'TK B1',
        academic_year_id: ayId1,
        semester_id: semGanjil,
        kkm: 70,
        status: 'aktif',
        created_by: adminId,
        created_at: now,
        updated_at: now,
      },
    ],
    questions,
    exam_schedules: [
      {
        id: 'sch-sd-mtk',
        name: 'PAS Matematika SD Kelas 6',
        bank_id: 'bank-sd-mtk',
        exam_type: 'Penilaian Akhir Semester',
        unit: 'SD',
        target_classes: ['6A'],
        academic_year_id: ayId1,
        semester_id: semGanjil,
        exam_date: today,
        start_time: '07:30',
        end_time: '23:59',
        duration_minutes: 60,
        status: 'berlangsung',
        require_token: true,
        shuffle_questions: false,
        shuffle_options: false,
        show_results: true,
        show_explanation: true,
        max_attempts: 2,
        auto_save: true,
        kkm_override: null,
        allow_navigation_jump: true,
        anti_cheat: {
          detect_tab_switch: true,
          detect_focus_loss: true,
          block_copy_paste: true,
          block_right_click: true,
          require_fullscreen: false,
          detect_fullscreen_exit: true,
          max_violations: 3,
        },
        created_by: adminId,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'sch-smp-ipa',
        name: 'ATS IPA Terpadu SMP Kelas 9',
        bank_id: 'bank-smp-ipa',
        exam_type: 'Asesmen Tengah Semester',
        unit: 'SMP',
        target_classes: ['9A', '9B'],
        academic_year_id: ayId1,
        semester_id: semGanjil,
        exam_date: today,
        start_time: '08:00',
        end_time: '23:59',
        duration_minutes: 45,
        status: 'berlangsung',
        require_token: true,
        shuffle_questions: true,
        shuffle_options: true,
        show_results: true,
        show_explanation: false,
        max_attempts: 1,
        auto_save: true,
        kkm_override: null,
        allow_navigation_jump: true,
        anti_cheat: {
          detect_tab_switch: true,
          detect_focus_loss: true,
          block_copy_paste: true,
          block_right_click: true,
          require_fullscreen: false,
          detect_fullscreen_exit: false,
          max_violations: 3,
        },
        created_by: opId,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'sch-sma-fis',
        name: 'Try Out Fisika SMA 12 IPA',
        bank_id: 'bank-sma-fis',
        exam_type: 'Try Out Ujian Sekolah',
        unit: 'SMA',
        target_classes: ['12 IPA 1'],
        academic_year_id: ayId1,
        semester_id: semGanjil,
        exam_date: today,
        start_time: '09:00',
        end_time: '23:59',
        duration_minutes: 90,
        status: 'selesai',
        require_token: true,
        shuffle_questions: false,
        shuffle_options: false,
        show_results: true,
        show_explanation: true,
        max_attempts: 1,
        auto_save: true,
        kkm_override: 80,
        allow_navigation_jump: true,
        anti_cheat: {
          detect_tab_switch: true,
          detect_focus_loss: true,
          block_copy_paste: true,
          block_right_click: true,
          require_fullscreen: false,
          detect_fullscreen_exit: true,
          max_violations: 3,
        },
        created_by: adminId,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'sch-pd-lit',
        name: 'Observasi Numerasi Pra Dasar',
        bank_id: 'bank-pd-lit',
        exam_type: 'Asesmen Diagnostik',
        unit: 'Pra Dasar',
        target_classes: ['TK B1'],
        academic_year_id: ayId1,
        semester_id: semGanjil,
        exam_date: today,
        start_time: '08:00',
        end_time: '23:59',
        duration_minutes: 30,
        status: 'terjadwal',
        require_token: false,
        shuffle_questions: false,
        shuffle_options: false,
        show_results: true,
        show_explanation: false,
        max_attempts: 2,
        auto_save: true,
        kkm_override: 70,
        allow_navigation_jump: true,
        anti_cheat: {
          detect_tab_switch: false,
          detect_focus_loss: false,
          block_copy_paste: false,
          block_right_click: false,
          require_fullscreen: false,
          detect_fullscreen_exit: false,
          max_violations: 5,
        },
        created_by: adminId,
        created_at: now,
        updated_at: now,
      },
    ],
    exam_tokens: [
      {
        id: 'tok-sd-mtk',
        schedule_id: 'sch-sd-mtk',
        token_code: 'ALJN6A',
        is_active: true,
        validity_minutes: 120,
        auto_refresh_minutes: 30,
        created_at: now,
        expires_at: expiresLater,
        updated_at: now,
      },
      {
        id: 'tok-smp-ipa',
        schedule_id: 'sch-smp-ipa',
        token_code: 'SMP9AB',
        is_active: true,
        validity_minutes: 120,
        auto_refresh_minutes: 30,
        created_at: now,
        expires_at: expiresLater,
        updated_at: now,
      },
      {
        id: 'tok-sma-fis',
        schedule_id: 'sch-sma-fis',
        token_code: 'FIS12X',
        is_active: false,
        validity_minutes: 60,
        auto_refresh_minutes: 0,
        created_at: now,
        expires_at: now,
        updated_at: now,
      },
    ],
    exam_sessions: [
      {
        id: 'ses-sd-02',
        schedule_id: 'sch-sd-mtk',
        participant_id: 'prt-sd-02',
        attempt_number: 1,
        status: 'selesai',
        started_at: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
        last_active_at: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
        finished_at: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
        violation_count: 0,
        connection_status: 'online',
        question_order: ['q-sd-01', 'q-sd-02', 'q-sd-03', 'q-sd-04', 'q-sd-05'],
        created_at: now,
        updated_at: now,
      },
      {
        id: 'ses-smp-01',
        schedule_id: 'sch-smp-ipa',
        participant_id: 'prt-smp-01',
        attempt_number: 1,
        status: 'sedang_ujian',
        started_at: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
        last_active_at: now,
        finished_at: null,
        violation_count: 1,
        connection_status: 'online',
        question_order: ['q-smp-01', 'q-smp-02'],
        created_at: now,
        updated_at: now,
      },
      {
        id: 'ses-smp-02',
        schedule_id: 'sch-smp-ipa',
        participant_id: 'prt-smp-02',
        attempt_number: 1,
        status: 'selesai',
        started_at: new Date(Date.now() - 50 * 60 * 1000).toISOString(),
        last_active_at: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
        finished_at: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
        violation_count: 0,
        connection_status: 'online',
        question_order: ['q-smp-01', 'q-smp-02'],
        created_at: now,
        updated_at: now,
      },
      {
        id: 'ses-sma-01',
        schedule_id: 'sch-sma-fis',
        participant_id: 'prt-sma-01',
        attempt_number: 1,
        status: 'selesai',
        started_at: new Date(Date.now() - 80 * 60 * 1000).toISOString(),
        last_active_at: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
        finished_at: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
        violation_count: 0,
        connection_status: 'online',
        question_order: ['q-sma-01'],
        created_at: now,
        updated_at: now,
      },
      {
        id: 'ses-sma-02',
        schedule_id: 'sch-sma-fis',
        participant_id: 'prt-sma-02',
        attempt_number: 1,
        status: 'selesai',
        started_at: new Date(Date.now() - 75 * 60 * 1000).toISOString(),
        last_active_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        finished_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        violation_count: 2,
        connection_status: 'online',
        question_order: ['q-sma-01'],
        created_at: now,
        updated_at: now,
      },
      {
        id: 'ses-pd-01',
        schedule_id: 'sch-pd-lit',
        participant_id: 'prt-pd-01',
        attempt_number: 1,
        status: 'selesai',
        started_at: new Date(Date.now() - 95 * 60 * 1000).toISOString(),
        last_active_at: new Date(Date.now() - 80 * 60 * 1000).toISOString(),
        finished_at: new Date(Date.now() - 80 * 60 * 1000).toISOString(),
        violation_count: 0,
        connection_status: 'online',
        question_order: ['q-pd-01'],
        created_at: now,
        updated_at: now,
      },
    ],
    exam_answers: [
      {
        id: 'ans-smp-01-1',
        session_id: 'ses-smp-01',
        question_id: 'q-smp-01',
        answer_value: 'opt-smp-1b',
        is_flagged: false,
        is_correct: null,
        points_earned: 0,
        updated_at: now,
      },
    ],
    exam_results: [
      {
        id: 'res-sd-02',
        session_id: 'ses-sd-02',
        schedule_id: 'sch-sd-mtk',
        participant_id: 'prt-sd-02',
        score: 85,
        max_score: 100,
        percentage: 85,
        kkm: 75,
        is_passed: true,
        started_at: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
        finished_at: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
        duration_seconds: 1680,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'res-smp-02',
        session_id: 'ses-smp-02',
        schedule_id: 'sch-smp-ipa',
        participant_id: 'prt-smp-02',
        score: 72,
        max_score: 100,
        percentage: 72,
        kkm: 78,
        is_passed: false,
        started_at: new Date(Date.now() - 50 * 60 * 1000).toISOString(),
        finished_at: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
        duration_seconds: 1500,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'res-sma-01',
        session_id: 'ses-sma-01',
        schedule_id: 'sch-sma-fis',
        participant_id: 'prt-sma-01',
        score: 92,
        max_score: 100,
        percentage: 92,
        kkm: 80,
        is_passed: true,
        started_at: new Date(Date.now() - 80 * 60 * 1000).toISOString(),
        finished_at: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
        duration_seconds: 2700,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'res-sma-02',
        session_id: 'ses-sma-02',
        schedule_id: 'sch-sma-fis',
        participant_id: 'prt-sma-02',
        score: 76,
        max_score: 100,
        percentage: 76,
        kkm: 80,
        is_passed: false,
        started_at: new Date(Date.now() - 75 * 60 * 1000).toISOString(),
        finished_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        duration_seconds: 2700,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'res-pd-01',
        session_id: 'ses-pd-01',
        schedule_id: 'sch-pd-lit',
        participant_id: 'prt-pd-01',
        score: 100,
        max_score: 100,
        percentage: 100,
        kkm: 70,
        is_passed: true,
        started_at: new Date(Date.now() - 95 * 60 * 1000).toISOString(),
        finished_at: new Date(Date.now() - 80 * 60 * 1000).toISOString(),
        duration_seconds: 900,
        created_at: now,
        updated_at: now,
      },
    ],
    exam_violations: [
      {
        id: 'vio-smp-01',
        session_id: 'ses-smp-01',
        participant_id: 'prt-smp-01',
        schedule_id: 'sch-smp-ipa',
        violation_type: 'tab_switch',
        description: 'Peserta berpindah ke tab browser lain selama ujian berlangsung.',
        occurred_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      },
    ],
    audit_logs: [
      {
        id: 'aud-01',
        actor_id: adminId,
        actor_name: 'Aris Supriyadi, S.Kom.',
        actor_role: 'administrator',
        action: 'INIT_SYSTEM',
        target_type: 'system',
        target_id: 'aljannah',
        details: 'Inisialisasi basis data Sistem Ujian Online Al-Jannah.',
        created_at: now,
      },
    ],
    backup_logs: [],
  };
}

export function loadDatabase(): StoredDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDatabase();
    saveDatabase(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const db = JSON.parse(raw) as StoredDatabase;
    let migrated = false;
    if (Array.isArray(db.user_profiles)) {
      const legacySeedGuruIds = new Set(['usr-guru-sd-01', 'usr-guru-smp-01']);
      const filteredUsers = db.user_profiles.filter((u) => !legacySeedGuruIds.has(u.id));
      if (filteredUsers.length !== db.user_profiles.length) {
        db.user_profiles = filteredUsers;
        migrated = true;
      }
      for (const u of db.user_profiles) {
        if ((u.role as string) !== 'administrator' && (u.role as string) !== 'operator') {
          u.role = 'operator';
          migrated = true;
        }
        if ((u.unit as string) !== 'Semua Unit') {
          u.unit = 'Semua Unit';
          migrated = true;
        }
      }
    }
    if (migrated) saveDatabase(db);
    return db;
  } catch {
    const initial = createInitialDatabase();
    saveDatabase(initial);
    return initial;
  }
}

export function saveDatabase(db: StoredDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}
