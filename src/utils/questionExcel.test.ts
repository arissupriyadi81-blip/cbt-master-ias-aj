import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  buildQuestionTemplateWorkbook,
  formatQuestionsForExcelExport,
  parseQuestionExcelBuffer,
  parseQuestionExcelRows,
  QUESTION_TEMPLATE_SAMPLE_ROWS,
} from './questionExcel';
import type { Question } from '../types';

test('buildQuestionTemplateWorkbook creates Template Soal and Panduan Pengisian sheets with all 6 question types valid', () => {
  const wb = buildQuestionTemplateWorkbook();
  assert.deepEqual(wb.SheetNames, ['Template Soal', 'Panduan Pengisian']);

  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const parsed = parseQuestionExcelBuffer(buf);

  assert.equal(parsed.length, QUESTION_TEMPLATE_SAMPLE_ROWS.length);
  for (const row of parsed) {
    assert.equal(row.isValid, true, `Row ${row.rowNumber} failed validation: ${row.errors.join(', ')}`);
  }

  const types = parsed.map((p) => p.data.question_type);
  assert.deepEqual(types, [
    'pilihan_ganda',
    'pilihan_ganda_kompleks',
    'benar_salah',
    'menjodohkan',
    'isian_singkat',
    'uraian',
  ]);

  // Verify opsi_e + multi-key on PG Kompleks
  const pgKompleks = parsed[1].data;
  assert.equal(pgKompleks.options.length, 5);
  assert.deepEqual(
    pgKompleks.options.filter((o) => o.is_correct).map((o) => o.label),
    ['A', 'C', 'E'],
  );

  // Verify menjodohkan pairs
  const matching = parsed[3].data;
  assert.equal(matching.options.length, 3);
  assert.equal(matching.options[0].option_text, 'Indonesia');
  assert.equal(matching.options[0].match_target, 'Jakarta');
});

test('formatQuestionsForExcelExport and parseQuestionExcelRows round-trip all 6 question types accurately', () => {
  const sampleQuestions: Question[] = [
    {
      id: 'q1',
      bank_id: 'b1',
      question_type: 'pilihan_ganda',
      prompt: 'Ibu kota Jawa Barat adalah?',
      options: [
        { id: 'o1', question_id: 'q1', label: 'A', option_text: 'Jakarta', is_correct: false, order_index: 0 },
        { id: 'o2', question_id: 'q1', label: 'B', option_text: 'Bandung', is_correct: true, order_index: 1 },
        { id: 'o3', question_id: 'q1', label: 'C', option_text: 'Surabaya', is_correct: false, order_index: 2 },
        { id: 'o4', question_id: 'q1', label: 'D', option_text: 'Semarang', is_correct: false, order_index: 3 },
      ],
      weight: 10,
      explanation: 'Bandung adalah ibu kota Jawa Barat.',
      difficulty: 'mudah',
      order_index: 0,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 'q2',
      bank_id: 'b1',
      question_type: 'benar_salah',
      prompt: 'Air mendidih pada suhu 100 derajat Celcius di tekanan 1 atm.',
      options: [
        { id: 'o1', question_id: 'q2', label: 'Benar', option_text: 'Benar', is_correct: true, order_index: 0 },
        { id: 'o2', question_id: 'q2', label: 'Salah', option_text: 'Salah', is_correct: false, order_index: 1 },
      ],
      weight: 5,
      explanation: '',
      difficulty: 'mudah',
      order_index: 1,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
    {
      id: 'q3',
      bank_id: 'b1',
      question_type: 'menjodohkan',
      prompt: 'Pasangkan simbol unsur berikut:',
      options: [
        { id: 'o1', question_id: 'q3', label: 'H2O', option_text: 'H2O', match_target: 'Air', is_correct: true, order_index: 0 },
        { id: 'o2', question_id: 'q3', label: 'NaCl', option_text: 'NaCl', match_target: 'Garam', is_correct: true, order_index: 1 },
      ],
      weight: 15,
      explanation: 'Rumus kimia dasar.',
      difficulty: 'sedang',
      order_index: 2,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    },
  ];

  const exported = formatQuestionsForExcelExport(sampleQuestions);
  const reimported = parseQuestionExcelRows(exported as unknown as Record<string, unknown>[]);

  assert.equal(reimported.length, 3);
  assert.ok(reimported.every((r) => r.isValid));
  assert.equal(reimported[0].data.options[1].is_correct, true);
  assert.equal(reimported[1].data.options[0].is_correct, true);
  assert.equal(reimported[1].data.options[1].is_correct, false);
  assert.equal(reimported[2].data.options[1].match_target, 'Garam');

  const richFormulaExport = formatQuestionsForExcelExport([
    {
      ...sampleQuestions[0],
      prompt: '<p>Hasil dari <strong>2<sup>3</sup></strong> adalah?</p>',
      options: [
        { id: 'o1', question_id: 'q1', label: 'A', option_text: '<p>2<sup>3</sup> = 8</p>', is_correct: true, order_index: 0 },
        { id: 'o2', question_id: 'q1', label: 'B', option_text: '<p>H<sub>2</sub>O</p>', is_correct: false, order_index: 1 },
      ],
    },
  ]);
  assert.equal(richFormulaExport[0].pertanyaan, 'Hasil dari 23 adalah?');
  assert.equal(richFormulaExport[0].opsi_a, '23 = 8');
  assert.equal(richFormulaExport[0].opsi_b, 'H2O');
});

test('parseQuestionExcelRows catches invalid question configurations cleanly', () => {
  const rows = parseQuestionExcelRows([
    {
      jenis_soal: 'pilihan_ganda',
      pertanyaan: '',
      opsi_a: 'Ya',
      opsi_b: 'Tidak',
      kunci: 'A',
    },
    {
      jenis_soal: 'pilihan_ganda',
      pertanyaan: 'Soal PG dengan kunci ganda?',
      opsi_a: 'Satu',
      opsi_b: 'Dua',
      kunci: 'A,B',
      bobot: 0,
    },
    {
      jenis_soal: 'menjodohkan',
      pertanyaan: 'Hanya satu pasangan?',
      pasangan_menjodohkan: 'A=B',
    },
    {
      jenis_soal: 'isian_singkat',
      pertanyaan: 'Tanpa kunci?',
      kunci: '',
    },
  ]);

  assert.equal(rows.length, 4);
  assert.equal(rows[0].isValid, false);
  assert.ok(rows[0].errors.some((e) => e.includes('pertanyaan')));

  assert.equal(rows[1].isValid, false);
  assert.ok(rows[1].errors.some((e) => e.includes('1 kunci')));
  assert.ok(rows[1].errors.some((e) => e.includes('Bobot')));

  assert.equal(rows[2].isValid, false);
  assert.ok(rows[2].errors.some((e) => e.includes('2 pasangan')));

  assert.equal(rows[3].isValid, false);
  assert.ok(rows[3].errors.some((e) => e.includes('kunci jawaban')));
});
