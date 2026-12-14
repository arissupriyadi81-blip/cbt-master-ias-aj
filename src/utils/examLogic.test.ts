import test from 'node:test';
import assert from 'node:assert/strict';
import {
  gradeQuestion,
  gradeExamSession,
  computeResultAnalytics,
  validateParticipantImportRows,
  validateBackupPayload,
  seededShuffle,
  isAnswerProvided,
  matchesScheduleForParticipant,
  matchesTargetClasses,
  relabelShuffledOptions,
  deduplicateMatchChoices,
} from './examLogic';
import type { ExamResult, Question } from '../types';

const now = '2026-11-30T00:00:00.000Z';

const sampleQuestions: Question[] = [
  {
    id: 'q1',
    bank_id: 'b1',
    question_type: 'pilihan_ganda',
    prompt: 'Hasil dari 6 x 7 adalah?',
    options: [
      { id: 'o1', question_id: 'q1', label: 'A', option_text: '40', is_correct: false, order_index: 0 },
      { id: 'o2', question_id: 'q1', label: 'B', option_text: '42', is_correct: true, order_index: 1 },
    ],
    weight: 20,
    explanation: '6 x 7 = 42',
    difficulty: 'mudah',
    order_index: 0,
    created_at: now,
    updated_at: now,
  },
  {
    id: 'q2',
    bank_id: 'b1',
    question_type: 'pilihan_ganda_kompleks',
    prompt: 'Pilih bilangan prima:',
    options: [
      { id: 'o3', question_id: 'q2', label: 'A', option_text: '2', is_correct: true, order_index: 0 },
      { id: 'o4', question_id: 'q2', label: 'B', option_text: '4', is_correct: false, order_index: 1 },
      { id: 'o5', question_id: 'q2', label: 'C', option_text: '5', is_correct: true, order_index: 2 },
    ],
    weight: 20,
    explanation: '2 dan 5 adalah bilangan prima',
    difficulty: 'sedang',
    order_index: 1,
    created_at: now,
    updated_at: now,
  },
  {
    id: 'q3',
    bank_id: 'b1',
    question_type: 'benar_salah',
    prompt: 'Air mendidih pada suhu 100 C di permukaan laut.',
    options: [
      { id: 'o6', question_id: 'q3', label: 'Benar', option_text: 'Benar', is_correct: true, order_index: 0 },
      { id: 'o7', question_id: 'q3', label: 'Salah', option_text: 'Salah', is_correct: false, order_index: 1 },
    ],
    weight: 20,
    explanation: 'Benar',
    difficulty: 'mudah',
    order_index: 2,
    created_at: now,
    updated_at: now,
  },
  {
    id: 'q4',
    bank_id: 'b1',
    question_type: 'menjodohkan',
    prompt: 'Jodohkan ibu kota:',
    options: [
      { id: 'o8', question_id: 'q4', label: 'Indonesia', option_text: 'Indonesia', match_target: 'Jakarta', is_correct: true, order_index: 0 },
      { id: 'o9', question_id: 'q4', label: 'Jepang', option_text: 'Jepang', match_target: 'Tokyo', is_correct: true, order_index: 1 },
    ],
    weight: 20,
    explanation: 'Indonesia-Jakarta, Jepang-Tokyo',
    difficulty: 'sedang',
    order_index: 3,
    created_at: now,
    updated_at: now,
  },
  {
    id: 'q5',
    bank_id: 'b1',
    question_type: 'isian_singkat',
    prompt: 'Presiden pertama RI?',
    options: [],
    correct_answer: 'Soekarno|Ir. Soekarno',
    weight: 20,
    explanation: 'Ir. Soekarno',
    difficulty: 'mudah',
    order_index: 4,
    created_at: now,
    updated_at: now,
  },
];

test('gradeQuestion handles all objective question types accurately', () => {
  assert.equal(gradeQuestion(sampleQuestions[0], 'o2').points_earned, 20);
  assert.equal(gradeQuestion(sampleQuestions[0], 'o1').points_earned, 0);

  assert.equal(gradeQuestion(sampleQuestions[1], ['o3', 'o5']).points_earned, 20);
  assert.equal(gradeQuestion(sampleQuestions[1], ['o3']).points_earned, 10);
  assert.equal(gradeQuestion(sampleQuestions[1], ['o3', 'o4']).points_earned, 0);

  assert.equal(gradeQuestion(sampleQuestions[2], 'o6').is_correct, true);
  assert.equal(gradeQuestion(sampleQuestions[3], { o8: 'Jakarta', o9: 'Tokyo' }).points_earned, 20);
  assert.equal(gradeQuestion(sampleQuestions[3], { o8: 'Jakarta', o9: 'Osaka' }).points_earned, 10);

  assert.equal(gradeQuestion(sampleQuestions[4], '  soekarno  ').is_correct, true);
});

test('gradeExamSession computes percentage and KKM pass status', () => {
  const summary = gradeExamSession(
    sampleQuestions,
    [
      { question_id: 'q1', answer_value: 'o2' },
      { question_id: 'q2', answer_value: ['o3', 'o5'] },
      { question_id: 'q3', answer_value: 'o6' },
      { question_id: 'q4', answer_value: { o8: 'Jakarta', o9: 'Tokyo' } },
      { question_id: 'q5', answer_value: 'Hatta' },
    ],
    75,
  );
  assert.equal(summary.total_earned, 80);
  assert.equal(summary.total_possible, 100);
  assert.equal(summary.percentage, 80);
  assert.equal(summary.is_passed, true);
});

test('computeResultAnalytics calculates median, average, and distribution', () => {
  const results: ExamResult[] = [
    { id: '1', session_id: 's1', schedule_id: 'sch1', participant_id: 'p1', score: 60, max_score: 100, percentage: 60, kkm: 75, is_passed: false, started_at: now, finished_at: now, duration_seconds: 100, created_at: now, updated_at: now },
    { id: '2', session_id: 's2', schedule_id: 'sch1', participant_id: 'p2', score: 80, max_score: 100, percentage: 80, kkm: 75, is_passed: true, started_at: now, finished_at: now, duration_seconds: 120, created_at: now, updated_at: now },
    { id: '3', session_id: 's3', schedule_id: 'sch1', participant_id: 'p3', score: 90, max_score: 100, percentage: 90, kkm: 75, is_passed: true, started_at: now, finished_at: now, duration_seconds: 140, created_at: now, updated_at: now },
    { id: '4', session_id: 's4', schedule_id: 'sch1', participant_id: 'p4', score: 70, max_score: 100, percentage: 70, kkm: 75, is_passed: false, started_at: now, finished_at: now, duration_seconds: 150, created_at: now, updated_at: now },
  ];
  const analytics = computeResultAnalytics(results);
  assert.equal(analytics.highest, 90);
  assert.equal(analytics.lowest, 60);
  assert.equal(analytics.average, 75);
  assert.equal(analytics.median, 75);
  assert.equal(analytics.passCount, 2);
  assert.equal(analytics.passRate, 50);
});

test('validateParticipantImportRows detects duplicates, invalid units, and optional kelas for Guru', () => {
  const rows = validateParticipantImportRows(
    [
      { nama_lengkap: 'Ahmad', kode_peserta: 'SD-001', unit_pendidikan: 'SD', kelas: '6A', status_peserta: 'Siswa', username: 'ahmad6a', password: 'Password123' },
      { nama_lengkap: 'Ustadzah Aminah', kode_peserta: 'SD-GR-09', unit_pendidikan: 'SD', kelas: '', status_peserta: 'Guru', username: 'aminah.gr', password: 'Password123' },
      { nama_lengkap: 'Budi', kode_peserta: 'SD-001', unit_pendidikan: 'SMK', kelas: '', status_peserta: 'Siswa', username: 'ahmad6a', password: '123' },
    ],
    [{ participant_code: 'SD-999', username: 'existing' }],
  );
  assert.equal(rows[0].isValid, true);
  assert.equal(rows[1].isValid, true);
  assert.equal(rows[2].isValid, false);
  assert.ok(rows[2].errors.length >= 4);
});

test('seededShuffle produces deterministic order for identical seeds', () => {
  const items = [1, 2, 3, 4, 5, 6];
  assert.deepEqual(seededShuffle(items, 'session-abc'), seededShuffle(items, 'session-abc'));
});

test('validateBackupPayload rejects mismatched app signature', () => {
  const res = validateBackupPayload({ app: 'Other', data: {} });
  assert.equal(res.valid, false);
});

test('gradeQuestion grades HTML rich-text uraian answers and isAnswerProvided ignores empty markup', () => {
  const essayQuestion: Question = {
    id: 'q-essay',
    bank_id: 'b1',
    question_type: 'uraian',
    prompt: '<p>Jelaskan fungsi <strong>kloroplas</strong>.</p>',
    options: [],
    correct_answer: 'fotosintesis|klorofil',
    weight: 20,
    explanation: '',
    difficulty: 'sedang',
    order_index: 5,
    created_at: now,
    updated_at: now,
  };

  const graded = gradeQuestion(
    essayQuestion,
    '<p>Tempat terjadinya <b>fotosintesis</b> karena mengandung <i>klorofil</i>.</p>',
  );
  assert.equal(graded.is_correct, true);
  assert.equal(graded.points_earned, 20);

  assert.equal(isAnswerProvided('<p><br></p>'), false);
  assert.equal(isAnswerProvided({ o1: '' }), false);
  assert.equal(isAnswerProvided({ o1: 'Jakarta' }), true);
  assert.equal(isAnswerProvided('<p>Jawaban</p>'), true);
});

test('matchesScheduleForParticipant matches unit, wildcards, guru, and case/prefix-normalized classes', () => {
  const openSd = { unit: 'SD' as const, target_classes: [] };
  assert.equal(
    matchesScheduleForParticipant(openSd, { unit: 'SD', class_name: '6A', category: 'Siswa' }),
    true,
  );
  assert.equal(
    matchesScheduleForParticipant(openSd, { unit: 'SD', class_name: '', category: 'Guru' }),
    true,
  );
  assert.equal(
    matchesScheduleForParticipant(openSd, { unit: 'SMP', class_name: '7A', category: 'Siswa' }),
    false,
  );

  // Wildcard bank classes ("Umum", "Semua", "-") should not hide exams from Siswa or Guru
  assert.equal(matchesTargetClasses(['Umum'], '6A', 'Siswa'), true);
  assert.equal(matchesTargetClasses(['Semua Kelas'], '', 'Guru'), true);

  // Case-insensitive, whitespace-trimmed, and optional "Kelas " prefix matching
  assert.equal(matchesTargetClasses(['kelas 6a', '6B'], ' 6A ', 'Siswa'), true);
  assert.equal(matchesTargetClasses(['6A'], 'Kelas 6A', 'Siswa'), true);
  assert.equal(matchesTargetClasses(['6A'], '6B', 'Siswa'), false);
  assert.equal(matchesTargetClasses(['6A'], '', 'Guru'), false);
  assert.equal(matchesTargetClasses(['Guru'], '', 'Guru'), true);

  // "Semua Unit" matches participants from Pra Dasar, SD, SMP, SMA, and Guru
  const allUnitsSchedule = { unit: 'Semua Unit' as const, target_classes: [] };
  assert.equal(
    matchesScheduleForParticipant(allUnitsSchedule, { unit: 'Pra Dasar', class_name: 'TK-A', category: 'Siswa' }),
    true,
  );
  assert.equal(
    matchesScheduleForParticipant(allUnitsSchedule, { unit: 'SD', class_name: '6A', category: 'Siswa' }),
    true,
  );
  assert.equal(
    matchesScheduleForParticipant(allUnitsSchedule, { unit: 'SMP', class_name: '8B', category: 'Siswa' }),
    true,
  );
  assert.equal(
    matchesScheduleForParticipant(allUnitsSchedule, { unit: 'SMA', class_name: '', category: 'Guru' }),
    true,
  );
  const allUnitsSpecificClass = { unit: 'Semua Unit' as const, target_classes: ['6A', '7A'] };
  assert.equal(
    matchesScheduleForParticipant(allUnitsSpecificClass, { unit: 'SD', class_name: '6A', category: 'Siswa' }),
    true,
  );
  assert.equal(
    matchesScheduleForParticipant(allUnitsSpecificClass, { unit: 'SMA', class_name: '10A', category: 'Siswa' }),
    false,
  );
});

test('relabelShuffledOptions keeps A-E positional labels fixed while shuffled option ids/texts move', () => {
  const shuffled = [
    { id: 'opt-d', label: 'D', option_text: 'Jakarta' },
    { id: 'opt-a', label: 'A', option_text: 'Bandung' },
    { id: 'opt-e', label: 'E', option_text: 'Surabaya' },
    { id: 'opt-b', label: 'B', option_text: 'Medan' },
    { id: 'opt-c', label: 'C', option_text: 'Semarang' },
  ];
  const relabeled = relabelShuffledOptions('pilihan_ganda', shuffled);
  assert.deepEqual(
    relabeled.map((o) => `${o.label}:${o.id}:${o.option_text}`),
    [
      'A:opt-d:Jakarta',
      'B:opt-a:Bandung',
      'C:opt-e:Surabaya',
      'D:opt-b:Medan',
      'E:opt-c:Semarang',
    ],
  );
  // benar_salah keeps original labels
  const tf = [
    { id: 'o1', label: 'Benar', option_text: 'Benar' },
    { id: 'o2', label: 'Salah', option_text: 'Salah' },
  ];
  assert.deepEqual(relabelShuffledOptions('benar_salah', tf), tf);
});

test('deduplicateMatchChoices removes duplicate and empty match targets while trimming whitespace', () => {
  const deduped = deduplicateMatchChoices([
    'Mamalia',
    'Unggas',
    ' Mamalia ',
    '',
    '   ',
    'Reptil',
    'Unggas',
    null,
    undefined,
  ]);
  assert.deepEqual(deduped, ['Mamalia', 'Unggas', 'Reptil']);

  // Grading a menjodohkan question where two prompts share the exact same target ("Mamalia")
  const sharedTargetQuestion: Question = {
    id: 'q-match-shared',
    bank_id: 'b1',
    question_type: 'menjodohkan',
    prompt: 'Kelompokkan hewan berikut:',
    options: [
      { id: 'm1', question_id: 'q-match-shared', label: 'Kucing', option_text: 'Kucing', match_target: 'Mamalia ', is_correct: true, order_index: 0 },
      { id: 'm2', question_id: 'q-match-shared', label: 'Sapi', option_text: 'Sapi', match_target: 'Mamalia', is_correct: true, order_index: 1 },
      { id: 'm3', question_id: 'q-match-shared', label: 'Elang', option_text: 'Elang', match_target: 'Unggas', is_correct: true, order_index: 2 },
    ],
    weight: 30,
    explanation: '',
    difficulty: 'mudah',
    order_index: 0,
    created_at: now,
    updated_at: now,
  };
  const graded = gradeQuestion(sharedTargetQuestion, {
    m1: 'Mamalia',
    m2: 'Mamalia',
    m3: 'Unggas',
  });
  assert.equal(graded.is_correct, true);
  assert.equal(graded.points_earned, 30);
});



