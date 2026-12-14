import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Copy,
  Download,
  Edit2,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { DataTable, type TableColumn } from '../../components/common/DataTable';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { RichTextContent } from '../../components/common/RichTextContent';
import { QuestionImportModal } from '../../components/question-banks/QuestionImportModal';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import { downloadExamPaperDoc, toExportBrand } from '../../utils/documentExport';
import {
  downloadQuestionTemplateExcel,
  exportQuestionsToExcel,
  parseQuestionExcelBuffer,
  type ValidatedImportQuestionRow,
} from '../../utils/questionExcel';
import {
  BANK_EDUCATION_UNITS,
  type AcademicYear,
  type BankEducationUnit,
  type Question,
  type QuestionBank,
  type Semester,
} from '../../types';

export function QuestionBanksPage() {
  const { user, brand } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState<string>('Semua');
  const [statusFilter, setStatusFilter] = useState<string>('Semua');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<QuestionBank | null>(null);
  const [formState, setFormState] = useState({
    code: '',
    name: '',
    exam_title: '',
    description: '',
    unit: 'SD' as BankEducationUnit,
    subject: '',
    class_name: '',
    academic_year_id: '',
    semester_id: '',
    kkm: 75,
    status: 'aktif' as 'aktif' | 'draft' | 'arsip',
  });

  const [deleteTarget, setDeleteTarget] = useState<QuestionBank | null>(null);
  const [previewBank, setPreviewBank] = useState<{
    bank: QuestionBank;
    questions: Question[];
  } | null>(null);
  const [importTargetBank, setImportTargetBank] = useState<QuestionBank | null>(null);
  const [importRows, setImportRows] = useState<ValidatedImportQuestionRow[]>([]);
  const [importing, setImporting] = useState(false);

  const fetchBanks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        question_banks: QuestionBank[];
        academic_years: AcademicYear[];
        semesters: Semester[];
      }>('/api/question-banks');
      setBanks(res.question_banks);
      setAcademicYears(res.academic_years);
      setSemesters(res.semesters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat bank soal.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBanks();
  }, [fetchBanks]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return banks.filter((b) => {
      if (unitFilter !== 'Semua' && b.unit !== unitFilter) return false;
      if (statusFilter !== 'Semua' && b.status !== statusFilter) return false;
      if (
        q &&
        !b.name.toLowerCase().includes(q) &&
        !b.code.toLowerCase().includes(q) &&
        !b.subject.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [banks, unitFilter, statusFilter, search]);

  const openCreate = () => {
    const activeYear = academicYears.find((y) => y.is_active) || academicYears[0];
    const activeSem =
      semesters.find((s) => s.academic_year_id === activeYear?.id && s.is_active) ||
      semesters[0];
    setEditing(null);
    setFormState({
      code: '',
      name: '',
      exam_title: '',
      description: '',
      unit: user?.unit && user.unit !== 'Semua Unit' ? user.unit : 'SD',
      subject: '',
      class_name: '',
      academic_year_id: activeYear?.id || '',
      semester_id: activeSem?.id || '',
      kkm: 75,
      status: 'aktif',
    });
    setFormOpen(true);
  };

  const openEdit = (b: QuestionBank) => {
    setEditing(b);
    setFormState({
      code: b.code,
      name: b.name,
      exam_title: b.exam_title,
      description: b.description,
      unit: b.unit,
      subject: b.subject,
      class_name: b.class_name,
      academic_year_id: b.academic_year_id,
      semester_id: b.semester_id,
      kkm: b.kkm,
      status: b.status,
    });
    setFormOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/question-banks/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(formState),
        });
        showToast('Bank soal diperbarui', 'success');
      } else {
        await apiFetch('/api/question-banks', {
          method: 'POST',
          body: JSON.stringify(formState),
        });
        showToast('Bank soal baru dibuat', 'success');
      }
      setFormOpen(false);
      fetchBanks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan bank soal', 'error');
    }
  };

  const handleDuplicate = async (b: QuestionBank) => {
    try {
      await apiFetch(`/api/question-banks/${b.id}/duplicate`, { method: 'POST' });
      showToast(`Bank soal "${b.name}" berhasil diduplikasi`, 'success');
      fetchBanks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menduplikasi bank soal', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/question-banks/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`Bank soal "${deleteTarget.name}" dihapus`, 'success');
      setDeleteTarget(null);
      fetchBanks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus bank soal', 'error');
    }
  };

  const handlePreview = async (b: QuestionBank) => {
    try {
      const res = await apiFetch<{ bank: QuestionBank; questions: Question[] }>(
        `/api/question-banks/${b.id}/questions`,
      );
      setPreviewBank(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat preview soal', 'error');
    }
  };

  const handleDownloadTemplate = () => {
    downloadQuestionTemplateExcel();
    showToast('Template Excel butir soal berhasil diunduh', 'success');
  };

  const handleExportExcel = async (b: QuestionBank) => {
    try {
      const res = await apiFetch<{ bank: QuestionBank; questions: Question[] }>(
        `/api/question-banks/${b.id}/questions`,
      );
      if (res.questions.length === 0) {
        showToast('Belum ada soal di bank soal ini untuk diekspor', 'warning');
        return;
      }
      exportQuestionsToExcel(b, res.questions);
      showToast('Bank soal berhasil diekspor ke Excel', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengekspor bank soal', 'error');
    }
  };

  const handleDownloadExamDoc = async (b: QuestionBank, includeKeys: boolean) => {
    try {
      const res = await apiFetch<{ bank: QuestionBank; questions: Question[] }>(
        `/api/question-banks/${b.id}/questions`,
      );
      if (res.questions.length === 0) {
        showToast('Belum ada soal di bank soal ini untuk diunduh', 'warning');
        return;
      }
      downloadExamPaperDoc({
        bank: res.bank,
        questions: res.questions,
        brand: toExportBrand(null, brand),
        includeKeys,
      });
      showToast(
        includeKeys
          ? 'Naskah soal dan kunci jawaban (.doc) berhasil diunduh'
          : 'Naskah soal ujian (.doc) berhasil diunduh',
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunduh naskah soal', 'error');
    }
  };

  const handleImportQuestionsExcel = async (
    e: ChangeEvent<HTMLInputElement>,
    bank: QuestionBank,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseQuestionExcelBuffer(buf);
      if (parsed.length === 0) {
        showToast('Tidak ada baris soal ditemukan di file Excel', 'warning');
        return;
      }
      setImportTargetBank(bank);
      setImportRows(parsed);
    } catch {
      showToast('Gagal membaca file Excel soal', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!importTargetBank) return;
    const validQuestions = importRows.filter((r) => r.isValid).map((r) => r.data);
    if (validQuestions.length === 0) {
      showToast('Tidak ada soal valid untuk diimpor', 'warning');
      return;
    }
    setImporting(true);
    try {
      const res = await apiFetch<{ added: number }>(
        `/api/question-banks/${importTargetBank.id}/questions/import`,
        {
          method: 'POST',
          body: JSON.stringify({ questions: validQuestions }),
        },
      );
      showToast(`${res.added} soal berhasil diimpor ke ${importTargetBank.name}`, 'success');
      setImportTargetBank(null);
      setImportRows([]);
      fetchBanks();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengimpor soal dari Excel', 'error');
    } finally {
      setImporting(false);
    }
  };

  const columns: TableColumn<QuestionBank>[] = [
    {
      key: 'bank',
      header: 'Nama & Kode Bank Soal',
      render: (b) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-slate-100">{b.name}</p>
          <p className="text-xs text-slate-500">
            <span className="font-mono">{b.code}</span> · {b.exam_title}
          </p>
        </div>
      ),
    },
    {
      key: 'unit',
      header: 'Unit / Mapel / Kelas',
      render: (b) => (
        <span className="text-xs text-slate-700 dark:text-slate-300">
          {b.unit} · {b.subject} · {b.class_name}
        </span>
      ),
    },
    {
      key: 'kkm',
      header: 'KKM',
      align: 'right',
      render: (b) => <span className="font-semibold tabular-nums">{b.kkm}</span>,
    },
    {
      key: 'count',
      header: 'Jumlah Soal',
      align: 'right',
      render: (b) => <span className="font-semibold tabular-nums">{b.question_count ?? 0}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (b) => (
        <span
          className={`text-xs font-semibold capitalize ${
            b.status === 'aktif'
              ? 'text-emerald-700 dark:text-emerald-400'
              : b.status === 'draft'
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-slate-500'
          }`}
        >
          {b.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (b) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => navigate(`/bank-soal/${b.id}`)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white whitespace-nowrap"
          >
            Kelola Soal
          </button>
          <button
            type="button"
            onClick={() => handlePreview(b)}
            aria-label={`Preview ${b.name}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleDownloadExamDoc(b, false)}
            aria-label={`Unduh Naskah Soal ${b.name}`}
            title="Unduh Naskah Soal (.doc)"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <FileText className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
          </button>
          <button
            type="button"
            onClick={() => handleExportExcel(b)}
            aria-label={`Export Excel ${b.name}`}
            title="Export Excel (.xlsx)"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <label
            aria-label={`Import soal ke ${b.name}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={(e) => handleImportQuestionsExcel(e, b)}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={() => handleDuplicate(b)}
            aria-label={`Duplikasi ${b.name}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => openEdit(b)}
            aria-label={`Edit ${b.name}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(b)}
            aria-label={`Hapus ${b.name}`}
            className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Bank Soal Ujian
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola paket soal, KKM, duplikasi, impor/ekspor Excel, dan 6 tipe butir soal.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>Template Soal</span>
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Bank Soal</span>
          </button>
        </div>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(b) => b.id}
        loading={loading}
        error={error}
        onRetry={fetchBanks}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari kode, nama bank soal, atau mata pelajaran..."
        filters={
          <>
            {user?.unit === 'Semua Unit' && (
              <select
                aria-label="Filter Unit Bank Soal"
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Semua">Filter: Semua Unit</option>
                {BANK_EDUCATION_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u === 'Semua Unit' ? 'Lintas Unit (Semua Unit)' : u}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter Status Bank Soal"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Semua">Semua Status</option>
              <option value="aktif">Aktif</option>
              <option value="draft">Draft</option>
              <option value="arsip">Arsip</option>
            </select>
          </>
        }
      />

      {/* Add / Edit Bank Soal Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Bank Soal' : 'Buat Bank Soal Baru'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1">Kode Bank Soal</label>
              <input
                type="text"
                required
                placeholder="Contoh: BS-SD-MTK6"
                value={formState.code}
                onChange={(e) => setFormState({ ...formState, code: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Nama Bank Soal</label>
              <input
                type="text"
                required
                value={formState.name}
                onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Nama Ujian</label>
              <input
                type="text"
                required
                value={formState.exam_title}
                onChange={(e) => setFormState({ ...formState, exam_title: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Unit Pendidikan</label>
              <select
                value={formState.unit}
                onChange={(e) =>
                  setFormState({ ...formState, unit: e.target.value as BankEducationUnit })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {BANK_EDUCATION_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u === 'Semua Unit'
                      ? 'Semua Unit (Lintas Unit: Pra Dasar, SD, SMP, SMA)'
                      : u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Mata Pelajaran</label>
              <input
                type="text"
                required
                value={formState.subject}
                onChange={(e) => setFormState({ ...formState, subject: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Kelas (Opsional)</label>
              <input
                type="text"
                placeholder="Contoh: 6A atau kosongkan (Umum)"
                value={formState.class_name}
                onChange={(e) => setFormState({ ...formState, class_name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">KKM (0–100)</label>
              <input
                type="number"
                min={0}
                max={100}
                required
                value={formState.kkm}
                onChange={(e) => setFormState({ ...formState, kkm: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tahun Ajaran</label>
              <select
                value={formState.academic_year_id}
                onChange={(e) => setFormState({ ...formState, academic_year_id: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {academicYears.map((ay) => (
                  <option key={ay.id} value={ay.id}>
                    {ay.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Semester</label>
              <select
                value={formState.semester_id}
                onChange={(e) => setFormState({ ...formState, semester_id: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status Bank Soal</label>
              <select
                value={formState.status}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    status: e.target.value as 'aktif' | 'draft' | 'arsip',
                  })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="aktif">Aktif</option>
                <option value="draft">Draft</option>
                <option value="arsip">Arsip</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Deskripsi</label>
              <textarea
                rows={2}
                value={formState.description}
                onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              Simpan Bank Soal
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewBank)}
        onClose={() => setPreviewBank(null)}
        title={`Preview Soal: ${previewBank?.bank.name || ''}`}
        subtitle={`${previewBank?.questions.length || 0} soal · KKM ${previewBank?.bank.kkm ?? 75}`}
        size="lg"
        footer={
          previewBank && (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {previewBank.questions.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      downloadExamPaperDoc({
                        bank: previewBank.bank,
                        questions: previewBank.questions,
                        brand: toExportBrand(null, brand),
                        includeKeys: false,
                      });
                      showToast('Naskah soal ujian (.doc) berhasil diunduh', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                    <span>Unduh Soal (.doc)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadExamPaperDoc({
                        bank: previewBank.bank,
                        questions: previewBank.questions,
                        brand: toExportBrand(null, brand),
                        includeKeys: true,
                      });
                      showToast('Naskah soal + kunci (.doc) berhasil diunduh', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Soal + Kunci (.doc)</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  const bankId = previewBank.bank.id;
                  setPreviewBank(null);
                  navigate(`/bank-soal/${bankId}`);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>Buka Editor Soal</span>
              </button>
            </div>
          )
        }
      >
        <div className="space-y-4">
          {previewBank?.questions.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-6">
              Belum ada soal pada bank soal ini.
            </p>
          ) : (
            previewBank?.questions.map((q, idx) => (
              <div
                key={q.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    Soal {idx + 1} · {q.question_type.replace(/_/g, ' ')}
                  </span>
                  <span className="tabular-nums">
                    Bobot: {q.weight} · {q.difficulty}
                  </span>
                </div>
                <RichTextContent
                  html={q.prompt}
                  className="text-sm font-medium text-slate-900 dark:text-slate-100"
                />
                {q.options.length > 0 && (
                  <ul className="space-y-1 text-xs pl-1">
                    {q.options.map((o) => (
                      <li
                        key={o.id}
                        className={
                          o.is_correct
                            ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            : 'text-slate-600 dark:text-slate-400'
                        }
                      >
                        <span className="inline-flex items-start gap-1.5">
                          <span className="font-semibold shrink-0">{o.label}.</span>
                          <RichTextContent inline html={o.option_text} />
                          {o.match_target ? <span>→ {o.match_target}</span> : null}
                          {o.is_correct ? <span>(Benar)</span> : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {q.correct_answer && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Kunci / Kata Kunci: {String(q.correct_answer)}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Bank Soal"
        description={`Menghapus "${deleteTarget?.name}" akan ikut menghapus seluruh butir soal di dalamnya. Lanjutkan?`}
        confirmLabel="Hapus Bank Soal"
      />

      <QuestionImportModal
        open={Boolean(importTargetBank)}
        bankName={importTargetBank?.name || ''}
        rows={importRows}
        importing={importing}
        onClose={() => {
          setImportTargetBank(null);
          setImportRows([]);
        }}
        onConfirmImport={handleConfirmImport}
        onDownloadTemplate={handleDownloadTemplate}
      />
    </div>
  );
}
