import * as XLSX from 'xlsx';
import {
  QUESTION_TYPE_LABELS,
  type Question,
  type QuestionBank,
  type ScheduleAnswerRecapData,
  type ScheduleQuestionAnalysis,
  type SchoolProfile,
  type SessionReviewData,
} from '../types';
import { deduplicateMatchChoices, isAnswerProvided } from './examLogic';
import {
  buildSessionReviewFromScheduleRecap,
  computeScheduleOptionDistributions,
  computeSessionReviewSummary,
  formatCompactRecapAnswer,
  formatCorrectKeyText,
  formatParticipantAnswerText,
  getDifficultyBadgeLabel,
} from './examReview';
import { sanitizeRichTextHtml, stripRichTextToPlain } from './richText';

export interface ExportBrandHeader {
  school_name: string;
  app_name?: string;
  address?: string;
  logo_url?: string;
}

export function escapeExportHtml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSafeImageSrc(rawUrl: string | null | undefined): string | null {
  const url = String(rawUrl ?? '').trim();
  if (!url) return null;
  if (/^(https?:\/\/|data:image\/)/i.test(url)) {
    return escapeExportHtml(url);
  }
  return null;
}

function sanitizeFilenamePart(raw: string, fallback: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function wrapWordDocument(title: string, bodyContent: string): string {
  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeExportHtml(title)}</title>
<style>
  @page { size: A4; margin: 1.6cm 1.8cm; }
  body { font-family: 'Calibri', 'Arial', sans-serif; font-size: 11pt; color: #0f172a; line-height: 1.45; }
  h1, h2, h3, p { margin: 0 0 6px 0; }
  table { border-collapse: collapse; width: 100%; }
  .kop { border-bottom: 2.5px solid #047857; padding-bottom: 10px; margin-bottom: 14px; }
  .kop td { vertical-align: middle; }
  .school-name { font-size: 14pt; font-weight: bold; color: #064e3b; text-transform: uppercase; }
  .school-addr { font-size: 9.5pt; color: #475569; }
  .doc-title { font-size: 12.5pt; font-weight: bold; text-align: center; margin: 10px 0 4px 0; text-transform: uppercase; }
  .doc-subtitle { font-size: 10pt; text-align: center; color: #475569; margin-bottom: 12px; }
  .meta-table { margin-bottom: 14px; border: 1px solid #cbd5e1; }
  .meta-table td { padding: 5px 8px; border: 1px solid #cbd5e1; font-size: 10pt; }
  .meta-label { font-weight: bold; background-color: #f8fafc; width: 18%; color: #334155; }
  .q-card { border: 1px solid #cbd5e1; padding: 10px 12px; margin-bottom: 12px; page-break-inside: avoid; }
  .q-head { border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 8px; font-size: 9.5pt; color: #475569; }
  .q-prompt { margin-bottom: 8px; font-size: 10.5pt; }
  .q-img { max-width: 380px; max-height: 240px; border: 1px solid #cbd5e1; margin: 6px 0; }
  .opt-list { margin: 4px 0 6px 0; padding: 0; list-style: none; }
  .opt-item { padding: 3px 6px; margin-bottom: 3px; border: 1px solid #e2e8f0; font-size: 10pt; }
  .opt-correct { background-color: #ecfdf5; border-color: #34d399; font-weight: bold; }
  .opt-picked { background-color: #f1f5f9; border-color: #64748b; }
  .match-table { margin-top: 6px; border: 1px solid #cbd5e1; }
  .match-table th, .match-table td { border: 1px solid #cbd5e1; padding: 5px 8px; font-size: 10pt; text-align: left; }
  .match-table th { background-color: #f1f5f9; }
  .key-box { background-color: #ecfdf5; border: 1px solid #6ee7b7; padding: 6px 8px; margin-top: 6px; font-size: 9.5pt; }
  .exp-box { background-color: #f0f9ff; border: 1px solid #bae6fd; padding: 6px 8px; margin-top: 6px; font-size: 9.5pt; }
  .ans-box { background-color: #f8fafc; border: 1px solid #cbd5e1; padding: 6px 8px; margin-top: 6px; font-size: 9.5pt; }
  .summary-table { margin-bottom: 14px; border: 1px solid #cbd5e1; }
  .summary-table th, .summary-table td { border: 1px solid #cbd5e1; padding: 5px 8px; font-size: 9.5pt; }
  .summary-table th { background-color: #f1f5f9; text-align: left; }
  .badge-pass { color: #047857; font-weight: bold; }
  .badge-fail { color: #b91c1c; font-weight: bold; }
  .badge-warn { color: #b45309; font-weight: bold; }
  .write-line { border-bottom: 1px dashed #94a3b8; height: 20px; margin-top: 6px; }
  .page-break { page-break-before: always; break-before: page; }
</style>
</head>
<body>
${bodyContent}
</body>
</html>`;
}

function renderKopSection(brand: ExportBrandHeader): string {
  const safeLogo = getSafeImageSrc(brand.logo_url);
  return `
<table class="kop">
  <tr>
    ${
      safeLogo
        ? `<td style="width:64px;padding-right:10px;"><img src="${safeLogo}" alt="Logo" style="width:56px;height:56px;object-fit:contain;" /></td>`
        : ''
    }
    <td>
      <div class="school-name">${escapeExportHtml(brand.school_name || 'Sekolah Islam Al-Jannah')}</div>
      ${
        brand.address
          ? `<div class="school-addr">${escapeExportHtml(brand.address)}</div>`
          : `<div class="school-addr">${escapeExportHtml(brand.app_name || 'Sistem Ujian Online Al-Jannah')}</div>`
      }
    </td>
  </tr>
</table>`;
}

function formatQuestionAnswerKeySummary(q: Question): string {
  if (q.question_type === 'pilihan_ganda' || q.question_type === 'benar_salah') {
    const correct = q.options.filter((o) => o.is_correct);
    return (
      correct
        .map((o) =>
          q.question_type === 'benar_salah'
            ? stripRichTextToPlain(o.option_text)
            : `${o.label}. ${stripRichTextToPlain(o.option_text)}`,
        )
        .join(', ') || '-'
    );
  }
  if (q.question_type === 'pilihan_ganda_kompleks') {
    const correct = q.options.filter((o) => o.is_correct);
    return correct.map((o) => `${o.label}. ${stripRichTextToPlain(o.option_text)}`).join('; ') || '-';
  }
  if (q.question_type === 'menjodohkan') {
    return (
      q.options
        .map(
          (o) =>
            `${stripRichTextToPlain(o.option_text)} -> ${stripRichTextToPlain(o.match_target || '-')}`,
        )
        .join(' | ') || '-'
    );
  }
  if (typeof q.correct_answer === 'string' && q.correct_answer.trim() !== '') {
    return q.correct_answer.split('|').join(' / ');
  }
  return q.question_type === 'uraian' ? 'Penilaian rubrik / guru' : '-';
}

/**
 * Builds a printable Word-compatible HTML document for a Question Bank's questions.
 */
export function buildExamPaperDocHtml(params: {
  bank: QuestionBank;
  questions: Question[];
  brand: ExportBrandHeader;
  includeKeys: boolean;
}): string {
  const { bank, questions, brand, includeKeys } = params;
  const totalWeight = questions.reduce((acc, q) => acc + Number(q.weight || 0), 0);

  const metaHtml = `
<div class="doc-title">${escapeExportHtml(includeKeys ? 'NASKAH SOAL & KUNCI JAWABAN UJIAN' : 'NASKAH SOAL UJIAN')}</div>
<div class="doc-subtitle">${escapeExportHtml(bank.exam_title || bank.name)}</div>
<table class="meta-table">
  <tr>
    <td class="meta-label">Nama Bank Soal</td>
    <td>${escapeExportHtml(bank.name)} (${escapeExportHtml(bank.code)})</td>
    <td class="meta-label">Unit / Kelas</td>
    <td>${escapeExportHtml(bank.unit)}${bank.class_name ? ` · ${escapeExportHtml(bank.class_name)}` : ''}</td>
  </tr>
  <tr>
    <td class="meta-label">Mata Pelajaran</td>
    <td>${escapeExportHtml(bank.subject)}</td>
    <td class="meta-label">Jumlah / Total Bobot</td>
    <td>${questions.length} Soal · ${totalWeight} Poin (KKM ${bank.kkm})</td>
  </tr>
</table>`;

  const questionsHtml = questions
    .map((q, idx) => {
      const safeMedia = getSafeImageSrc(q.media_url);
      let bodyPart = '';

      if (
        q.question_type === 'pilihan_ganda' ||
        q.question_type === 'pilihan_ganda_kompleks' ||
        q.question_type === 'benar_salah'
      ) {
        bodyPart = `<div class="opt-list">${q.options
          .map((o) => {
            const isCorrect = includeKeys && Boolean(o.is_correct);
            const labelPrefix = q.question_type === 'benar_salah' ? '' : `<strong>${escapeExportHtml(o.label)}.</strong> `;
            return `<div class="opt-item${isCorrect ? ' opt-correct' : ''}">${labelPrefix}${sanitizeRichTextHtml(o.option_text)}${
              isCorrect ? ' <strong>[Kunci]</strong>' : ''
            }</div>`;
          })
          .join('')}</div>`;
      } else if (q.question_type === 'menjodohkan') {
        const uniqueChoices = deduplicateMatchChoices(q.options.map((o) => o.match_target));
        bodyPart = `
<table class="match-table">
  <thead>
    <tr>
      <th style="width:52%;">Pernyataan</th>
      <th>${includeKeys ? 'Pasangan Jawaban (Kunci)' : 'Pasangan Jawaban'}</th>
    </tr>
  </thead>
  <tbody>
    ${q.options
      .map(
        (o) => `<tr>
      <td>${escapeExportHtml(stripRichTextToPlain(o.option_text) || o.option_text)}</td>
      <td>${includeKeys ? escapeExportHtml(o.match_target || '-') : '........................................'}</td>
    </tr>`,
      )
      .join('')}
  </tbody>
</table>
${
  !includeKeys && uniqueChoices.length > 0
    ? `<div class="ans-box"><strong>Pilihan Jawaban Tersedia:</strong> ${uniqueChoices.map((c) => escapeExportHtml(c)).join(' · ')}</div>`
    : ''
}`;
      } else if (q.question_type === 'isian_singkat') {
        bodyPart = includeKeys
          ? ''
          : `<div class="ans-box">Jawaban: ....................................................................................</div>`;
      } else if (q.question_type === 'uraian') {
        bodyPart = includeKeys
          ? ''
          : `<div class="write-line"></div><div class="write-line"></div><div class="write-line"></div>`;
      }

      const keyPart = includeKeys
        ? `<div class="key-box"><strong>Kunci Jawaban:</strong> ${escapeExportHtml(formatQuestionAnswerKeySummary(q))}</div>${
            q.explanation
              ? `<div class="exp-box"><strong>Pembahasan:</strong> ${sanitizeRichTextHtml(q.explanation)}</div>`
              : ''
          }`
        : '';

      return `
<div class="q-card">
  <div class="q-head">
    <strong>Soal No. ${idx + 1}</strong> · ${escapeExportHtml(QUESTION_TYPE_LABELS[q.question_type])} · Bobot ${q.weight} · Tingkat ${escapeExportHtml(q.difficulty)}
  </div>
  <div class="q-prompt">${sanitizeRichTextHtml(q.prompt)}</div>
  ${safeMedia ? `<div><img src="${safeMedia}" alt="Gambar Soal ${idx + 1}" class="q-img" /></div>` : ''}
  ${bodyPart}
  ${keyPart}
</div>`;
    })
    .join('\n');

  const keySummaryTable =
    includeKeys && questions.length > 0
      ? `
<h3 style="margin-top:16px;margin-bottom:6px;font-size:11pt;">Ringkasan Kunci Jawaban</h3>
<table class="summary-table">
  <thead>
    <tr>
      <th style="width:45px;">No</th>
      <th style="width:150px;">Jenis Soal</th>
      <th>Kunci Jawaban</th>
      <th style="width:60px;">Bobot</th>
    </tr>
  </thead>
  <tbody>
    ${questions
      .map(
        (q, idx) => `<tr>
      <td>${idx + 1}</td>
      <td>${escapeExportHtml(QUESTION_TYPE_LABELS[q.question_type])}</td>
      <td>${escapeExportHtml(formatQuestionAnswerKeySummary(q))}</td>
      <td>${q.weight}</td>
    </tr>`,
      )
      .join('')}
  </tbody>
</table>`
      : '';

  return wrapWordDocument(
    `${includeKeys ? 'Soal dan Kunci' : 'Naskah Soal'} - ${bank.name}`,
    `${renderKopSection(brand)}${metaHtml}${questionsHtml}${keySummaryTable}`,
  );
}

function buildSingleAnswerSheetBody(
  review: SessionReviewData,
  brand: ExportBrandHeader,
): string {
  const summary = computeSessionReviewSummary(review.items);
  const statusLabel =
    review.session.status === 'diblokir'
      ? `Diblokir (${review.session.violation_count}x Pelanggaran)`
      : review.session.status === 'dihentikan_paksa'
        ? 'Dihentikan Pengawas'
        : 'Selesai';
  const durationMinutes = review.result
    ? Math.max(1, Math.round(review.result.duration_seconds / 60))
    : 0;
  const finalScore = review.result ? review.result.percentage : summary.accuracyPercent;
  const kkm = review.result ? review.result.kkm : review.bank.kkm;
  const isPassed = review.result ? review.result.is_passed : finalScore >= kkm;

  const metaHtml = `
<div class="doc-title">LEMBAR JAWABAN HASIL PESERTA UJIAN</div>
<div class="doc-subtitle">${escapeExportHtml(review.schedule.name)} · ${escapeExportHtml(review.bank.subject)}</div>
<table class="meta-table">
  <tr>
    <td class="meta-label">Nama Peserta</td>
    <td><strong>${escapeExportHtml(review.participant.full_name)}</strong></td>
    <td class="meta-label">Kode Peserta</td>
    <td>${escapeExportHtml(review.participant.participant_code)}</td>
  </tr>
  <tr>
    <td class="meta-label">Unit / Kelas</td>
    <td>${escapeExportHtml(review.participant.unit)}${
      review.participant.class_name ? ` · ${escapeExportHtml(review.participant.class_name)}` : ' · Guru'
    }</td>
    <td class="meta-label">Status Sesi</td>
    <td>${escapeExportHtml(statusLabel)} (Percobaan #${review.session.attempt_number})</td>
  </tr>
  <tr>
    <td class="meta-label">Waktu Ujian</td>
    <td>${escapeExportHtml(review.schedule.exam_date)} · ${escapeExportHtml(review.schedule.start_time)}–${escapeExportHtml(review.schedule.end_time)} (${durationMinutes} menit)</td>
    <td class="meta-label">Nilai / Ketuntasan</td>
    <td><strong>${finalScore}</strong> (Poin ${summary.totalPoints}/${summary.maxPoints}) · <span class="${
      isPassed ? 'badge-pass' : 'badge-fail'
    }">${isPassed ? 'TUNTAS' : 'BELUM TUNTAS'}</span> (KKM ${kkm})</td>
  </tr>
</table>
<table class="summary-table">
  <thead>
    <tr>
      <th>Total Soal</th>
      <th>Terjawab</th>
      <th>Kosong</th>
      <th>Benar</th>
      <th>Salah</th>
      <th>Esai / Rubrik</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>${summary.totalQuestions}</td>
      <td>${summary.answeredCount}</td>
      <td>${summary.unansweredCount}</td>
      <td class="badge-pass">${summary.correctCount}</td>
      <td class="badge-fail">${summary.incorrectCount}</td>
      <td>${summary.manualCount}</td>
    </tr>
  </tbody>
</table>`;

  const itemsHtml = review.items
    .map((item) => {
      const answered = isAnswerProvided(item.answer_value);
      const statusText =
        item.is_correct === true
          ? '<span class="badge-pass">BENAR</span>'
          : item.is_correct === null
            ? `<span class="badge-warn">${answered ? 'URAIAN / RUBRIK' : 'BELUM DIJAWAB'}</span>`
            : `<span class="badge-fail">${answered ? 'SALAH' : 'TIDAK DIJAWAB'}</span>`;
      const safeMedia = getSafeImageSrc(item.media_url);

      let optionsHtml = '';
      if (
        item.question_type === 'pilihan_ganda' ||
        item.question_type === 'pilihan_ganda_kompleks' ||
        item.question_type === 'benar_salah'
      ) {
        optionsHtml = `<div class="opt-list">${item.options
          .map((opt, idx) => {
            const letter = item.question_type === 'benar_salah' ? opt.label : String.fromCharCode(65 + idx);
            const isPicked =
              item.question_type === 'pilihan_ganda_kompleks'
                ? Array.isArray(item.answer_value) && item.answer_value.includes(opt.id)
                : item.answer_value === opt.id;
            const isRight = opt.is_correct === true;
            const cls = isRight ? ' opt-correct' : isPicked ? ' opt-picked' : '';
            const tags = [isPicked ? '[Dipilih]' : '', isRight ? '[Kunci]' : ''].filter(Boolean).join(' ');
            const prefix =
              item.question_type === 'benar_salah' ? '' : `<strong>${escapeExportHtml(letter)}.</strong> `;
            return `<div class="opt-item${cls}">${prefix}${sanitizeRichTextHtml(opt.option_text)}${
              tags ? ` <strong>${escapeExportHtml(tags)}</strong>` : ''
            }</div>`;
          })
          .join('')}</div>`;
      }

      const answerTextHtml =
        item.question_type === 'uraian' && typeof item.answer_value === 'string' && answered
          ? sanitizeRichTextHtml(item.answer_value)
          : escapeExportHtml(formatParticipantAnswerText(item));

      return `
<div class="q-card">
  <div class="q-head">
    <strong>Soal #${item.number}</strong> · ${escapeExportHtml(QUESTION_TYPE_LABELS[item.question_type])} · Status: ${statusText} · Poin: <strong>${item.points_earned} / ${item.weight}</strong>
  </div>
  <div class="q-prompt">${sanitizeRichTextHtml(item.prompt)}</div>
  ${safeMedia ? `<div><img src="${safeMedia}" alt="Gambar Soal ${item.number}" class="q-img" /></div>` : ''}
  ${optionsHtml}
  <div class="ans-box"><strong>Jawaban Peserta:</strong> ${answerTextHtml}</div>
  <div class="key-box"><strong>Kunci Jawaban:</strong> ${escapeExportHtml(formatCorrectKeyText(item))}</div>
  ${
    item.explanation
      ? `<div class="exp-box"><strong>Pembahasan:</strong> ${sanitizeRichTextHtml(item.explanation)}</div>`
      : ''
  }
</div>`;
    })
    .join('\n');

  return `${renderKopSection(brand)}${metaHtml}${itemsHtml}`;
}

export function buildParticipantAnswerSheetDocHtml(params: {
  review: SessionReviewData;
  brand: ExportBrandHeader;
}): string {
  const { review, brand } = params;
  return wrapWordDocument(
    `Lembar Jawaban - ${review.participant.full_name} - ${review.schedule.name}`,
    buildSingleAnswerSheetBody(review, brand),
  );
}

export function buildBatchAnswerSheetsDocHtml(params: {
  recap: ScheduleAnswerRecapData;
  brand: ExportBrandHeader;
}): string {
  const { recap, brand } = params;
  const bodies = recap.participants.map((row, idx) => {
    const review = buildSessionReviewFromScheduleRecap(recap, row);
    const body = buildSingleAnswerSheetBody(review, brand);
    return idx === 0 ? body : `<div class="page-break"></div>\n${body}`;
  });
  return wrapWordDocument(
    `Kumpulan Lembar Jawaban - ${recap.schedule.name}`,
    bodies.join('\n'),
  );
}

export function buildParticipantAnswerSheetWorkbook(review: SessionReviewData): XLSX.WorkBook {
  const summary = computeSessionReviewSummary(review.items);
  const infoRows = [
    { Keterangan: 'Nama Peserta', Nilai: review.participant.full_name },
    { Keterangan: 'Kode Peserta', Nilai: review.participant.participant_code },
    {
      Keterangan: 'Unit / Kelas',
      Nilai: `${review.participant.unit}${review.participant.class_name ? ` ${review.participant.class_name}` : ' (Guru)'}`,
    },
    { Keterangan: 'Jadwal Ujian', Nilai: review.schedule.name },
    { Keterangan: 'Mata Pelajaran', Nilai: review.bank.subject },
    {
      Keterangan: 'Nilai Akhir',
      Nilai: review.result ? review.result.percentage : summary.accuracyPercent,
    },
    {
      Keterangan: 'KKM',
      Nilai: review.result ? review.result.kkm : review.bank.kkm,
    },
    {
      Keterangan: 'Ketuntasan',
      Nilai: review.result?.is_passed ? 'Tuntas' : 'Belum Tuntas',
    },
    { Keterangan: 'Benar / Salah / Esai / Kosong', Nilai: `${summary.correctCount} / ${summary.incorrectCount} / ${summary.manualCount} / ${summary.unansweredCount}` },
  ];

  const detailRows = review.items.map((item) => {
    const answered = isAnswerProvided(item.answer_value);
    const status =
      item.is_correct === true
        ? 'Benar'
        : item.is_correct === null
          ? answered
            ? 'Esai / Rubrik'
            : 'Kosong'
          : answered
            ? 'Salah'
            : 'Kosong';

    return {
      No: item.number,
      Jenis_Soal: QUESTION_TYPE_LABELS[item.question_type],
      Pertanyaan: stripRichTextToPlain(item.prompt),
      Jawaban_Peserta: formatParticipantAnswerText(item),
      Kunci_Jawaban: formatCorrectKeyText(item),
      Status: status,
      Poin_Diperoleh: item.points_earned,
      Bobot_Maks: item.weight,
      Pembahasan: stripRichTextToPlain(item.explanation || ''),
    };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(infoRows), 'Identitas & Nilai');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Lembar Jawaban');
  return wb;
}

export function buildScheduleRecapWorkbook(
  recap: ScheduleAnswerRecapData,
  analysisItems?: ScheduleQuestionAnalysis[],
): XLSX.WorkBook {
  const questionMap = new Map(recap.questions.map((q) => [q.id, q]));

  const matrixRows = recap.participants.map((row, idx) => {
    const ansMap = new Map(row.answers.map((a) => [a.question_id, a]));
    let correctCount = 0;
    let incorrectCount = 0;
    let manualCount = 0;
    let blankCount = 0;

    const record: Record<string, string | number> = {
      No: idx + 1,
      Nama_Peserta: row.participant.full_name,
      Kode_Peserta: row.participant.participant_code,
      Unit: row.participant.unit,
      Kelas: row.participant.class_name || '-',
      Nilai: row.result.percentage,
      KKM: row.result.kkm,
      Status_Ketuntasan: row.result.is_passed ? 'Tuntas' : 'Belum Tuntas',
      Status_Sesi: row.session.status === 'diblokir' ? 'Diblokir (3x)' : 'Selesai',
    };

    recap.questions.forEach((q, qIdx) => {
      const entry = ansMap.get(q.id);
      const answered = entry ? isAnswerProvided(entry.answer_value) : false;
      if (!answered) blankCount++;
      else if (entry?.is_correct === true) correctCount++;
      else if (entry?.is_correct === false) incorrectCount++;
      else manualCount++;

      const compact = formatCompactRecapAnswer(q, entry);
      const flag = !answered
        ? 'Kosong'
        : entry?.is_correct === true
          ? 'B'
          : entry?.is_correct === false
            ? 'S'
            : 'Esai';
      record[`S${qIdx + 1}`] = answered ? `${compact} (${flag})` : '-';
    });

    record.Total_Benar = correctCount;
    record.Total_Salah = incorrectCount;
    record.Total_Esai = manualCount;
    record.Total_Kosong = blankCount;
    return record;
  });

  const distributions = computeScheduleOptionDistributions(recap.questions, recap.participants);
  const distributionRows: Record<string, string | number>[] = [];
  for (const dist of distributions) {
    const q = questionMap.get(dist.question_id);
    if (dist.entries.length === 0) continue;
    for (const opt of dist.entries) {
      distributionRows.push({
        No_Soal: dist.number,
        Tipe_Soal: QUESTION_TYPE_LABELS[dist.question_type],
        Pertanyaan: stripRichTextToPlain(q?.prompt || ''),
        Opsi: opt.label,
        Teks_Pilihan: stripRichTextToPlain(opt.option_text),
        Kunci: opt.is_correct ? 'Ya' : 'Tidak',
        Jumlah_Pemilih: opt.count,
        Persentase_Pemilih: opt.percentage,
        Peserta_Kosong: dist.blank_count,
      });
    }
  }

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(
      matrixRows.length > 0 ? matrixRows : [{ Info: 'Belum ada peserta dinilai pada jadwal ini.' }],
    ),
    'Matriks Rekap Jawaban',
  );

  if (analysisItems && analysisItems.length > 0) {
    const itemRows = analysisItems.map((item) => ({
      No_Soal: item.number,
      Tipe_Soal: QUESTION_TYPE_LABELS[item.question_type],
      Pertanyaan: stripRichTextToPlain(item.prompt),
      Bobot: item.weight,
      Peserta: item.attempts,
      Terjawab: item.answered_count,
      Kosong: item.unanswered_count,
      Benar: item.correct_count,
      Salah: item.incorrect_count,
      Esai_Manual: item.manual_count,
      Rata_Rata_Poin: item.avg_points,
      Daya_Serap_Persen: item.correct_rate,
      Kategori_Kesukaran: getDifficultyBadgeLabel(item.correct_rate).label,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itemRows), 'Analisis Butir Soal');
  }

  if (distributionRows.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(distributionRows),
      'Sebaran Pilihan',
    );
  }

  return wb;
}

export function triggerBlobDownload(content: BlobPart, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadExamPaperDoc(params: {
  bank: QuestionBank;
  questions: Question[];
  brand: ExportBrandHeader;
  includeKeys: boolean;
}): void {
  const html = buildExamPaperDocHtml(params);
  const safeCode = sanitizeFilenamePart(params.bank.code, 'SOAL');
  const safeSubject = sanitizeFilenamePart(params.bank.subject || params.bank.name, 'UJIAN');
  const suffix = params.includeKeys ? 'Soal_dan_Kunci' : 'Naskah_Soal';
  triggerBlobDownload(
    `\ufeff${html}`,
    'application/msword;charset=utf-8',
    `${safeCode}_${safeSubject}_${suffix}.doc`,
  );
}

export function downloadParticipantAnswerSheetDoc(params: {
  review: SessionReviewData;
  brand: ExportBrandHeader;
}): void {
  const html = buildParticipantAnswerSheetDocHtml(params);
  const safeName = sanitizeFilenamePart(params.review.participant.full_name, 'Peserta');
  const safeExam = sanitizeFilenamePart(params.review.schedule.name, 'Ujian');
  triggerBlobDownload(
    `\ufeff${html}`,
    'application/msword;charset=utf-8',
    `Lembar_Jawaban_${safeName}_${safeExam}.doc`,
  );
}

export function downloadParticipantAnswerSheetExcel(review: SessionReviewData): void {
  const wb = buildParticipantAnswerSheetWorkbook(review);
  const safeName = sanitizeFilenamePart(review.participant.full_name, 'Peserta');
  const safeExam = sanitizeFilenamePart(review.schedule.name, 'Ujian');
  XLSX.writeFile(wb, `Lembar_Jawaban_${safeName}_${safeExam}.xlsx`);
}

export function downloadBatchAnswerSheetsDoc(params: {
  recap: ScheduleAnswerRecapData;
  brand: ExportBrandHeader;
}): void {
  const html = buildBatchAnswerSheetsDocHtml(params);
  const safeExam = sanitizeFilenamePart(params.recap.schedule.name, 'Ujian');
  triggerBlobDownload(
    `\ufeff${html}`,
    'application/msword;charset=utf-8',
    `Semua_Lembar_Jawaban_${safeExam}.doc`,
  );
}

export function downloadScheduleRecapExcel(
  recap: ScheduleAnswerRecapData,
  analysisItems?: ScheduleQuestionAnalysis[],
): void {
  const wb = buildScheduleRecapWorkbook(recap, analysisItems);
  const safeExam = sanitizeFilenamePart(recap.schedule.name, 'Ujian');
  XLSX.writeFile(wb, `Rekap_Analisis_${safeExam}.xlsx`);
}

export function toExportBrand(
  schoolProfile: SchoolProfile | null | undefined,
  fallbackBrand: { school_name: string; app_name?: string; logo_url?: string; address?: string },
): ExportBrandHeader {
  return {
    school_name: schoolProfile?.school_name || fallbackBrand.school_name,
    app_name: schoolProfile?.app_name || fallbackBrand.app_name,
    address: schoolProfile?.address || fallbackBrand.address,
    logo_url: schoolProfile?.logo_url || fallbackBrand.logo_url,
  };
}
