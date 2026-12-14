import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  Download,
  Edit2,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Plus,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { ImageLightboxModal } from '../../components/common/ImageLightboxModal';
import { RichTextContent } from '../../components/common/RichTextContent';
import { RichTextEditor } from '../../components/common/RichTextEditor';
import { QuestionImportModal } from '../../components/question-banks/QuestionImportModal';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import { downloadExamPaperDoc, toExportBrand } from '../../utils/documentExport';
import { readValidatedQuestionImage } from '../../utils/imageUpload';
import { isRichTextEmpty, sanitizeRichTextHtml } from '../../utils/richText';
import {
  downloadQuestionTemplateExcel,
  exportQuestionsToExcel,
  parseQuestionExcelBuffer,
  type ValidatedImportQuestionRow,
} from '../../utils/questionExcel';
import type {
  DifficultyLevel,
  Question,
  QuestionBank,
  QuestionOption,
  QuestionType,
} from '../../types';

const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  pilihan_ganda: 'Pilihan Ganda',
  pilihan_ganda_kompleks: 'Pilihan Ganda Kompleks',
  benar_salah: 'Benar / Salah',
  menjodohkan: 'Menjodohkan',
  isian_singkat: 'Isian Singkat',
  uraian: 'Uraian / Esai',
};

function buildDefaultOptions(type: QuestionType): QuestionOption[] {
  if (type === 'benar_salah') {
    return [
      { id: 'o1', question_id: '', label: 'Benar', option_text: 'Benar', is_correct: true, order_index: 0 },
      { id: 'o2', question_id: '', label: 'Salah', option_text: 'Salah', is_correct: false, order_index: 1 },
    ];
  }
  if (type === 'menjodohkan') {
    return [
      { id: 'o1', question_id: '', label: 'Pernyataan 1', option_text: '', match_target: '', is_correct: true, order_index: 0 },
      { id: 'o2', question_id: '', label: 'Pernyataan 2', option_text: '', match_target: '', is_correct: true, order_index: 1 },
    ];
  }
  if (type === 'isian_singkat' || type === 'uraian') {
    return [];
  }
  return ['A', 'B', 'C', 'D'].map((label, idx) => ({
    id: `o${idx + 1}`,
    question_id: '',
    label,
    option_text: '',
    is_correct: idx === 0,
    order_index: idx,
  }));
}

export function QuestionBankEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { brand } = useAuth();
  const { showToast } = useToast();

  const [bank, setBank] = useState<QuestionBank | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Question | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Question | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ValidatedImportQuestionRow[]>([]);
  const [importing, setImporting] = useState(false);

  const [qType, setQType] = useState<QuestionType>('pilihan_ganda');
  const [prompt, setPrompt] = useState('');
  const [promptError, setPromptError] = useState<string | null>(null);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [options, setOptions] = useState<QuestionOption[]>(buildDefaultOptions('pilihan_ganda'));
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [weight, setWeight] = useState(10);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('sedang');
  const [explanation, setExplanation] = useState('');

  const fetchQuestions = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ bank: QuestionBank; questions: Question[] }>(
        `/api/question-banks/${id}/questions`,
      );
      setBank(res.bank);
      setQuestions(res.questions);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat soal', 'error');
    } finally {
      setLoading(false);
    }
  }, [id, showToast]);

  useEffect(() => {
    fetchQuestions();
  }, [fetchQuestions]);

  useEffect(() => {
    if (!downloadMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        downloadMenuRef.current &&
        !downloadMenuRef.current.contains(event.target as Node)
      ) {
        setDownloadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [downloadMenuOpen]);

  const openNewQuestion = () => {
    setEditing(null);
    setQType('pilihan_ganda');
    setPrompt('');
    setPromptError(null);
    setMediaUrl('');
    setMediaError(null);
    setOptions(buildDefaultOptions('pilihan_ganda'));
    setCorrectAnswer('');
    setWeight(10);
    setDifficulty('sedang');
    setExplanation('');
    setEditorOpen(true);
  };

  const openEditQuestion = (q: Question) => {
    setEditing(q);
    setQType(q.question_type);
    setPrompt(q.prompt);
    setPromptError(null);
    setMediaUrl(q.media_url || '');
    setMediaError(null);
    setOptions(q.options.length > 0 ? q.options : buildDefaultOptions(q.question_type));
    setCorrectAnswer(typeof q.correct_answer === 'string' ? q.correct_answer : '');
    setWeight(q.weight);
    setDifficulty(q.difficulty);
    setExplanation(q.explanation || '');
    setEditorOpen(true);
  };

  const handleQuestionImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaError(null);
    setMediaUploading(true);
    try {
      const result = await readValidatedQuestionImage(file);
      if (result.ok === false) {
        setMediaError(result.error);
        showToast(result.error, 'error');
        return;
      }
      setMediaUrl(result.dataUrl);
      showToast(`Gambar "${file.name}" berhasil dipilih`, 'success');
    } finally {
      setMediaUploading(false);
      e.target.value = '';
    }
  };

  const handleTypeChange = (nextType: QuestionType) => {
    setQType(nextType);
    setOptions(buildDefaultOptions(nextType));
    setCorrectAnswer('');
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    if (isRichTextEmpty(prompt)) {
      setPromptError('Pertanyaan wajib diisi.');
      showToast('Pertanyaan soal tidak boleh kosong.', 'warning');
      return;
    }

    if (qType === 'pilihan_ganda' || qType === 'pilihan_ganda_kompleks') {
      const emptyOpt = options.find((o) => isRichTextEmpty(o.option_text));
      if (emptyOpt) {
        showToast(`Pilihan ${emptyOpt.label} wajib diisi.`, 'warning');
        return;
      }
      if (!options.some((o) => o.is_correct)) {
        showToast('Tandai minimal satu pilihan jawaban yang benar.', 'warning');
        return;
      }
    }

    const cleanPrompt = sanitizeRichTextHtml(prompt);
    const preparedOptions =
      qType === 'menjodohkan'
        ? options.map((o, idx) => {
            const cleanLeft = o.option_text.trim();
            const cleanRight = (o.match_target || '').trim();
            return {
              ...o,
              label: cleanLeft || `Item ${idx + 1}`,
              option_text: cleanLeft,
              match_target: cleanRight,
              is_correct: true,
              order_index: idx,
            };
          })
        : qType === 'pilihan_ganda' || qType === 'pilihan_ganda_kompleks'
          ? options.map((o, idx) => ({
              ...o,
              label: String.fromCharCode(65 + idx),
              option_text: sanitizeRichTextHtml(o.option_text),
              order_index: idx,
            }))
          : options;

    const payload = {
      question_type: qType,
      prompt: cleanPrompt,
      media_url: mediaUrl.trim() || undefined,
      options: preparedOptions,
      correct_answer:
        qType === 'isian_singkat' || qType === 'uraian' ? correctAnswer : undefined,
      weight,
      difficulty,
      explanation,
    };

    try {
      if (editing) {
        await apiFetch(`/api/questions/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Soal berhasil diperbarui', 'success');
      } else {
        await apiFetch(`/api/question-banks/${id}/questions`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Soal baru berhasil ditambahkan', 'success');
      }
      setEditorOpen(false);
      fetchQuestions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan soal', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/questions/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Soal dihapus', 'success');
      setDeleteTarget(null);
      fetchQuestions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus soal', 'error');
    }
  };

  const handleDownloadTemplate = () => {
    downloadQuestionTemplateExcel();
    showToast('Template Excel butir soal berhasil diunduh', 'success');
  };

  const handleExportExcel = () => {
    setDownloadMenuOpen(false);
    if (!bank) return;
    if (questions.length === 0) {
      showToast('Belum ada butir soal untuk diekspor. Gunakan Download Template untuk contoh format.', 'warning');
      return;
    }
    exportQuestionsToExcel(bank, questions);
    showToast(`${questions.length} butir soal berhasil diekspor ke Excel`, 'success');
  };

  const handleDownloadQuestionDoc = (includeKeys: boolean) => {
    setDownloadMenuOpen(false);
    if (!bank) return;
    if (questions.length === 0) {
      showToast('Belum ada butir soal untuk diunduh.', 'warning');
      return;
    }
    downloadExamPaperDoc({
      bank,
      questions,
      brand: toExportBrand(null, brand),
      includeKeys,
    });
    showToast(
      includeKeys
        ? 'Naskah soal & kunci jawaban (.doc) berhasil diunduh'
        : 'Naskah soal ujian (.doc) berhasil diunduh',
      'success',
    );
  };

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseQuestionExcelBuffer(buf);
      if (parsed.length === 0) {
        showToast('File Excel tidak berisi baris soal. Pastikan mengisi sheet pertama sesuai template.', 'warning');
        return;
      }
      setImportRows(parsed);
      setImportOpen(true);
    } catch {
      showToast('Gagal membaca file Excel. Pastikan format file adalah .xlsx atau .xls', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!id) return;
    const validQuestions = importRows.filter((r) => r.isValid).map((r) => r.data);
    if (validQuestions.length === 0) {
      showToast('Tidak ada baris soal yang valid untuk diimpor.', 'warning');
      return;
    }
    setImporting(true);
    try {
      const res = await apiFetch<{ added: number }>(
        `/api/question-banks/${id}/questions/import`,
        {
          method: 'POST',
          body: JSON.stringify({ questions: validQuestions }),
        },
      );
      showToast(`${res.added} butir soal berhasil diimpor ke bank soal`, 'success');
      setImportOpen(false);
      setImportRows([]);
      fetchQuestions();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengimpor soal', 'error');
    } finally {
      setImporting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
        <div className="h-40 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/bank-soal')}
            aria-label="Kembali ke Bank Soal"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {bank?.name}
            </h2>
            <p className="text-xs text-slate-500">
              {bank?.unit} · {bank?.subject} · KKM {bank?.kkm} · {questions.length} Soal
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Template Excel</span>
          </button>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Import Excel</span>
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleImportFileChange}
              className="hidden"
            />
          </label>
          <div ref={downloadMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setDownloadMenuOpen((prev) => !prev)}
              aria-expanded={downloadMenuOpen}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Unduh Soal</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>
            {downloadMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-60 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1.5 z-30">
                <button
                  type="button"
                  onClick={() => handleDownloadQuestionDoc(false)}
                  className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-start gap-2.5"
                >
                  <FileText className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Naskah Soal (.doc)
                    </p>
                    <p className="text-[11px] text-slate-500">Siap cetak tanpa kunci jawaban</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadQuestionDoc(true)}
                  className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-start gap-2.5"
                >
                  <FileText className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Soal + Kunci &amp; Pembahasan (.doc)
                    </p>
                    <p className="text-[11px] text-slate-500">Lengkap kunci jawaban &amp; pembahasan</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 flex items-start gap-2.5 border-t border-slate-100 dark:border-slate-800 mt-1 pt-2"
                >
                  <FileSpreadsheet className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      Export Excel (.xlsx)
                    </p>
                    <p className="text-[11px] text-slate-500">Format tabel impor/ekspor soal</p>
                  </div>
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={openNewQuestion}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Butir Soal</span>
          </button>
        </div>
      </div>

      {questions.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <p className="text-sm font-semibold">Belum ada butir soal</p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Tambahkan soal satu per satu atau impor sekaligus dari file Excel menggunakan template resmi 6 tipe soal.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={openNewQuestion}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Soal Pertama</span>
            </button>
            <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Import dari Excel</span>
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={handleImportFileChange}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>Download Template Excel</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q, idx) => (
            <div
              key={q.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    No. {idx + 1}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    {QUESTION_TYPE_LABELS[q.question_type]}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-500 capitalize">{q.difficulty}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                    Bobot {q.weight}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditQuestion(q)}
                    aria-label={`Edit soal nomor ${idx + 1}`}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(q)}
                    aria-label={`Hapus soal nomor ${idx + 1}`}
                    className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <RichTextContent
                html={q.prompt}
                className="text-sm text-slate-900 dark:text-slate-100"
              />

              {q.media_url && (
                <div>
                  <button
                    type="button"
                    onClick={() => setZoomedImageUrl(q.media_url || null)}
                    aria-label={`Perbesar gambar soal nomor ${idx + 1}`}
                    className="group relative inline-block rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-950 cursor-zoom-in"
                  >
                    <img
                      src={q.media_url}
                      alt="Media pendukung soal"
                      referrerPolicy="no-referrer"
                      className="max-h-48 object-contain"
                    />
                    <span className="mt-1 mb-1.5 mx-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-slate-900/75 text-white group-hover:bg-emerald-700 transition-colors">
                      <ZoomIn className="w-3 h-3" />
                      <span>Perbesar</span>
                    </span>
                  </button>
                </div>
              )}

              {q.options.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {q.options.map((o) => (
                    <div
                      key={o.id}
                      className={`px-3 py-2 rounded-lg border ${
                        o.is_correct
                          ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-medium'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {q.question_type === 'menjodohkan' ? (
                        <span>
                          {o.option_text} → {o.match_target}
                        </span>
                      ) : (
                        <span className="inline-flex items-start gap-1.5">
                          <span className="font-semibold shrink-0">{o.label}.</span>
                          <RichTextContent inline html={o.option_text} />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {q.correct_answer && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Kunci / Kata Kunci: <span className="font-semibold">{String(q.correct_answer)}</span>
                </p>
              )}

              {q.explanation && (
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
                  <span className="font-medium shrink-0">Pembahasan:</span>
                  <RichTextContent inline html={q.explanation} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Question Editor Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editing ? 'Edit Butir Soal' : 'Tambah Butir Soal'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Jenis Soal</label>
              <select
                value={qType}
                onChange={(e) => handleTypeChange(e.target.value as QuestionType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {(Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]).map((t) => (
                  <option key={t} value={t}>
                    {QUESTION_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Bobot Nilai</label>
              <input
                type="number"
                min={1}
                required
                value={weight}
                onChange={(e) => setWeight(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tingkat Kesulitan</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="mudah">Mudah</option>
                <option value="sedang">Sedang</option>
                <option value="sulit">Sulit</option>
              </select>
            </div>
          </div>

          <RichTextEditor
            id="q-prompt-editor"
            label="Pertanyaan"
            value={prompt}
            onChange={(html) => {
              setPrompt(html);
              if (promptError) setPromptError(null);
            }}
            placeholder="Tuliskan pertanyaan dengan format teks, rumus, simbol, atau daftar..."
            minHeight={130}
            error={promptError}
          />

          <div className="space-y-2">
            <label className="block text-xs font-medium">
              Gambar Pendukung Soal (opsional, maks. 5 MB)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>{mediaUploading ? 'Memvalidasi...' : 'Upload Gambar (PNG/JPG/WEBP/GIF)'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml"
                  onChange={handleQuestionImageUpload}
                  className="hidden"
                />
              </label>
              {mediaUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setMediaUrl('');
                    setMediaError(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Hapus Gambar</span>
                </button>
              )}
            </div>

            {!mediaUrl.startsWith('data:') && (
              <input
                type="url"
                value={mediaUrl}
                onChange={(e) => {
                  setMediaUrl(e.target.value);
                  setMediaError(null);
                }}
                placeholder="Atau tempel URL gambar eksternal (https://...)"
                aria-label="URL Gambar Soal"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            )}

            {mediaError && (
              <p
                role="alert"
                className="text-xs font-medium text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
              >
                {mediaError}
              </p>
            )}

            {mediaUrl && (
              <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center gap-3">
                <img
                  src={mediaUrl}
                  alt="Preview gambar soal"
                  referrerPolicy="no-referrer"
                  className="h-20 w-28 object-contain rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <div className="min-w-0 text-xs text-slate-600 dark:text-slate-300">
                  <p className="font-medium">Gambar soal siap disimpan</p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {mediaUrl.startsWith('data:')
                      ? 'File gambar terunggah langsung (tersimpan di database)'
                      : mediaUrl}
                  </p>
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              Hanya file gambar (PNG, JPG, JPEG, WEBP, GIF, BMP, SVG) dengan ukuran maksimal 5 MB.
            </p>
          </div>

          {(qType === 'pilihan_ganda' || qType === 'pilihan_ganda_kompleks' || qType === 'benar_salah') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium">
                  Pilihan Jawaban ({qType === 'pilihan_ganda_kompleks' ? 'centang semua yang benar' : 'pilih satu kunci benar'})
                </label>
                {qType !== 'benar_salah' && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextLabel = String.fromCharCode(65 + options.length);
                      setOptions([
                        ...options,
                        {
                          id: `o${Date.now()}`,
                          question_id: '',
                          label: nextLabel,
                          option_text: '',
                          is_correct: false,
                          order_index: options.length,
                        },
                      ]);
                    }}
                    className="text-xs font-medium text-emerald-700 dark:text-emerald-400"
                  >
                    + Tambah Opsi
                  </button>
                )}
              </div>

              {options.map((opt, idx) => (
                <div key={opt.id} className="flex items-start gap-2">
                  <input
                    type={qType === 'pilihan_ganda_kompleks' ? 'checkbox' : 'radio'}
                    name="correct-option"
                    checked={opt.is_correct}
                    onChange={() => {
                      if (qType === 'pilihan_ganda_kompleks') {
                        setOptions(
                          options.map((o, i) =>
                            i === idx ? { ...o, is_correct: !o.is_correct } : o,
                          ),
                        );
                      } else {
                        setOptions(
                          options.map((o, i) => ({ ...o, is_correct: i === idx })),
                        );
                      }
                    }}
                    aria-label={`Tandai opsi ${opt.label} benar`}
                    className="mt-2.5 shrink-0"
                  />
                  <span className="w-8 pt-2 text-xs font-semibold shrink-0">{opt.label}</span>
                  {qType === 'benar_salah' ? (
                    <input
                      type="text"
                      required
                      disabled
                      value={opt.option_text}
                      readOnly
                      className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                    />
                  ) : (
                    <div className="flex-1 min-w-0">
                      <RichTextEditor
                        compact
                        id={`opt-editor-${opt.id}`}
                        value={opt.option_text}
                        onChange={(html) =>
                          setOptions((prev) =>
                            prev.map((o, i) => (i === idx ? { ...o, option_text: html } : o)),
                          )
                        }
                        placeholder={`Isi pilihan ${opt.label} (bisa teks atau rumus)...`}
                      />
                    </div>
                  )}
                  {qType !== 'benar_salah' && options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        const remaining = options
                          .filter((_, i) => i !== idx)
                          .map((o, i) => ({
                            ...o,
                            label: String.fromCharCode(65 + i),
                            order_index: i,
                          }));
                        if (qType === 'pilihan_ganda' && !remaining.some((o) => o.is_correct) && remaining[0]) {
                          remaining[0] = { ...remaining[0], is_correct: true };
                        }
                        setOptions(remaining);
                      }}
                      aria-label={`Hapus pilihan ${opt.label}`}
                      title="Hapus pilihan"
                      className="mt-1.5 p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {qType === 'menjodohkan' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium">Pasangan Menjodohkan</label>
                <button
                  type="button"
                  onClick={() =>
                    setOptions([
                      ...options,
                      {
                        id: `o${Date.now()}`,
                        question_id: '',
                        label: `Pernyataan ${options.length + 1}`,
                        option_text: '',
                        match_target: '',
                        is_correct: true,
                        order_index: options.length,
                      },
                    ])
                  }
                  className="text-xs font-medium text-emerald-700 dark:text-emerald-400"
                >
                  + Tambah Pasangan
                </button>
              </div>
              {options.map((opt, idx) => (
                <div key={opt.id} className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Pernyataan kiri"
                    value={opt.option_text}
                    onChange={(e) =>
                      setOptions(
                        options.map((o, i) =>
                          i === idx ? { ...o, option_text: e.target.value } : o,
                        ),
                      )
                    }
                    className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Pasangan kanan"
                    value={opt.match_target || ''}
                    onChange={(e) =>
                      setOptions(
                        options.map((o, i) =>
                          i === idx ? { ...o, match_target: e.target.value } : o,
                        ),
                      )
                    }
                    className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              ))}
            </div>
          )}

          {(qType === 'isian_singkat' || qType === 'uraian') && (
            <div>
              <label className="block text-xs font-medium mb-1">
                {qType === 'isian_singkat'
                  ? 'Kunci Jawaban (pisahkan variasi jawaban dengan |)'
                  : 'Kata Kunci Penilaian Rubrik (pisahkan dengan |, opsional)'}
              </label>
              <input
                type="text"
                required={qType === 'isian_singkat'}
                placeholder={
                  qType === 'isian_singkat'
                    ? 'Contoh: Soekarno|Ir. Soekarno'
                    : 'Contoh: dinding sel|kloroplas'
                }
                value={correctAnswer}
                onChange={(e) => setCorrectAnswer(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1">Pembahasan Soal</label>
            <textarea
              rows={2}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              Simpan Soal
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Butir Soal"
        description="Apakah Anda yakin ingin menghapus soal ini dari bank soal?"
        confirmLabel="Hapus Soal"
      />

      <QuestionImportModal
        open={importOpen}
        bankName={bank?.name || ''}
        rows={importRows}
        importing={importing}
        onClose={() => {
          setImportOpen(false);
          setImportRows([]);
        }}
        onConfirmImport={handleConfirmImport}
        onDownloadTemplate={handleDownloadTemplate}
      />

      <ImageLightboxModal
        src={zoomedImageUrl}
        alt="Gambar Pendukung Soal"
        onClose={() => setZoomedImageUrl(null)}
      />
    </div>
  );
}
