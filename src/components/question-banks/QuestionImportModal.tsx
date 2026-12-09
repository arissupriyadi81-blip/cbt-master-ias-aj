import { Download, FileSpreadsheet } from 'lucide-react';
import { Modal } from '../common/Modal';
import { stripRichTextToPlain } from '../../utils/richText';
import type { QuestionType } from '../../types';
import type { ValidatedImportQuestionRow } from '../../utils/questionExcel';

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  pilihan_ganda: 'Pilihan Ganda',
  pilihan_ganda_kompleks: 'PG Kompleks',
  benar_salah: 'Benar / Salah',
  menjodohkan: 'Menjodohkan',
  isian_singkat: 'Isian Singkat',
  uraian: 'Uraian',
};

interface QuestionImportModalProps {
  open: boolean;
  bankName: string;
  rows: ValidatedImportQuestionRow[];
  importing: boolean;
  onClose: () => void;
  onConfirmImport: () => void;
  onDownloadTemplate: () => void;
}

export function QuestionImportModal({
  open,
  bankName,
  rows,
  importing,
  onClose,
  onConfirmImport,
  onDownloadTemplate,
}: QuestionImportModalProps) {
  const validCount = rows.filter((r) => r.isValid).length;
  const invalidCount = rows.length - validCount;

  const formatAnswerSummary = (row: ValidatedImportQuestionRow): string => {
    const d = row.data;
    if (d.question_type === 'menjodohkan') {
      return d.options.map((o) => `${o.option_text} → ${o.match_target || ''}`).join(' | ') || '-';
    }
    if (d.question_type === 'isian_singkat' || d.question_type === 'uraian') {
      return d.correct_answer || '(Rubrik bebas)';
    }
    const correctLabels = d.options
      .filter((o) => o.is_correct)
      .map((o) => o.label)
      .join(', ');
    return `${d.options.length} opsi · Kunci: ${correctLabels || '-'}`;
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Preview Import Soal Excel${bankName ? `: ${bankName}` : ''}`}
      subtitle="Periksa kelengkapan format soal sebelum disimpan ke bank soal."
      size="xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
          >
            Batalkan
          </button>
          <button
            type="button"
            onClick={onConfirmImport}
            disabled={importing || validCount === 0}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50"
          >
            {importing
              ? 'Mengimpor Soal...'
              : invalidCount > 0
                ? `Abaikan Baris Error & Simpan ${validCount} Soal Valid`
                : `Simpan ${validCount} Soal Valid`}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <FileSpreadsheet className="w-4 h-4 text-slate-500" />
              Total Baris: <strong className="tabular-nums">{rows.length}</strong>
            </span>
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
              Valid: {validCount}
            </span>
            <span className="text-red-600 dark:text-red-400 font-semibold tabular-nums">
              Tidak Valid: {invalidCount}
            </span>
          </div>
          <button
            type="button"
            onClick={onDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Template</span>
          </button>
        </div>

        <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg max-h-96">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 sticky top-0">
              <tr>
                <th className="px-3 py-2">Baris</th>
                <th className="px-3 py-2">Jenis Soal</th>
                <th className="px-3 py-2">Pertanyaan</th>
                <th className="px-3 py-2">Ringkasan Kunci / Opsi</th>
                <th className="px-3 py-2 text-right">Bobot</th>
                <th className="px-3 py-2">Status &amp; Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {rows.map((row) => (
                <tr
                  key={row.rowNumber}
                  className={row.isValid ? '' : 'bg-red-50/50 dark:bg-red-950/20'}
                >
                  <td className="px-3 py-2 tabular-nums font-mono align-top">{row.rowNumber}</td>
                  <td className="px-3 py-2 whitespace-nowrap font-medium align-top">
                    {QUESTION_TYPE_LABELS[row.data.question_type] || row.data.question_type}
                  </td>
                  <td className="px-3 py-2 max-w-xs align-top">
                    <p className="line-clamp-2 text-slate-900 dark:text-slate-100">
                      {stripRichTextToPlain(row.data.prompt) || '-'}
                    </p>
                  </td>
                  <td className="px-3 py-2 max-w-xs text-slate-600 dark:text-slate-300 align-top">
                    <p className="line-clamp-2">{formatAnswerSummary(row)}</p>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums align-top">
                    {row.data.weight}
                  </td>
                  <td className="px-3 py-2 align-top">
                    {row.isValid ? (
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        Siap diimpor
                      </span>
                    ) : (
                      <span className="text-red-600 dark:text-red-400">
                        {row.errors.join('; ')}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
