import test from 'node:test';
import assert from 'node:assert/strict';
import type { Question, ScheduleRecapParticipantRow, SessionReviewData, SessionReviewItem } from '../types';
import {
  buildSessionReviewFromScheduleRecap,
  computeScheduleOptionDistributions,
  computeSessionReviewSummary,
  formatCompactRecapAnswer,
  formatCorrectKeyText,
  formatParticipantAnswerText,
  sanitizeReviewForParticipant,
} from './examReview';

const baseItems: SessionReviewItem[] = [
  {
    question_id: 'q1',
    number: 1,
    question_type: 'pilihan_ganda',
    prompt: '<p>Ibu kota Indonesia?</p>',
    weight: 10,
    options: [
      { id: 'o1', label: 'A', option_text: 'Jakarta', is_correct: true },
      { id: 'o2', label: 'B', option_text: 'Bandung', is_correct: false },
    ],
    answer_value: 'o1',
    is_flagged: false,
    is_correct: true,
    points_earned: 10,
    explanation: 'Jakarta adalah ibu kota.',
  },
  {
    question_id: 'q2',
    number: 2,
    question_type: 'uraian',
    prompt: '<p>Jelaskan fotosintesis</p>',
    weight: 20,
    options: [],
    answer_value: '<p>Proses tumbuhan membuat <b>makanan</b></p>',
    is_flagged: false,
    is_correct: null,
    points_earned: 0,
    correct_answer: 'klorofil|cahaya',
    explanation: 'Pembahasan uraian',
  },
  {
    question_id: 'q3',
    number: 3,
    question_type: 'isian_singkat',
    prompt: '<p>2 + 2 = ?</p>',
    weight: 10,
    options: [],
    answer_value: '5',
    is_flagged: false,
    is_correct: false,
    points_earned: 0,
    correct_answer: '4',
    explanation: '2 ditambah 2 sama dengan 4',
  },
];

test('computeSessionReviewSummary calculates counts, accuracy, and breakdown by type', () => {
  const summary = computeSessionReviewSummary(baseItems);
  assert.equal(summary.totalQuestions, 3);
  assert.equal(summary.answeredCount, 3);
  assert.equal(summary.unansweredCount, 0);
  assert.equal(summary.correctCount, 1);
  assert.equal(summary.incorrectCount, 1);
  assert.equal(summary.manualCount, 1);
  assert.equal(summary.totalPoints, 10);
  assert.equal(summary.maxPoints, 40);
  assert.equal(summary.accuracyPercent, 25);
  assert.equal(summary.byType.length, 3);
});

test('formatParticipantAnswerText and formatCorrectKeyText render readable outputs across types', () => {
  assert.equal(formatParticipantAnswerText(baseItems[0]), 'A. Jakarta');
  assert.equal(formatCorrectKeyText(baseItems[0]), 'A. Jakarta');
  assert.equal(
    formatParticipantAnswerText(baseItems[1]),
    'Proses tumbuhan membuat makanan',
  );
  assert.equal(formatCorrectKeyText(baseItems[1]), 'klorofil / cahaya');

  const formulaItem: SessionReviewItem = {
    question_id: 'q-chem',
    number: 4,
    question_type: 'pilihan_ganda',
    prompt: '<p>Rumus kimia air adalah...</p>',
    weight: 10,
    options: [
      { id: 'oc1', label: 'A', option_text: '<p>H<sub>2</sub>O</p>', is_correct: true },
      { id: 'oc2', label: 'B', option_text: '<p>CO<sub>2</sub></p>', is_correct: false },
    ],
    answer_value: 'oc1',
    is_flagged: false,
    is_correct: true,
    points_earned: 10,
  };
  assert.equal(formatParticipantAnswerText(formulaItem), 'A. H2O');
  assert.equal(formatCorrectKeyText(formulaItem), 'A. H2O');
});

test('sanitizeReviewForParticipant hides results when show_results=false and hides keys when show_explanation=false', () => {
  const now = '2026-12-09T00:00:00.000Z';
  const makeReview = (showResults: boolean, showExplanation: boolean): SessionReviewData => ({
    session: {
      id: 'ses-1',
      schedule_id: 'sch-1',
      participant_id: 'p-1',
      attempt_number: 1,
      status: 'selesai',
      started_at: now,
      last_active_at: now,
      finished_at: now,
      violation_count: 0,
      connection_status: 'online',
      question_order: ['q1', 'q2', 'q3'],
      created_at: now,
      updated_at: now,
    },
    result: {
      id: 'res-1',
      session_id: 'ses-1',
      schedule_id: 'sch-1',
      participant_id: 'p-1',
      score: 10,
      max_score: 40,
      percentage: 25,
      kkm: 75,
      is_passed: false,
      started_at: now,
      finished_at: now,
      duration_seconds: 120,
      created_at: now,
      updated_at: now,
    },
    participant: {
      id: 'p-1',
      full_name: 'Siswa 1',
      participant_code: 'SD-01',
      unit: 'SD',
      class_name: '6A',
      category: 'Siswa',
      username: 'siswa1',
      is_active: true,
      has_password: true,
      created_at: now,
      updated_at: now,
    },
    schedule: {
      id: 'sch-1',
      name: 'UTS',
      bank_id: 'b-1',
      exam_type: 'UTS',
      unit: 'SD',
      target_classes: [],
      academic_year_id: 'ay-1',
      semester_id: 'sem-1',
      exam_date: '2026-12-09',
      start_time: '07:30',
      end_time: '09:00',
      duration_minutes: 60,
      status: 'berlangsung',
      require_token: true,
      shuffle_questions: true,
      shuffle_options: true,
      show_results: showResults,
      show_explanation: showExplanation,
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
      created_by: 'u-1',
      created_at: now,
      updated_at: now,
    },
    bank: {
      id: 'b-1',
      code: 'B1',
      name: 'Matematika',
      exam_title: 'UTS',
      description: '',
      unit: 'SD',
      subject: 'Matematika',
      class_name: '6A',
      academic_year_id: 'ay-1',
      semester_id: 'sem-1',
      kkm: 75,
      status: 'aktif',
      created_by: 'u-1',
      created_at: now,
      updated_at: now,
    },
    can_show_explanation: true,
    items: baseItems,
  });

  assert.throws(() => sanitizeReviewForParticipant(makeReview(false, false)));

  const sanitizedNoExpl = sanitizeReviewForParticipant(makeReview(true, false));
  assert.equal(sanitizedNoExpl.can_show_explanation, false);
  assert.equal(sanitizedNoExpl.items[0].explanation, undefined);
  assert.equal(sanitizedNoExpl.items[0].options[0].is_correct, undefined);
  assert.equal(sanitizedNoExpl.items[1].correct_answer, undefined);

  const sanitizedWithExpl = sanitizeReviewForParticipant(makeReview(true, true));
  assert.equal(sanitizedWithExpl.can_show_explanation, true);
  assert.equal(sanitizedWithExpl.items[0].explanation, 'Jakarta adalah ibu kota.');
  assert.equal(sanitizedWithExpl.items[0].options[0].is_correct, true);
  assert.equal(sanitizedWithExpl.items[1].correct_answer, 'klorofil|cahaya');
});

test('computeScheduleOptionDistributions, formatCompactRecapAnswer, and buildSessionReviewFromScheduleRecap work accurately', () => {
  const now = '2026-12-10T00:00:00.000Z';
  const questions: Question[] = [
    {
      id: 'q1',
      bank_id: 'b1',
      question_type: 'pilihan_ganda',
      prompt: '<p>2 + 2 = ?</p>',
      options: [
        { id: 'o1', question_id: 'q1', label: 'A', option_text: '3', is_correct: false, order_index: 0 },
        { id: 'o2', question_id: 'q1', label: 'B', option_text: '4', is_correct: true, order_index: 1 },
      ],
      weight: 10,
      explanation: '2 + 2 = 4',
      difficulty: 'mudah',
      order_index: 0,
      created_at: now,
      updated_at: now,
    },
    {
      id: 'q2',
      bank_id: 'b1',
      question_type: 'menjodohkan',
      prompt: '<p>Jodohkan:</p>',
      options: [
        { id: 'm1', question_id: 'q2', label: 'Kucing', option_text: 'Kucing', match_target: 'Mamalia', is_correct: true, order_index: 0 },
        { id: 'm2', question_id: 'q2', label: 'Sapi', option_text: 'Sapi', match_target: 'Mamalia', is_correct: true, order_index: 1 },
      ],
      weight: 10,
      explanation: '',
      difficulty: 'sedang',
      order_index: 1,
      created_at: now,
      updated_at: now,
    },
  ];

  const participantRow = (id: string, name: string, q1Ans: string | null, matchAns: Record<string, string> | null): ScheduleRecapParticipantRow => ({
    participant: {
      id,
      full_name: name,
      participant_code: `SD-${id}`,
      unit: 'SD',
      class_name: '6A',
      category: 'Siswa',
      username: `user_${id}`,
      is_active: true,
      has_password: true,
      created_at: now,
      updated_at: now,
    },
    session: {
      id: `ses-${id}`,
      schedule_id: 'sch-1',
      participant_id: id,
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
      id: `res-${id}`,
      session_id: `ses-${id}`,
      schedule_id: 'sch-1',
      participant_id: id,
      score: q1Ans === 'o2' ? 20 : 10,
      max_score: 20,
      percentage: q1Ans === 'o2' ? 100 : 50,
      kkm: 75,
      is_passed: q1Ans === 'o2',
      started_at: now,
      finished_at: now,
      duration_seconds: 120,
      created_at: now,
      updated_at: now,
    },
    answers: [
      { question_id: 'q1', answer_value: q1Ans, is_flagged: false, is_correct: q1Ans === 'o2', points_earned: q1Ans === 'o2' ? 10 : 0 },
      { question_id: 'q2', answer_value: matchAns, is_flagged: false, is_correct: Boolean(matchAns), points_earned: matchAns ? 10 : 0 },
    ],
  });

  const rows = [
    participantRow('1', 'Ahmad', 'o2', { m1: 'Mamalia', m2: 'Mamalia' }),
    participantRow('2', 'Budi', 'o1', { m1: 'Mamalia', m2: 'Reptil' }),
    participantRow('3', 'Citra', null, null),
  ];

  assert.equal(formatCompactRecapAnswer(questions[0], rows[0].answers[0]), 'B');
  assert.equal(formatCompactRecapAnswer(questions[0], rows[2].answers[0]), '-');
  assert.equal(formatCompactRecapAnswer(questions[1], rows[0].answers[1]), '2/2');
  assert.equal(formatCompactRecapAnswer(questions[1], rows[1].answers[1]), '1/2');

  const dists = computeScheduleOptionDistributions(questions, rows);
  assert.equal(dists.length, 2);
  assert.equal(dists[0].blank_count, 1);
  assert.equal(dists[0].entries[0].count, 1); // A
  assert.equal(dists[0].entries[1].count, 1); // B
  assert.equal(dists[0].entries[1].is_correct, true);

  const built = buildSessionReviewFromScheduleRecap(
    {
      schedule: {
        id: 'sch-1', name: 'PAS IPA', bank_id: 'b1', exam_type: 'PAS', unit: 'SD', target_classes: [],
        academic_year_id: 'ay1', semester_id: 's1', exam_date: '2026-12-10', start_time: '08:00', end_time: '09:00',
        duration_minutes: 60, status: 'berlangsung', require_token: false, shuffle_questions: false, shuffle_options: false,
        show_results: true, show_explanation: true, max_attempts: 1, auto_save: true, kkm_override: null, allow_navigation_jump: true,
        anti_cheat: { detect_tab_switch: true, detect_focus_loss: true, block_copy_paste: true, block_right_click: true, require_fullscreen: false, detect_fullscreen_exit: true, max_violations: 3 },
        created_by: 'u1', created_at: now, updated_at: now,
      },
      bank: {
        id: 'b1', code: 'BS-1', name: 'Bank IPA', exam_title: 'PAS IPA', description: '', unit: 'SD',
        subject: 'IPA', class_name: '6A', academic_year_id: 'ay1', semester_id: 's1', kkm: 75, status: 'aktif',
        created_by: 'u1', created_at: now, updated_at: now,
      },
      questions,
    },
    rows[0],
  );
  assert.equal(built.items.length, 2);
  assert.equal(built.items[0].is_correct, true);
  assert.equal(built.can_show_explanation, true);
});

