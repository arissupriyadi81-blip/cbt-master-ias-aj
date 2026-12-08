import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Edit2, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { DataTable, type TableColumn } from '../../components/common/DataTable';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import {
  EDUCATION_UNITS,
  type AcademicYear,
  type EducationUnit,
  type ExamSchedule,
  type ExamScheduleStatus,
  type QuestionBank,
  type Semester,
} from '../../types';

export function SchedulesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
  const [banks, setBanks] = useState<QuestionBank[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState('Semua');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ExamSchedule | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExamSchedule | null>(null);

  const [formState, setFormState] = useState({
    name: '',
    bank_id: '',
    exam_type: 'Penilaian Akhir Semester',
    unit: 'SD' as EducationUnit,
    target_classes_text: '',
    academic_year_id: '',
    semester_id: '',
    exam_date: new Date().toISOString().slice(0, 10),
    start_time: '07:30',
    end_time: '12:00',
    duration_minutes: 60,
    status: 'terjadwal' as ExamScheduleStatus,
    require_token: true,
    shuffle_questions: true,
    shuffle_options: true,
    show_results: true,
    show_explanation: false,
    max_attempts: 1,
    auto_save: true,
    kkm_override: '',
    allow_navigation_jump: true,
    detect_tab_switch: true,
    detect_focus_loss: true,
    block_copy_paste: true,
    block_right_click: true,
    require_fullscreen: false,
    detect_fullscreen_exit: true,
    max_violations: 3,
  });

  const fetchSchedules = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        schedules: ExamSchedule[];
        question_banks: QuestionBank[];
        academic_years: AcademicYear[];
        semesters: Semester[];
      }>('/api/schedules');
      setSchedules(res.schedules);
      setBanks(res.question_banks);
      setAcademicYears(res.academic_years);
      setSemesters(res.semesters);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat jadwal ujian.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSchedules();
  }, [fetchSchedules]);

  const bankMap = useMemo(() => new Map(banks.map((b) => [b.id, b])), [banks]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return schedules.filter((s) => {
      if (unitFilter !== 'Semua' && s.unit !== unitFilter) return false;
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.exam_type.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [schedules, unitFilter, search]);

  const openCreate = () => {
    const activeAy = academicYears.find((y) => y.is_active) || academicYears[0];
    const activeSem =
      semesters.find((s) => s.academic_year_id === activeAy?.id && s.is_active) || semesters[0];
    const defaultUnit = user?.unit && user.unit !== 'Semua Unit' ? user.unit : 'SD';
    const matchingBank = banks.find((b) => b.unit === defaultUnit) || banks[0];

    setEditing(null);
    setFormState({
      name: '',
      bank_id: matchingBank?.id || '',
      exam_type: 'Penilaian Akhir Semester',
      unit: defaultUnit,
      target_classes_text: matchingBank?.class_name || '',
      academic_year_id: activeAy?.id || '',
      semester_id: activeSem?.id || '',
      exam_date: new Date().toISOString().slice(0, 10),
      start_time: '07:30',
      end_time: '15:00',
      duration_minutes: 60,
      status: 'berlangsung',
      require_token: true,
      shuffle_questions: true,
      shuffle_options: true,
      show_results: true,
      show_explanation: false,
      max_attempts: 1,
      auto_save: true,
      kkm_override: '',
      allow_navigation_jump: true,
      detect_tab_switch: true,
      detect_focus_loss: true,
      block_copy_paste: true,
      block_right_click: true,
      require_fullscreen: false,
      detect_fullscreen_exit: true,
      max_violations: 3,
    });
    setFormOpen(true);
  };

  const openEdit = (s: ExamSchedule) => {
    setEditing(s);
    setFormState({
      name: s.name,
      bank_id: s.bank_id,
      exam_type: s.exam_type,
      unit: s.unit,
      target_classes_text: s.target_classes.join(', '),
      academic_year_id: s.academic_year_id,
      semester_id: s.semester_id,
      exam_date: s.exam_date,
      start_time: s.start_time,
      end_time: s.end_time,
      duration_minutes: s.duration_minutes,
      status: s.status,
      require_token: s.require_token,
      shuffle_questions: s.shuffle_questions,
      shuffle_options: s.shuffle_options,
      show_results: s.show_results,
      show_explanation: s.show_explanation,
      max_attempts: s.max_attempts,
      auto_save: s.auto_save,
      kkm_override: s.kkm_override !== null ? String(s.kkm_override) : '',
      allow_navigation_jump: s.allow_navigation_jump,
      detect_tab_switch: s.anti_cheat.detect_tab_switch,
      detect_focus_loss: s.anti_cheat.detect_focus_loss,
      block_copy_paste: s.anti_cheat.block_copy_paste,
      block_right_click: s.anti_cheat.block_right_click,
      require_fullscreen: s.anti_cheat.require_fullscreen,
      detect_fullscreen_exit: s.anti_cheat.detect_fullscreen_exit,
      max_violations: s.anti_cheat.max_violations,
    });
    setFormOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const payload = {
      name: formState.name,
      bank_id: formState.bank_id,
      exam_type: formState.exam_type,
      unit: formState.unit,
      target_classes: formState.target_classes_text
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean),
      academic_year_id: formState.academic_year_id,
      semester_id: formState.semester_id,
      exam_date: formState.exam_date,
      start_time: formState.start_time,
      end_time: formState.end_time,
      duration_minutes: formState.duration_minutes,
      status: formState.status,
      require_token: formState.require_token,
      shuffle_questions: formState.shuffle_questions,
      shuffle_options: formState.shuffle_options,
      show_results: formState.show_results,
      show_explanation: formState.show_explanation,
      max_attempts: formState.max_attempts,
      auto_save: formState.auto_save,
      kkm_override: formState.kkm_override !== '' ? Number(formState.kkm_override) : null,
      allow_navigation_jump: formState.allow_navigation_jump,
      anti_cheat: {
        detect_tab_switch: formState.detect_tab_switch,
        detect_focus_loss: formState.detect_focus_loss,
        block_copy_paste: formState.block_copy_paste,
        block_right_click: formState.block_right_click,
        require_fullscreen: formState.require_fullscreen,
        detect_fullscreen_exit: formState.detect_fullscreen_exit,
        max_violations: formState.max_violations,
      },
    };

    try {
      if (editing) {
        await apiFetch(`/api/schedules/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Jadwal ujian diperbarui', 'success');
      } else {
        await apiFetch('/api/schedules', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Jadwal ujian baru berhasil dibuat', 'success');
      }
      setFormOpen(false);
      fetchSchedules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan jadwal', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/schedules/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`Jadwal "${deleteTarget.name}" dihapus`, 'success');
      setDeleteTarget(null);
      fetchSchedules();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus jadwal', 'error');
    }
  };

  const columns: TableColumn<ExamSchedule>[] = [
    {
      key: 'name',
      header: 'Nama Ujian & Bank Soal',
      render: (s) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-slate-100">{s.name}</p>
          <p className="text-xs text-slate-500">
            {bankMap.get(s.bank_id)?.name || s.bank_id} · {s.exam_type}
          </p>
        </div>
      ),
    },
    {
      key: 'unit',
      header: 'Unit & Kelas',
      render: (s) => (
        <span className="text-xs">
          {s.unit} · {s.target_classes.length ? s.target_classes.join(', ') : 'Semua Kelas'}
        </span>
      ),
    },
    {
      key: 'time',
      header: 'Waktu & Durasi',
      render: (s) => (
        <div className="text-xs tabular-nums">
          <p>{s.exam_date}</p>
          <p className="text-slate-500">
            {s.start_time}–{s.end_time} ({s.duration_minutes} mnt)
          </p>
        </div>
      ),
    },
    {
      key: 'config',
      header: 'Pengaturan',
      render: (s) => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {s.require_token ? 'Token' : 'Tanpa Token'} · Batas Pelanggaran {s.anti_cheat.max_violations}x
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <span
          className={`text-xs font-semibold capitalize ${
            s.status === 'berlangsung'
              ? 'text-emerald-700 dark:text-emerald-400'
              : s.status === 'terjadwal'
                ? 'text-sky-700 dark:text-sky-400'
                : 'text-slate-500'
          }`}
        >
          {s.status}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (s) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openEdit(s)}
            aria-label={`Edit jadwal ${s.name}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(s)}
            aria-label={`Hapus jadwal ${s.name}`}
            className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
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
            Jadwal &amp; Konfigurasi Ujian
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Atur jadwal ujian, pengacakan soal, KKM, tampilan hasil, dan pencegahan kecurangan.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Buat Jadwal Ujian</span>
        </button>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(s) => s.id}
        loading={loading}
        error={error}
        onRetry={fetchSchedules}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama ujian atau jenis ujian..."
        filters={
          user?.unit === 'Semua Unit' && (
            <select
              aria-label="Filter Unit Jadwal"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Semua">Semua Unit</option>
              {EDUCATION_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          )
        }
      />

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Jadwal Ujian' : 'Buat Jadwal Ujian Baru'}
        size="xl"
      >
        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Nama Ujian</label>
              <input
                type="text"
                required
                value={formState.name}
                onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Jenis Ujian</label>
              <input
                type="text"
                required
                value={formState.exam_type}
                onChange={(e) => setFormState({ ...formState, exam_type: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Unit Pendidikan</label>
              <select
                value={formState.unit}
                onChange={(e) =>
                  setFormState({ ...formState, unit: e.target.value as EducationUnit })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {EDUCATION_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Bank Soal</label>
              <select
                required
                value={formState.bank_id}
                onChange={(e) => setFormState({ ...formState, bank_id: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Pilih Bank Soal</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.unit} - {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Kelas Peserta (pisahkan koma)
              </label>
              <input
                type="text"
                placeholder="Contoh: 6A, 6B (kosong = semua)"
                value={formState.target_classes_text}
                onChange={(e) =>
                  setFormState({ ...formState, target_classes_text: e.target.value })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Tanggal Ujian</label>
              <input
                type="date"
                required
                value={formState.exam_date}
                onChange={(e) => setFormState({ ...formState, exam_date: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Waktu Mulai</label>
              <input
                type="time"
                required
                value={formState.start_time}
                onChange={(e) => setFormState({ ...formState, start_time: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Waktu Selesai</label>
              <input
                type="time"
                required
                value={formState.end_time}
                onChange={(e) => setFormState({ ...formState, end_time: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Durasi Ujian (Menit)</label>
              <input
                type="number"
                min={5}
                required
                value={formState.duration_minutes}
                onChange={(e) =>
                  setFormState({ ...formState, duration_minutes: Number(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status Ujian</label>
              <select
                value={formState.status}
                onChange={(e) =>
                  setFormState({ ...formState, status: e.target.value as ExamScheduleStatus })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="draft">Draft</option>
                <option value="terjadwal">Terjadwal</option>
                <option value="berlangsung">Berlangsung</option>
                <option value="selesai">Selesai</option>
                <option value="arsip">Arsip</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Batas Percobaan &amp; KKM Khusus
              </label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  title="Batas Percobaan"
                  value={formState.max_attempts}
                  onChange={(e) =>
                    setFormState({ ...formState, max_attempts: Number(e.target.value) })
                  }
                  className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="KKM (opsional)"
                  value={formState.kkm_override}
                  onChange={(e) => setFormState({ ...formState, kkm_override: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          </div>

          {/* Exam Options */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Pengaturan Pelaksanaan Ujian
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {[
                { key: 'require_token', label: 'Wajib Token Ujian' },
                { key: 'shuffle_questions', label: 'Acak Urutan Soal' },
                { key: 'shuffle_options', label: 'Acak Opsi Jawaban' },
                { key: 'show_results', label: 'Tampilkan Hasil ke Peserta' },
                { key: 'show_explanation', label: 'Tampilkan Pembahasan' },
                { key: 'auto_save', label: 'Simpan Jawaban Otomatis' },
                { key: 'allow_navigation_jump', label: 'Izinkan Lompat Nomor Soal' },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formState[opt.key as keyof typeof formState])}
                    onChange={(e) =>
                      setFormState({ ...formState, [opt.key]: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Anti-Cheat Settings */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-600" />
                  <span>Pengaturan Anti-Curang (Berbasis Browser)</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Berfungsi sebagai sistem pencegahan dan pencatatan pelanggaran aktivitas browser peserta.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs shrink-0">
                <label htmlFor="max-viol" className="font-medium">
                  Batas Blokir:
                </label>
                <input
                  id="max-viol"
                  type="number"
                  min={1}
                  max={20}
                  value={formState.max_violations}
                  onChange={(e) =>
                    setFormState({ ...formState, max_violations: Number(e.target.value) })
                  }
                  className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
              {[
                { key: 'detect_tab_switch', label: 'Deteksi Perpindahan Tab' },
                { key: 'detect_focus_loss', label: 'Deteksi Kehilangan Fokus' },
                { key: 'block_copy_paste', label: 'Blokir Copy & Paste' },
                { key: 'block_right_click', label: 'Blokir Klik Kanan' },
                { key: 'require_fullscreen', label: 'Wajib Mode Layar Penuh' },
                { key: 'detect_fullscreen_exit', label: 'Deteksi Keluar Layar Penuh' },
              ].map((opt) => (
                <label key={opt.key} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formState[opt.key as keyof typeof formState])}
                    onChange={(e) =>
                      setFormState({ ...formState, [opt.key]: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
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
              Simpan Jadwal
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Jadwal Ujian"
        description={`Yakin ingin menghapus jadwal "${deleteTarget?.name}"?`}
        confirmLabel="Hapus Jadwal"
      />
    </div>
  );
}
