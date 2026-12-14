import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import type { Question, QuestionBank, ScheduleAnswerRecapData, SessionReviewData } from '../types';
import {
  buildBatchAnswerSheetsDocHtml,
  buildExamPaperDocHtml,
  buildParticipantAnswerSheetDocHtml,
  buildParticipantAnswerSheetWorkbook,
  buildScheduleRecapWorkbook,
} from './documentExport';

const now = '2026-12-12T00:00:00.000Z';

const sampleBank: QuestionBank = {
  id: 'b1',
  code: 'BS-IPA-6',
  name: 'Bank Soal IPA 6',
  exam_title: 'Penilaian Akhir Semester IPA',
  description: '',
  unit: 'SD',
  subject: 'Ilmu Pengetahuan Alam',
  class_name: '6A',
  academic_year_id: 'ay1',
  semester_id: 's1',
  kkm: 75,
  status: 'aktif',
  created_by: 'u1',
  created_at: now,
  updated_at: now,
};

const sampleQuestions: Question[] = [
  {
    id: 'q1',
    bank_id: 'b1',
    question_type: 'pilihan_ganda',
    prompt: '<p>Rumus kimia air adalah H<sub>2</sub>O <script>alert(1)</script></p>',
    media_url: 'https://example.com/water.png',
    options: [
      { id: 'o1', question_id: 'q1', label: 'A', option_text: '<p>H<sub>2</sub>O</p>', is_correct: true, order_index: 0 },
      { id: 'o2', question_id: 'q1', label: 'B', option_text: '<p>CO<sub>2</sub></p>', is_correct: false, order_index: 1 },
    ],
    weight: 20,
    explanation: '<p>Air tersusun dari H<sub>2</sub>O.</p>',
    difficulty: 'mudah',
    order_index: 0,
    created_at: now,
    updated_at: now,
  },
  {
    id: 'q2',
    bank_id: 'b1',
    question_type: 'menjodohkan',
    prompt: '<p>Pasangkan hewan dengan kelompoknya:</p>',
    options: [
      { id: 'm1', question_id: 'q2', label: 'Kucing', option_text: 'Kucing', match_target: 'Mamalia', is_correct: true, order_index: 0 },
      { id: 'm2', question_id: 'q2', label: 'Sapi', option_text: 'Sapi', match_target: 'Mamalia', is_correct: true, order_index: 1 },
      { id: 'm3', question_id: 'q2', label: 'Elang', option_text: 'Elang', match_target: 'Unggas', is_correct: true, order_index: 2 },
    ],
    weight: 30,
    explanation: 'Kucing dan sapi mamalia.',
    difficulty: 'sedang',
    order_index: 1,
    created_at: now,
    updated_at: now,
  },
];

const brand = {
  school_name: 'Sekolah Islam <Al-Jannah>',
  app_name: 'Sistem Ujian Online Al-Jannah',
  address: 'Jl. Jambore No. 4',
  logo_url: 'javascript:alert(1)',
};

test('buildExamPaperDocHtml builds safe Word HTML with and without answer keys and deduplicates matching choices', () => {
  const withoutKeys = buildExamPaperDocHtml({
    bank: sampleBank,
    questions: sampleQuestions,
    brand,
    includeKeys: false,
  });

  assert.match(withoutKeys, /NASKAH SOAL UJIAN/);
  assert.match(withoutKeys, /Sekolah Islam &lt;Al-Jannah&gt;/);
  assert.match(withoutKeys, /H<sub>2<\/sub>O/);
  assert.doesNotMatch(withoutKeys, /<script>/i);
  assert.doesNotMatch(withoutKeys, /javascript:alert/);
  assert.doesNotMatch(withoutKeys, /Kunci Jawaban:/);
  assert.match(withoutKeys, /Pilihan Jawaban Tersedia:<\/strong> Mamalia · Unggas/);

  const withKeys = buildExamPaperDocHtml({
    bank: sampleBank,
    questions: sampleQuestions,
    brand,
    includeKeys: true,
  });

  assert.match(withKeys, /NASKAH SOAL &amp; KUNCI JAWABAN UJIAN/);
  assert.match(withKeys, /Ringkasan Kunci Jawaban/);
  assert.match(withKeys, /Pembahasan:/);
  assert.match(withKeys, /\[Kunci\]/);
});

test('participant and batch answer sheet Word & Excel exports render accurately without XSS', () => {
  const review: SessionReviewData = {
    session: {
      id: 'ses-1',
      schedule_id: 'sch-1',
      participant_id: 'p1',
      attempt_number: 1,
      status: 'selesai',
      started_at: now,
      last_active_at: now,
      finished_at: now,
      violation_count: 0,
      connection_status: 'online',
      question_order: ['q1', 'q2'],
      created_at: now,
      updated_at: now,
    },
    result: {
      id: 'res-1',
      session_id: 'ses-1',
      schedule_id: 'sch-1',
      participant_id: 'p1',
      score: 50,
      max_score: 50,
      percentage: 100,
      kkm: 75,
      is_passed: true,
      started_at: now,
      finished_at: now,
      duration_seconds: 300,
      created_at: now,
      updated_at: now,
    },
    participant: {
      id: 'p1',
      full_name: 'Fulan <script>xss</script>',
      participant_code: 'SD-001',
      unit: 'SD',
      class_name: '6A',
      category: 'Siswa',
      username: 'fulan',
      is_active: true,
      has_password: true,
      created_at: now,
      updated_at: now,
    },
    schedule: {
      id: 'sch-1',
      name: 'PAS IPA 2026',
      bank_id: 'b1',
      exam_type: 'PAS',
      unit: 'SD',
      target_classes: ['6A'],
      academic_year_id: 'ay1',
      semester_id: 's1',
      exam_date: '2026-12-12',
      start_time: '08:00',
      end_time: '09:00',
      duration_minutes: 60,
      status: 'berlangsung',
      require_token: false,
      shuffle_questions: false,
      shuffle_options: false,
      show_results: true,
      show_explanation: true,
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
        detect_fullscreen_exit: true,
        max_violations: 3,
      },
      created_by: 'u1',
      created_at: now,
      updated_at: now,
    },
    bank: sampleBank,
    can_show_explanation: true,
    items: [
      {
        question_id: 'q1',
        number: 1,
        question_type: 'pilihan_ganda',
        prompt: sampleQuestions[0].prompt,
        media_url: sampleQuestions[0].media_url,
        weight: 20,
        options: sampleQuestions[0].options.map((o) => ({
          id: o.id,
          label: o.label,
          option_text: o.option_text,
          is_correct: o.is_correct,
        })),
        answer_value: 'o1',
        is_flagged: false,
        is_correct: true,
        points_earned: 20,
        explanation: sampleQuestions[0].explanation,
      },
      {
        question_id: 'q2',
        number: 2,
        question_type: 'menjodohkan',
        prompt: sampleQuestions[1].prompt,
        weight: 30,
        options: sampleQuestions[1].options.map((o) => ({
          id: o.id,
          label: o.label,
          option_text: o.option_text,
          match_target: o.match_target,
          is_correct: o.is_correct,
        })),
        answer_value: { m1: 'Mamalia', m2: 'Mamalia', m3: 'Unggas' },
        is_flagged: false,
        is_correct: true,
        points_earned: 30,
        explanation: sampleQuestions[1].explanation,
      },
    ],
  };

  const docHtml = buildParticipantAnswerSheetDocHtml({ review, brand });
  assert.match(docHtml, /LEMBAR JAWABAN HASIL PESERTA UJIAN/);
  assert.match(docHtml, /Fulan &lt;script&gt;xss&lt;\/script&gt;/);
  assert.doesNotMatch(docHtml, /<script>xss<\/script>/);
  assert.match(docHtml, /TUNTAS/);
  assert.match(docHtml, /\[Dipilih\]/);

  const singleWb = buildParticipantAnswerSheetWorkbook(review);
  assert.deepEqual(singleWb.SheetNames, ['Identitas & Nilai', 'Lembar Jawaban']);
  const sheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(singleWb.Sheets['Lembar Jawaban']);
  assert.equal(sheetRows.length, 2);
  assert.equal(sheetRows[0].Status, 'Benar');

  const recap: ScheduleAnswerRecapData = {
    schedule: review.schedule,
    bank: sampleBank,
    questions: sampleQuestions,
    participants: [
      {
        session: review.session,
        result: review.result!,
        participant: review.participant,
        answers: [
          { question_id: 'q1', answer_value: 'o1', is_flagged: false, is_correct: true, points_earned: 20 },
          { question_id: 'q2', answer_value: { m1: 'Mamalia', m2: 'Mamalia', m3: 'Unggas' }, is_flagged: false, is_correct: true, points_earned: 30 },
        ],
      },
      {
        session: { ...review.session, id: 'ses-2', status: 'diblokir', violation_count: 3 },
        result: { ...review.result!, id: 'res-2', session_id: 'ses-2', percentage: 0, is_passed: false },
        participant: { ...review.participant, id: 'p2', full_name: 'Siti', participant_code: 'SD-002' },
        answers: [],
      },
    ],
  };

  const batchDoc = buildBatchAnswerSheetsDocHtml({ recap, brand });
  assert.match(batchDoc, /class="page-break"/);
  assert.match(batchDoc, /Diblokir \(3x Pelanggaran\)/);

  const recapWb = buildScheduleRecapWorkbook(recap);
  assert.ok(recapWb.SheetNames.includes('Matriks Rekap Jawaban'));
  assert.ok(recapWb.SheetNames.includes('Sebaran Pilihan'));
  const matrixRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(recapWb.Sheets['Matriks Rekap Jawaban']);
  assert.equal(matrixRows.length, 2);
  assert.equal(matrixRows[0].S1, 'A (B)');
  assert.equal(matrixRows[0].S2, '3/3 (B)');
  assert.equal(matrixRows[1].Status_Sesi, 'Diblokir (3x)');
});
