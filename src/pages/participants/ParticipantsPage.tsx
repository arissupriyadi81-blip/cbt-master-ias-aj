import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  Edit2,
  FileSpreadsheet,
  KeyRound,
  Plus,
  Power,
  Trash2,
  Upload,
} from 'lucide-react';
import { DataTable, type TableColumn } from '../../components/common/DataTable';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import {
  validateParticipantImportRows,
  type RawImportParticipantRow,
  type ValidatedImportParticipantRow,
} from '../../utils/examLogic';
import {
  EDUCATION_UNITS,
  type EducationUnit,
  type Participant,
  type ParticipantCategory,
} from '../../types';

export function ParticipantsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const canModify = user?.role === 'administrator' || user?.role === 'operator';

  const [participants, setParticipants] = useState<Participant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [unitFilter, setUnitFilter] = useState<string>('Semua');
  const [classFilter, setClassFilter] = useState<string>('Semua');
  const [categoryFilter, setCategoryFilter] = useState<string>('Semua');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Participant | null>(null);
  const [formState, setFormState] = useState({
    full_name: '',
    participant_code: '',
    unit: 'SD' as EducationUnit,
    class_name: '',
    category: 'Siswa' as ParticipantCategory,
    username: '',
    password: '',
    is_active: true,
  });

  const [resetTarget, setResetTarget] = useState<Participant | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Participant | null>(null);

  // Excel Import State
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ValidatedImportParticipantRow[]>([]);
  const [importing, setImporting] = useState(false);

  const fetchParticipants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ participants: Participant[] }>('/api/participants');
      setParticipants(res.participants);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data peserta.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchParticipants();
  }, [fetchParticipants]);

  const availableClasses = useMemo(() => {
    const classes = new Set<string>();
    for (const p of participants) {
      if (p.class_name && (unitFilter === 'Semua' || p.unit === unitFilter)) {
        classes.add(p.class_name);
      }
    }
    return Array.from(classes).sort();
  }, [participants, unitFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return participants.filter((p) => {
      if (unitFilter !== 'Semua' && p.unit !== unitFilter) return false;
      if (classFilter !== 'Semua' && p.class_name !== classFilter) return false;
      if (categoryFilter !== 'Semua' && p.category !== categoryFilter) return false;
      if (
        q &&
        !p.full_name.toLowerCase().includes(q) &&
        !p.participant_code.toLowerCase().includes(q) &&
        !p.username.toLowerCase().includes(q) &&
        !p.class_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [participants, unitFilter, classFilter, categoryFilter, search]);

  const openCreate = () => {
    setEditing(null);
    setFormState({
      full_name: '',
      participant_code: '',
      unit: user?.unit && user.unit !== 'Semua Unit' ? user.unit : 'SD',
      class_name: '',
      category: 'Siswa',
      username: '',
      password: '',
      is_active: true,
    });
    setFormOpen(true);
  };

  const openEdit = (p: Participant) => {
    setEditing(p);
    setFormState({
      full_name: p.full_name,
      participant_code: p.participant_code,
      unit: p.unit,
      class_name: p.class_name,
      category: p.category,
      username: p.username,
      password: '',
      is_active: p.is_active,
    });
    setFormOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/participants/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            full_name: formState.full_name,
            participant_code: formState.participant_code,
            unit: formState.unit,
            class_name: formState.class_name,
            category: formState.category,
            username: formState.username,
            is_active: formState.is_active,
            ...(formState.password ? { password: formState.password } : {}),
          }),
        });
        showToast('Data peserta diperbarui', 'success');
      } else {
        await apiFetch('/api/participants', {
          method: 'POST',
          body: JSON.stringify(formState),
        });
        showToast('Peserta baru ditambahkan', 'success');
      }
      setFormOpen(false);
      fetchParticipants();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan peserta', 'error');
    }
  };

  const handleToggleActive = async (p: Participant) => {
    try {
      await apiFetch(`/api/participants/${p.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !p.is_active }),
      });
      showToast(
        `Akun ${p.full_name} ${p.is_active ? 'dinonaktifkan' : 'diaktifkan'}`,
        'success',
      );
      fetchParticipants();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status', 'error');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      await apiFetch(`/api/participants/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ new_password: newPassword }),
      });
      showToast(`Kata sandi ${resetTarget.full_name} direset`, 'success');
      setResetTarget(null);
      setNewPassword('');
      fetchParticipants();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mereset kata sandi', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/participants/${deleteTarget.id}`, { method: 'DELETE' });
      showToast(`Peserta ${deleteTarget.full_name} dihapus`, 'success');
      setDeleteTarget(null);
      fetchParticipants();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus peserta', 'error');
    }
  };

  const handleDownloadTemplate = () => {
    const sampleData = [
      {
        nama_lengkap: 'Ahmad Zaki Ramadhan',
        kode_peserta: 'SD-2026-101',
        unit_pendidikan: 'SD',
        kelas: '6B',
        status_peserta: 'Siswa',
        username: 'zaki.sd6b',
        password: 'Ujian2026!',
        status_akun: 'Aktif',
      },
      {
        nama_lengkap: 'Ustadz Ridwan Kamil, S.Pd.',
        kode_peserta: 'SMP-GR-102',
        unit_pendidikan: 'SMP',
        kelas: '',
        status_peserta: 'Guru',
        username: 'ridwan.guru',
        password: 'Ujian2026!',
        status_akun: 'Aktif',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template Peserta');
    XLSX.writeFile(wb, 'Template_Import_Peserta_Al_Jannah.xlsx');
    showToast('Template Excel berhasil diunduh', 'info');
  };

  const handleExcelFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const jsonRows = XLSX.utils.sheet_to_json<RawImportParticipantRow>(firstSheet, { defval: '' });
      const validated = validateParticipantImportRows(jsonRows, participants);
      setImportRows(validated);
      setImportOpen(true);
    } catch {
      showToast('Gagal membaca file Excel. Pastikan format .xlsx atau .xls valid.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const validImportCount = useMemo(
    () => importRows.filter((r) => r.isValid).length,
    [importRows],
  );
  const invalidImportCount = importRows.length - validImportCount;

  const handleConfirmImport = async () => {
    const validPayload = importRows.filter((r) => r.isValid).map((r) => r.data);
    if (validPayload.length === 0) {
      showToast('Tidak ada baris valid untuk disimpan.', 'warning');
      return;
    }
    setImporting(true);
    try {
      const res = await apiFetch<{ inserted: number }>('/api/participants/import', {
        method: 'POST',
        body: JSON.stringify({ rows: validPayload }),
      });
      showToast(`${res.inserted} peserta berhasil diimpor`, 'success');
      setImportOpen(false);
      setImportRows([]);
      fetchParticipants();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengimpor peserta', 'error');
    } finally {
      setImporting(false);
    }
  };

  const columns: TableColumn<Participant>[] = [
    {
      key: 'name',
      header: 'Nama Lengkap',
      render: (p) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-slate-100">{p.full_name}</p>
          <p className="text-xs text-slate-500 font-mono">{p.participant_code}</p>
        </div>
      ),
    },
    {
      key: 'unit',
      header: 'Unit & Kelas',
      render: (p) => (
        <span className="text-xs text-slate-700 dark:text-slate-300">
          {p.class_name ? `${p.unit} · ${p.class_name}` : p.unit}
        </span>
      ),
    },
    {
      key: 'category',
      header: 'Status Peserta',
      render: (p) => <span className="text-xs font-medium">{p.category}</span>,
    },
    {
      key: 'username',
      header: 'Username & Kredensial',
      render: (p) => (
        <div>
          <p className="text-xs font-mono text-slate-800 dark:text-slate-200">{p.username}</p>
          <p className="text-[11px] text-slate-500">
            {p.has_password ? 'Password terenkripsi aktif' : 'Belum ada password'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status Akun',
      render: (p) => (
        <span
          className={`text-xs font-semibold ${
            p.is_active
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-red-600 dark:text-red-400'
          }`}
        >
          {p.is_active ? 'Aktif' : 'Nonaktif'}
        </span>
      ),
    },
    ...(canModify
      ? [
          {
            key: 'actions',
            header: 'Aksi',
            align: 'right' as const,
            render: (p: Participant) => (
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => openEdit(p)}
                  aria-label={`Edit ${p.full_name}`}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResetTarget(p);
                    setNewPassword('');
                  }}
                  aria-label={`Reset kata sandi ${p.full_name}`}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleActive(p)}
                  aria-label={`${p.is_active ? 'Nonaktifkan' : 'Aktifkan'} ${p.full_name}`}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Power className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(p)}
                  aria-label={`Hapus ${p.full_name}`}
                  className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Data Peserta Ujian
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola siswa dan guru peserta ujian lintas unit Pra Dasar, SD, SMP, dan SMA.
          </p>
        </div>

        {canModify && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Template Excel</span>
            </button>

            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Import Excel</span>
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={handleExcelFile}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Peserta</span>
            </button>
          </div>
        )}
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(p) => p.id}
        loading={loading}
        error={error}
        onRetry={fetchParticipants}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama, kode peserta, username..."
        filters={
          <>
            {user?.unit === 'Semua Unit' && (
              <select
                aria-label="Filter Unit Peserta"
                value={unitFilter}
                onChange={(e) => {
                  setUnitFilter(e.target.value);
                  setClassFilter('Semua');
                }}
                className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Semua">Semua Unit</option>
                {EDUCATION_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label="Filter Kelas Peserta"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Semua">Semua Kelas</option>
              {availableClasses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter Status Siswa atau Guru"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Semua">Siswa &amp; Guru</option>
              <option value="Siswa">Siswa</option>
              <option value="Guru">Guru</option>
            </select>
          </>
        }
      />

      {/* Add/Edit Participant Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Peserta Ujian' : 'Tambah Peserta Ujian'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium mb-1">Nama Lengkap</label>
              <input
                type="text"
                required
                value={formState.full_name}
                onChange={(e) => setFormState({ ...formState, full_name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Kode Peserta</label>
              <input
                type="text"
                required
                placeholder="Contoh: SD-2026-005"
                value={formState.participant_code}
                onChange={(e) => setFormState({ ...formState, participant_code: e.target.value })}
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
              <label htmlFor="prt-category" className="block text-xs font-medium mb-1">
                Status Peserta
              </label>
              <select
                id="prt-category"
                value={formState.category}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    category: e.target.value as ParticipantCategory,
                  })
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Siswa">Siswa</option>
                <option value="Guru">Guru</option>
              </select>
            </div>
            <div>
              <label htmlFor="prt-class" className="block text-xs font-medium mb-1">
                {formState.category === 'Guru' ? 'Kelas (Opsional)' : 'Kelas'}
              </label>
              <input
                id="prt-class"
                type="text"
                required={formState.category === 'Siswa'}
                placeholder={
                  formState.category === 'Guru'
                    ? 'Opsional (boleh dikosongkan)'
                    : 'Ketik kelas, contoh: 6A, 9B, TK B1'
                }
                value={formState.class_name}
                onChange={(e) => setFormState({ ...formState, class_name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Username</label>
              <input
                type="text"
                required
                value={formState.username}
                onChange={(e) => setFormState({ ...formState, username: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                {editing ? 'Password Baru (opsional)' : 'Password Awal (min. 6 karakter)'}
              </label>
              <input
                type="password"
                minLength={6}
                required={!editing}
                value={formState.password}
                onChange={(e) => setFormState({ ...formState, password: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="prt-active"
              type="checkbox"
              checked={formState.is_active}
              onChange={(e) => setFormState({ ...formState, is_active: e.target.checked })}
              className="rounded border-slate-300"
            />
            <label htmlFor="prt-active" className="text-xs font-medium">
              Akun Aktif
            </label>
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
              Simpan Peserta
            </button>
          </div>
        </form>
      </Modal>

      {/* Excel Import Preview Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Preview Import Peserta dari Excel"
        subtitle="Periksa validitas baris data sebelum disimpan ke database."
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setImportOpen(false);
                setImportRows([]);
              }}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Batalkan Import
            </button>
            <button
              type="button"
              onClick={handleConfirmImport}
              disabled={importing || validImportCount === 0}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50"
            >
              {importing
                ? 'Menyimpan...'
                : invalidImportCount > 0
                  ? `Abaikan Baris Error & Simpan ${validImportCount} Data Valid`
                  : `Simpan ${validImportCount} Data Valid`}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <FileSpreadsheet className="w-4 h-4 text-slate-500" />
              Total Baris: <strong className="tabular-nums">{importRows.length}</strong>
            </span>
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
              Valid: {validImportCount}
            </span>
            <span className="text-red-600 dark:text-red-400 font-semibold tabular-nums">
              Tidak Valid: {invalidImportCount}
            </span>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3 py-2">Baris</th>
                  <th className="px-3 py-2">Nama</th>
                  <th className="px-3 py-2">Kode</th>
                  <th className="px-3 py-2">Unit / Kelas</th>
                  <th className="px-3 py-2">Username</th>
                  <th className="px-3 py-2">Status &amp; Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {importRows.map((row) => (
                  <tr
                    key={row.rowNumber}
                    className={row.isValid ? '' : 'bg-red-50/50 dark:bg-red-950/20'}
                  >
                    <td className="px-3 py-2 tabular-nums font-mono">{row.rowNumber}</td>
                    <td className="px-3 py-2 font-medium">{row.data.full_name || '-'}</td>
                    <td className="px-3 py-2 font-mono">{row.data.participant_code || '-'}</td>
                    <td className="px-3 py-2">
                      {row.data.unit} · {row.data.class_name || '-'}
                    </td>
                    <td className="px-3 py-2 font-mono">{row.data.username || '-'}</td>
                    <td className="px-3 py-2">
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

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title={`Reset Kata Sandi: ${resetTarget?.full_name || ''}`}
        size="sm"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">
              Password Baru (min. 6 karakter)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              Reset Password
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Peserta"
        description={`Hapus peserta ${deleteTarget?.full_name} (${deleteTarget?.participant_code}) dari sistem?`}
        confirmLabel="Hapus Peserta"
      />
    </div>
  );
}
