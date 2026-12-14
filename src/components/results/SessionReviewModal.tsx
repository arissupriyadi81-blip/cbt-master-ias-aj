import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  HelpCircle,
  Lock,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { RichTextContent } from '../common/RichTextContent';
import { ImageLightboxModal } from '../common/ImageLightboxModal';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  downloadParticipantAnswerSheetDoc,
  downloadParticipantAnswerSheetExcel,
  toExportBrand,
  type ExportBrandHeader,
} from '../../utils/documentExport';
import { isAnswerProvided } from '../../utils/examLogic';
import {
  computeSessionReviewSummary,
  formatCorrectKeyText,
  formatParticipantAnswerText,
} from '../../utils/examReview';
import { QUESTION_TYPE_LABELS, type SessionReviewData } from '../../types';

interface SessionReviewModalProps {
  open: boolean;
  onClose: () => void;
  review: SessionReviewData | null;
  loading: boolean;
  error?: string | null;
  mode: 'admin' | 'participant';
  brandHeader?: ExportBrandHeader;
}

type ReviewFilter = 'all' | 'correct' | 'incorrect' | 'manual' | 'unanswered';

export function SessionReviewModal({
  open,
  onClose,
  review,
  loading,
  error,
  mode,
  brandHeader,
}: SessionReviewModalProps) {
  const { brand } = useAuth();
  const { showToast } = useToast();
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);

  const summary = useMemo(
    () => (review ? computeSessionReviewSummary(review.items) : null),
    [review],
  );

  const canShowKeys = Boolean(review && (mode === 'admin' || review.can_show_explanation));

  const filteredItems = useMemo(() => {
    if (!review) return [];
    return review.items.filter((item) => {
      const answered = isAnswerProvided(item.answer_value);
      if (filter === 'correct') return item.is_correct === true;
      if (filter === 'incorrect') return answered && item.is_correct === false;
      if (filter === 'manual') return item.is_correct === null;
      if (filter === 'unanswered') return !answered;
      return true;
    });
  }, [review, filter]);

  const handleClose = () => {
    setFilter('all');
    setZoomImageUrl(null);
    onClose();
  };

  return (
    <>
      <Modal
        open={open}
        onClose={handleClose}
        size="xl"
        title={review ? `Rekap & Analisis: ${review.schedule.name}` : 'Rekap & Analisis Hasil Ujian'}
        subtitle={
          review
            ? `${review.participant.full_name} (${review.participant.participant_code}) · ${review.participant.unit}${review.participant.class_name ? ` ${review.participant.class_name}` : ''} · ${review.bank.subject}`
            : undefined
        }
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {mode === 'admin' && review && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    downloadParticipantAnswerSheetExcel(review);
                    showToast('Lembar jawaban peserta (.xlsx) berhasil diunduh', 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    downloadParticipantAnswerSheetDoc({
                      review,
                      brand: brandHeader || toExportBrand(null, brand),
                    });
                    showToast('Lembar jawaban peserta (.doc) berhasil diunduh', 'success');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh Lembar Jawaban (.doc)</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
            >
              Tutup Rekap
            </button>
          </div>
        }
      >
        {loading ? (
          <div className="py-12 text-center space-y-2">
            <div className="w-8 h-8 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin mx-auto" />
            <p className="text-xs text-slate-500">Memuat rekap jawaban dan analisis...</p>
          </div>
        ) : error ? (
          <div className="p-4 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        ) : review && summary ? (
          <div className="space-y-5">
            {review.session.status === 'diblokir' && (
              <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Sesi Berakhir Karena Batas Pelanggaran ({review.session.violation_count} kali)</p>
                  <p className="mt-0.5 opacity-90">
                    Seluruh jawaban yang sempat diisikan sebelum sesi diblokir tetap tersimpan dan dinilai oleh sistem.
                  </p>
                </div>
              </div>
            )}

            {/* Score & Summary Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 tabular-nums">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <p className="text-[11px] text-slate-500">Nilai Akhir</p>
                <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {review.result ? review.result.percentage : summary.accuracyPercent}
                </p>
                <p
                  className={`text-[11px] font-semibold mt-0.5 ${
                    review.result?.is_passed
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {review.result
                    ? `${review.result.is_passed ? 'Tuntas' : 'Belum Tuntas'} (KKM ${review.result.kkm})`
                    : `${summary.totalPoints}/${summary.maxPoints} poin`}
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <p className="text-[11px] text-slate-500">Skor Poin</p>
                <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {summary.totalPoints}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">dari {summary.maxPoints} poin</p>
              </div>

              <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20">
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">Benar</p>
                <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {summary.correctCount}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">dari {summary.totalQuestions} soal</p>
              </div>

              <div className="p-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20">
                <p className="text-[11px] text-red-700 dark:text-red-400">Salah</p>
                <p className="text-xl font-bold text-red-700 dark:text-red-300 mt-0.5">
                  {summary.incorrectCount}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">butir salah</p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <p className="text-[11px] text-slate-500">Terjawab</p>
                <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {summary.answeredCount}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">{summary.unansweredCount} kosong</p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <p className="text-[11px] text-slate-500">Durasi Kerja</p>
                <p className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {review.result
                    ? `${Math.max(1, Math.round(review.result.duration_seconds / 60))}m`
                    : '-'}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">Percobaan #{review.session.attempt_number}</p>
              </div>
            </div>

            {/* Breakdown by Question Type */}
            {summary.byType.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="px-3.5 py-2 font-semibold">Tipe Soal</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Jumlah</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Benar</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Salah</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Manual/Esai</th>
                      <th className="px-3.5 py-2 font-semibold text-right">Capaian Poin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                    {summary.byType.map((row) => (
                      <tr key={row.questionType}>
                        <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-slate-100">
                          {QUESTION_TYPE_LABELS[row.questionType]}
                        </td>
                        <td className="px-3.5 py-2 text-right">{row.total}</td>
                        <td className="px-3.5 py-2 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                          {row.correct}
                        </td>
                        <td className="px-3.5 py-2 text-right text-red-600 dark:text-red-400 font-semibold">
                          {row.incorrect}
                        </td>
                        <td className="px-3.5 py-2 text-right text-slate-500">{row.manual}</td>
                        <td className="px-3.5 py-2 text-right font-semibold">
                          {row.points} / {row.maxPoints}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {!canShowKeys && (
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <Lock className="w-4 h-4 shrink-0 text-slate-400" />
                <span>
                  Kunci jawaban dan pembahasan tidak ditampilkan pada mode ujian ini sesuai pengaturan jadwal.
                </span>
              </div>
            )}

            {/* Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <ClipboardList className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Rincian Jawaban Per Butir Soal ({filteredItems.length})</span>
              </div>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    { id: 'all', label: `Semua (${review.items.length})` },
                    { id: 'correct', label: `Benar (${summary.correctCount})` },
                    { id: 'incorrect', label: `Salah` },
                    { id: 'manual', label: `Esai (${summary.manualCount})` },
                    { id: 'unanswered', label: `Kosong (${summary.unansweredCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                      filter === tab.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Per-Question Cards */}
            <div className="space-y-3">
              {filteredItems.length === 0 ? (
                <p className="text-center text-xs text-slate-500 py-6">
                  Tidak ada soal pada kategori filter ini.
                </p>
              ) : (
                filteredItems.map((item) => {
                  const answered = isAnswerProvided(item.answer_value);
                  const statusTone =
                    item.is_correct === true
                      ? 'border-emerald-200 dark:border-emerald-900/70'
                      : item.is_correct === null
                        ? 'border-amber-200 dark:border-amber-900/70'
                        : 'border-red-200 dark:border-red-900/70';

                  return (
                    <div
                      key={item.question_id}
                      className={`rounded-xl border ${statusTone} bg-white dark:bg-slate-900 p-4 space-y-3`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                            Soal #{item.number}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600 dark:text-slate-400">
                            {QUESTION_TYPE_LABELS[item.question_type]}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 text-xs tabular-nums">
                          {item.is_correct === true ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Benar
                            </span>
                          ) : item.is_correct === null ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                              <HelpCircle className="w-3.5 h-3.5" />
                              {answered ? 'Uraian / Rubrik' : 'Belum Dijawab'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400">
                              <XCircle className="w-3.5 h-3.5" />
                              {answered ? 'Salah' : 'Tidak Dijawab'}
                            </span>
                          )}
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {item.points_earned} / {item.weight} poin
                          </span>
                        </div>
                      </div>

                      <RichTextContent
                        html={item.prompt}
                        className="text-sm text-slate-900 dark:text-slate-100"
                      />

                      {item.media_url && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setZoomImageUrl(item.media_url || null)}
                            className="group inline-flex flex-col items-start gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 bg-slate-50 dark:bg-slate-950 cursor-zoom-in"
                          >
                            <img
                              src={item.media_url}
                              alt={`Gambar Soal ${item.number}`}
                              referrerPolicy="no-referrer"
                              className="max-h-40 object-contain rounded"
                            />
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 group-hover:text-emerald-700">
                              <ZoomIn className="w-3 h-3" />
                              Perbesar gambar
                            </span>
                          </button>
                        </div>
                      )}

                      {(item.question_type === 'pilihan_ganda' ||
                        item.question_type === 'pilihan_ganda_kompleks' ||
                        item.question_type === 'benar_salah') && (
                        <div className="space-y-1.5">
                          {item.options.map((opt, idx) => {
                            const letter =
                              item.question_type === 'benar_salah'
                                ? opt.label
                                : String.fromCharCode(65 + idx);
                            const isPicked =
                              item.question_type === 'pilihan_ganda_kompleks'
                                ? Array.isArray(item.answer_value) &&
                                  item.answer_value.includes(opt.id)
                                : item.answer_value === opt.id;
                            const isRight = canShowKeys && opt.is_correct === true;

                            return (
                              <div
                                key={opt.id}
                                className={`flex items-center justify-between gap-3 px-3 py-2 rounded-lg border text-xs ${
                                  isRight
                                    ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/40'
                                    : isPicked
                                      ? 'border-slate-400 bg-slate-50 dark:border-slate-600 dark:bg-slate-800/60'
                                      : 'border-slate-200 dark:border-slate-800'
                                }`}
                              >
                                <span className="inline-flex items-start gap-2">
                                  {item.question_type !== 'benar_salah' && (
                                    <strong className="shrink-0">{letter}.</strong>
                                  )}
                                  <RichTextContent inline html={opt.option_text} />
                                </span>
                                <div className="flex items-center gap-2 shrink-0 text-[11px] font-semibold">
                                  {isPicked && (
                                    <span className="text-slate-700 dark:text-slate-200">
                                      [Dipilih]
                                    </span>
                                  )}
                                  {isRight && (
                                    <span className="text-emerald-700 dark:text-emerald-400">
                                      [Kunci]
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
                        <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                          <p className="text-[11px] font-semibold text-slate-500 mb-1">
                            Jawaban Peserta
                          </p>
                          <p className="text-slate-800 dark:text-slate-200 break-words">
                            {formatParticipantAnswerText(item)}
                          </p>
                        </div>

                        {canShowKeys && (
                          <div className="p-2.5 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/60">
                            <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                              Kunci Jawaban
                            </p>
                            <p className="text-slate-800 dark:text-slate-200 break-words">
                              {formatCorrectKeyText(item)}
                            </p>
                          </div>
                        )}
                      </div>

                      {canShowKeys && item.explanation && (
                        <div className="p-2.5 rounded-lg bg-sky-50/60 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-900/50 text-xs">
                          <p className="text-[11px] font-semibold text-sky-800 dark:text-sky-300 mb-1">
                            Pembahasan
                          </p>
                          <RichTextContent
                            html={item.explanation}
                            className="text-xs text-slate-700 dark:text-slate-200"
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <ImageLightboxModal
        src={zoomImageUrl}
        alt="Gambar Soal"
        onClose={() => setZoomImageUrl(null)}
      />
    </>
  );
}
