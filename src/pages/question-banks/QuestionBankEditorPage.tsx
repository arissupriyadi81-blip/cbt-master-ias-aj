import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Edit2, Plus, Trash2 } from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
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
  const { showToast } = useToast();

  const [bank, setBank] = useState<QuestionBank | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Question | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Question | null>(null);

  const [qType, setQType] = useState<QuestionType>('pilihan_ganda');
  const [prompt, setPrompt] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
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

  const openNewQuestion = () => {
    setEditing(null);
    setQType('pilihan_ganda');
    setPrompt('');
    setMediaUrl('');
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
    setMediaUrl(q.media_url || '');
    setOptions(q.options.length > 0 ? q.options : buildDefaultOptions(q.question_type));
    setCorrectAnswer(typeof q.correct_answer === 'string' ? q.correct_answer : '');
    setWeight(q.weight);
    setDifficulty(q.difficulty);
    setExplanation(q.explanation || '');
    setEditorOpen(true);
  };

  const handleTypeChange = (nextType: QuestionType) => {
    setQType(nextType);
    setOptions(buildDefaultOptions(nextType));
    setCorrectAnswer('');
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    const payload = {
      question_type: qType,
      prompt,
      media_url: mediaUrl.trim() || undefined,
      options:
        qType === 'menjodohkan'
          ? options.map((o, idx) => ({ ...o, label: o.option_text || `Item ${idx + 1}`, is_correct: true }))
          : options,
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

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8">
        <div className="h-40 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
        <button
          type="button"
          onClick={openNewQuestion}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Butir Soal</span>
        </button>
      </div>

      {questions.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center">
          <p className="text-sm font-semibold">Belum ada butir soal</p>
          <p className="text-xs text-slate-500 mt-1">
            Mulai tambahkan soal Pilihan Ganda, Kompleks, Benar/Salah, Menjodohkan, Isian, atau Uraian.
          </p>
          <button
            type="button"
            onClick={openNewQuestion}
            className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-700 text-white"
          >
            Buat Soal Pertama
          </button>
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

              <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                {q.prompt}
              </p>

              {q.media_url && (
                <img
                  src={q.media_url}
                  alt="Media pendukung soal"
                  referrerPolicy="no-referrer"
                  className="max-h-48 rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                />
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
                      {q.question_type === 'menjodohkan'
                        ? `${o.option_text} → ${o.match_target}`
                        : `${o.label}. ${o.option_text}`}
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
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pembahasan: {q.explanation}
                </p>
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

          <div>
            <label className="block text-xs font-medium mb-1">Pertanyaan</label>
            <textarea
              rows={3}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Tuliskan pertanyaan dengan jelas..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">URL Gambar / Media (opsional)</label>
            <input
              type="url"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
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
                <div key={opt.id} className="flex items-center gap-2">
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
                  />
                  <span className="w-14 text-xs font-semibold">{opt.label}</span>
                  <input
                    type="text"
                    required
                    disabled={qType === 'benar_salah'}
                    value={opt.option_text}
                    onChange={(e) =>
                      setOptions(
                        options.map((o, i) =>
                          i === idx ? { ...o, option_text: e.target.value } : o,
                        ),
                      )
                    }
                    className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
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
    </div>
  );
}
