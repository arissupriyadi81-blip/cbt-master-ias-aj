import * as XLSX from 'xlsx';
import { stripRichTextToPlain } from './richText';
import type {
  DifficultyLevel,
  Question,
  QuestionBank,
  QuestionOption,
  QuestionType,
} from '../types';

export interface ImportedQuestionPayload {
  question_type: QuestionType;
  prompt: string;
  media_url?: string;
  options: QuestionOption[];
  correct_answer?: string;
  weight: number;
  difficulty: DifficultyLevel;
  explanation: string;
}

export interface ValidatedImportQuestionRow {
  rowNumber: number;
  isValid: boolean;
  errors: string[];
  data: ImportedQuestionPayload;
}

export interface QuestionExcelExportRow {
  no: number;
  jenis_soal: QuestionType;
  pertanyaan: string;
  opsi_a: string;
  opsi_b: string;
  opsi_c: string;
  opsi_d: string;
  opsi_e: string;
  kunci: string;
  pasangan_menjodohkan: string;
  bobot: number;
  tingkat_kesulitan: DifficultyLevel;
  pembahasan: string;
  url_media: string;
}

function normalizeHeaderKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function normalizeRawRow(raw: Record<string, unknown>): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    normalized[normalizeHeaderKey(key)] = String(value ?? '').trim();
  }
  return normalized;
}

export function normalizeQuestionType(rawType: string): QuestionType | null {
  const cleaned = rawType
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');

  switch (cleaned) {
    case '':
    case 'pilihan_ganda':
    case 'pg':
      return 'pilihan_ganda';
    case 'pilihan_ganda_kompleks':
    case 'pg_kompleks':
    case 'kompleks':
      return 'pilihan_ganda_kompleks';
    case 'benar_salah':
    case 'bs':
    case 'true_false':
      return 'benar_salah';
    case 'menjodohkan':
    case 'jodohkan':
    case 'matching':
      return 'menjodohkan';
    case 'isian_singkat':
    case 'isian':
    case 'short_answer':
      return 'isian_singkat';
    case 'uraian':
    case 'esai':
    case 'essay':
      return 'uraian';
    default:
      return null;
  }
}

export function normalizeDifficulty(rawDiff: string): DifficultyLevel | null {
  const cleaned = rawDiff.trim().toLowerCase();
  if (!cleaned || cleaned === 'sedang' || cleaned === 'medium') return 'sedang';
  if (cleaned === 'mudah' || cleaned === 'easy') return 'mudah';
  if (cleaned === 'sulit' || cleaned === 'susah' || cleaned === 'hard') return 'sulit';
  return null;
}

function parseMatchingPairs(rawPairsText: string, fallbackOptions: string[]): QuestionOption[] {
  const rawSegments = rawPairsText
    ? rawPairsText
        .split(/\r?\n|\||;/)
        .map((part) => part.trim())
        .filter(Boolean)
    : fallbackOptions.filter((text) => /=|->|→/.test(text));

  const pairs: QuestionOption[] = [];
  rawSegments.forEach((segment, idx) => {
    const match = segment.split(/\s*(?:->|→|=)\s*/);
    if (match.length >= 2) {
      const left = match[0].trim();
      const right = match.slice(1).join('=').trim();
      if (left && right) {
        pairs.push({
          id: `opt-${idx}`,
          question_id: '',
          label: left,
          option_text: left,
          match_target: right,
          is_correct: true,
          order_index: idx,
        });
      }
    }
  });
  return pairs;
}

export function parseQuestionExcelRows(
  rawRows: Record<string, unknown>[],
): ValidatedImportQuestionRow[] {
  const results: ValidatedImportQuestionRow[] = [];

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const r = normalizeRawRow(raw);

    const prompt = r.pertanyaan || r.soal || r.prompt || '';
    const hasAnyContent = Object.values(r).some((v) => v !== '');
    if (!hasAnyContent) {
      return;
    }

    const errors: string[] = [];
    const parsedType = normalizeQuestionType(r.jenis_soal || r.tipe_soal || r.tipe || '');
    const questionType: QuestionType = parsedType || 'pilihan_ganda';
    if (!parsedType) {
      errors.push(`Jenis soal '${r.jenis_soal}' tidak dikenal`);
    }

    if (!prompt) {
      errors.push('Kolom pertanyaan wajib diisi');
    }

    const parsedDifficulty = normalizeDifficulty(r.tingkat_kesulitan || r.kesulitan || '');
    const difficulty: DifficultyLevel = parsedDifficulty || 'sedang';
    if (!parsedDifficulty) {
      errors.push(`Tingkat kesulitan '${r.tingkat_kesulitan}' harus mudah, sedang, atau sulit`);
    }

    const rawWeight = r.bobot || '10';
    const weight = Number(rawWeight);
    if (!Number.isFinite(weight) || weight <= 0) {
      errors.push('Bobot harus berupa angka lebih dari 0');
    }

    const mediaUrl = r.url_media || r.media_url || r.gambar || '';
    const explanation = r.pembahasan || r.penjelasan || '';
    const kunciRaw = r.kunci || r.kunci_jawaban || r.jawaban || '';
    const rawPairText = r.pasangan_menjodohkan || r.pasangan || '';

    const optionTexts: Array<{ label: string; text: string }> = [
      { label: 'A', text: r.opsi_a || r.a || '' },
      { label: 'B', text: r.opsi_b || r.b || '' },
      { label: 'C', text: r.opsi_c || r.c || '' },
      { label: 'D', text: r.opsi_d || r.d || '' },
      { label: 'E', text: r.opsi_e || r.e || '' },
    ];

    let options: QuestionOption[] = [];
    let correctAnswer: string | undefined = undefined;

    if (questionType === 'pilihan_ganda' || questionType === 'pilihan_ganda_kompleks') {
      const filled = optionTexts.filter((o) => o.text !== '');
      const keyTokens = kunciRaw
        .split(/[,;|/\s]+/)
        .map((token) => token.trim().toUpperCase())
        .filter(Boolean);

      options = filled.map((o, oIdx) => ({
        id: `opt-${oIdx}`,
        question_id: '',
        label: o.label,
        option_text: o.text,
        is_correct: keyTokens.includes(o.label),
        order_index: oIdx,
      }));

      if (options.length < 2) {
        errors.push('Minimal harus ada 2 opsi jawaban (misalnya opsi_a dan opsi_b)');
      }
      const correctCount = options.filter((o) => o.is_correct).length;
      if (correctCount === 0) {
        errors.push('Kunci jawaban belum valid atau tidak cocok dengan opsi yang tersedia');
      }
      if (questionType === 'pilihan_ganda' && correctCount > 1) {
        errors.push('Pilihan ganda biasa hanya boleh memiliki 1 kunci jawaban');
      }
    } else if (questionType === 'benar_salah') {
      const normalizedKey = kunciRaw.trim().toLowerCase();
      let trueIsCorrect: boolean | null = null;
      if (['a', 'benar', 'true', 'b', 'ya', '1'].includes(normalizedKey)) {
        // Distinguish 'b' as Benar vs 'B' option B: if user wrote 'B' uppercase and opsi_b = Salah, check explicitly
        if (kunciRaw.trim() === 'B' && (r.opsi_b.toLowerCase() === 'salah' || !r.opsi_b)) {
          trueIsCorrect = false;
        } else {
          trueIsCorrect = true;
        }
      } else if (['salah', 'false', 's', 'tidak', '0'].includes(normalizedKey)) {
        trueIsCorrect = false;
      }

      if (trueIsCorrect === null) {
        errors.push("Kunci Benar/Salah harus diisi 'Benar' atau 'Salah' (atau A/B)");
        trueIsCorrect = true;
      }

      options = [
        {
          id: 'opt-0',
          question_id: '',
          label: 'Benar',
          option_text: r.opsi_a || 'Benar',
          is_correct: trueIsCorrect,
          order_index: 0,
        },
        {
          id: 'opt-1',
          question_id: '',
          label: 'Salah',
          option_text: r.opsi_b || 'Salah',
          is_correct: !trueIsCorrect,
          order_index: 1,
        },
      ];
    } else if (questionType === 'menjodohkan') {
      options = parseMatchingPairs(
        rawPairText,
        optionTexts.map((o) => o.text),
      );
      if (options.length < 2) {
        errors.push(
          "Menjodohkan minimal butuh 2 pasangan pada kolom pasangan_menjodohkan (format: Kiri=Kanan | Kiri2=Kanan2)",
        );
      }
    } else if (questionType === 'isian_singkat') {
      if (!kunciRaw) {
        errors.push('Isian singkat wajib memiliki kunci jawaban');
      } else {
        correctAnswer = kunciRaw;
      }
    } else if (questionType === 'uraian') {
      correctAnswer = kunciRaw || undefined;
    }

    results.push({
      rowNumber,
      isValid: errors.length === 0,
      errors,
      data: {
        question_type: questionType,
        prompt,
        media_url: mediaUrl || undefined,
        options,
        correct_answer: correctAnswer,
        weight: Number.isFinite(weight) && weight > 0 ? weight : 10,
        difficulty,
        explanation,
      },
    });
  });

  return results;
}

export function formatQuestionsForExcelExport(questions: Question[]): QuestionExcelExportRow[] {
  return questions.map((q, idx) => {
    const optByLabel = (label: string) =>
      stripRichTextToPlain(
        q.options.find((o) => o.label.toUpperCase() === label)?.option_text || '',
      );

    const opsiA =
      q.question_type === 'benar_salah'
        ? stripRichTextToPlain(q.options[0]?.option_text || 'Benar')
        : q.question_type === 'menjodohkan'
          ? ''
          : optByLabel('A') || stripRichTextToPlain(q.options[0]?.option_text || '');
    const opsiB =
      q.question_type === 'benar_salah'
        ? stripRichTextToPlain(q.options[1]?.option_text || 'Salah')
        : q.question_type === 'menjodohkan'
          ? ''
          : optByLabel('B') || stripRichTextToPlain(q.options[1]?.option_text || '');
    const opsiC =
      q.question_type === 'pilihan_ganda' || q.question_type === 'pilihan_ganda_kompleks'
        ? optByLabel('C') || stripRichTextToPlain(q.options[2]?.option_text || '')
        : '';
    const opsiD =
      q.question_type === 'pilihan_ganda' || q.question_type === 'pilihan_ganda_kompleks'
        ? optByLabel('D') || stripRichTextToPlain(q.options[3]?.option_text || '')
        : '';
    const opsiE =
      q.question_type === 'pilihan_ganda' || q.question_type === 'pilihan_ganda_kompleks'
        ? optByLabel('E') || stripRichTextToPlain(q.options[4]?.option_text || '')
        : '';

    let kunci = '';
    if (typeof q.correct_answer === 'string' && q.correct_answer) {
      kunci = q.correct_answer;
    } else if (q.question_type === 'benar_salah') {
      const correctOpt = q.options.find((o) => o.is_correct);
      kunci = correctOpt?.label || stripRichTextToPlain(correctOpt?.option_text) || 'Benar';
    } else if (q.question_type === 'pilihan_ganda' || q.question_type === 'pilihan_ganda_kompleks') {
      kunci = q.options
        .filter((o) => o.is_correct)
        .map((o) => o.label)
        .join(',');
    }

    const pasangan =
      q.question_type === 'menjodohkan'
        ? q.options
            .map(
              (o) =>
                `${stripRichTextToPlain(o.option_text)}=${stripRichTextToPlain(o.match_target || '')}`,
            )
            .filter((s) => s !== '=')
            .join(' | ')
        : '';

    return {
      no: idx + 1,
      jenis_soal: q.question_type,
      pertanyaan: stripRichTextToPlain(q.prompt),
      opsi_a: opsiA,
      opsi_b: opsiB,
      opsi_c: opsiC,
      opsi_d: opsiD,
      opsi_e: opsiE,
      kunci,
      pasangan_menjodohkan: pasangan,
      bobot: q.weight,
      tingkat_kesulitan: q.difficulty,
      pembahasan: stripRichTextToPlain(q.explanation || ''),
      url_media: q.media_url || '',
    };
  });
}

export const QUESTION_TEMPLATE_SAMPLE_ROWS: QuestionExcelExportRow[] = [
  {
    no: 1,
    jenis_soal: 'pilihan_ganda',
    pertanyaan: 'Hasil dari 24 x 5 adalah ...',
    opsi_a: '100',
    opsi_b: '110',
    opsi_c: '120',
    opsi_d: '125',
    opsi_e: '130',
    kunci: 'C',
    pasangan_menjodohkan: '',
    bobot: 10,
    tingkat_kesulitan: 'mudah',
    pembahasan: '24 x 5 = 120',
    url_media: '',
  },
  {
    no: 2,
    jenis_soal: 'pilihan_ganda_kompleks',
    pertanyaan: 'Pilih bilangan prima di antara opsi berikut (jawaban boleh lebih dari satu):',
    opsi_a: '2',
    opsi_b: '4',
    opsi_c: '5',
    opsi_d: '9',
    opsi_e: '11',
    kunci: 'A,C,E',
    pasangan_menjodohkan: '',
    bobot: 15,
    tingkat_kesulitan: 'sedang',
    pembahasan: 'Bilangan prima pada pilihan adalah 2, 5, dan 11.',
    url_media: '',
  },
  {
    no: 3,
    jenis_soal: 'benar_salah',
    pertanyaan: 'Matahari terbit dari arah barat.',
    opsi_a: 'Benar',
    opsi_b: 'Salah',
    opsi_c: '',
    opsi_d: '',
    opsi_e: '',
    kunci: 'Salah',
    pasangan_menjodohkan: '',
    bobot: 5,
    tingkat_kesulitan: 'mudah',
    pembahasan: 'Matahari terbit dari timur dan terbenam di barat.',
    url_media: '',
  },
  {
    no: 4,
    jenis_soal: 'menjodohkan',
    pertanyaan: 'Jodohkan negara di sebelah kiri dengan ibu kotanya:',
    opsi_a: '',
    opsi_b: '',
    opsi_c: '',
    opsi_d: '',
    opsi_e: '',
    kunci: '',
    pasangan_menjodohkan: 'Indonesia=Jakarta | Jepang=Tokyo | Malaysia=Kuala Lumpur',
    bobot: 15,
    tingkat_kesulitan: 'sedang',
    pembahasan: 'Jakarta ibu kota Indonesia, Tokyo ibu kota Jepang, Kuala Lumpur ibu kota Malaysia.',
    url_media: '',
  },
  {
    no: 5,
    jenis_soal: 'isian_singkat',
    pertanyaan: 'Siapakah proklamator kemerdekaan sekaligus Presiden pertama Republik Indonesia?',
    opsi_a: '',
    opsi_b: '',
    opsi_c: '',
    opsi_d: '',
    opsi_e: '',
    kunci: 'Soekarno|Ir. Soekarno',
    pasangan_menjodohkan: '',
    bobot: 10,
    tingkat_kesulitan: 'mudah',
    pembahasan: 'Ir. Soekarno adalah Presiden pertama Republik Indonesia.',
    url_media: '',
  },
  {
    no: 6,
    jenis_soal: 'uraian',
    pertanyaan: 'Jelaskan secara singkat perbedaan sel hewan dan sel tumbuhan!',
    opsi_a: '',
    opsi_b: '',
    opsi_c: '',
    opsi_d: '',
    opsi_e: '',
    kunci: 'dinding sel|kloroplas|vakuola',
    pasangan_menjodohkan: '',
    bobot: 20,
    tingkat_kesulitan: 'sulit',
    pembahasan: 'Sel tumbuhan memiliki dinding sel dan kloroplas, sedangkan sel hewan tidak.',
    url_media: '',
  },
];

export function buildQuestionTemplateWorkbook(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();

  const templateWs = XLSX.utils.json_to_sheet(QUESTION_TEMPLATE_SAMPLE_ROWS);
  templateWs['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 48 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 22 },
    { wch: 45 },
    { wch: 8 },
    { wch: 18 },
    { wch: 36 },
    { wch: 26 },
  ];
  XLSX.utils.book_append_sheet(wb, templateWs, 'Template Soal');

  const guideRows = [
    {
      Kolom: 'jenis_soal',
      Wajib: 'Ya',
      Keterangan:
        'Isi dengan: pilihan_ganda, pilihan_ganda_kompleks, benar_salah, menjodohkan, isian_singkat, atau uraian.',
    },
    {
      Kolom: 'pertanyaan',
      Wajib: 'Ya',
      Keterangan: 'Teks soal atau instruksi pertanyaan yang akan ditampilkan kepada peserta.',
    },
    {
      Kolom: 'opsi_a s/d opsi_e',
      Wajib: 'Untuk PG / PG Kompleks',
      Keterangan:
        'Pilihan jawaban A sampai E. Untuk benar_salah cukup isi opsi_a = Benar dan opsi_b = Salah.',
    },
    {
      Kolom: 'kunci',
      Wajib: 'Kecuali menjodohkan & uraian opsional',
      Keterangan:
        'PG: huruf tunggal (mis. C). PG Kompleks: pisahkan koma (mis. A,C,E). Benar/Salah: Benar atau Salah. Isian Singkat / Uraian: pisahkan variasi/kata kunci dengan | (mis. Soekarno|Ir. Soekarno).',
    },
    {
      Kolom: 'pasangan_menjodohkan',
      Wajib: 'Khusus jenis menjodohkan',
      Keterangan:
        'Format: Pernyataan1=Pasangan1 | Pernyataan2=Pasangan2 (minimal 2 pasangan, pisahkan pasangan dengan tanda |).',
    },
    {
      Kolom: 'bobot',
      Wajib: 'Ya (default 10)',
      Keterangan: 'Nilai bobot soal berupa angka positif (contoh: 10).',
    },
    {
      Kolom: 'tingkat_kesulitan',
      Wajib: 'Opsional (default sedang)',
      Keterangan: 'Isi dengan: mudah, sedang, atau sulit.',
    },
    {
      Kolom: 'pembahasan',
      Wajib: 'Opsional',
      Keterangan: 'Penjelasan jawaban yang ditampilkan saat mode review pembahasan diaktifkan.',
    },
    {
      Kolom: 'url_media',
      Wajib: 'Opsional',
      Keterangan: 'URL gambar pendukung soal (https://...).',
    },
  ];

  const guideWs = XLSX.utils.json_to_sheet(guideRows);
  guideWs['!cols'] = [{ wch: 24 }, { wch: 28 }, { wch: 80 }];
  XLSX.utils.book_append_sheet(wb, guideWs, 'Panduan Pengisian');

  return wb;
}

export function downloadQuestionTemplateExcel(filename = 'Template_Soal_AlJannah.xlsx'): void {
  const wb = buildQuestionTemplateWorkbook();
  XLSX.writeFile(wb, filename);
}

export function exportQuestionsToExcel(
  bank: Pick<QuestionBank, 'code' | 'name' | 'subject'>,
  questions: Question[],
): void {
  const rows = formatQuestionsForExcelExport(questions);
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 48 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 22 },
    { wch: 45 },
    { wch: 8 },
    { wch: 18 },
    { wch: 36 },
    { wch: 26 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template Soal');
  const safeCode = (bank.code || 'BANK').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeSubject = (bank.subject || bank.name || 'Soal').replace(/[^a-zA-Z0-9_-]+/g, '_');
  XLSX.writeFile(wb, `${safeCode}_${safeSubject}.xlsx`);
}

export function parseQuestionExcelBuffer(buffer: ArrayBuffer): ValidatedImportQuestionRow[] {
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
  return parseQuestionExcelRows(rawRows);
}
