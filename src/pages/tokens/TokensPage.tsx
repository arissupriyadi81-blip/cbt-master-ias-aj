import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Copy, KeyRound, Plus, Power, RefreshCw, Trash2 } from 'lucide-react';
import { DataTable, type TableColumn } from '../../components/common/DataTable';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import type { ExamSchedule, ExamToken } from '../../types';

export function TokensPage() {
  const { showToast } = useToast();

  const [tokens, setTokens] = useState<ExamToken[]>([]);
  const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [genOpen, setGenOpen] = useState(false);
  const [scheduleId, setScheduleId] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [validityMinutes, setValidityMinutes] = useState(60);
  const [autoRefreshMinutes, setAutoRefreshMinutes] = useState(15);
  const [deleteTarget, setDeleteTarget] = useState<ExamToken | null>(null);

  const fetchTokens = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ tokens: ExamToken[]; schedules: ExamSchedule[] }>(
        '/api/tokens',
      );
      setTokens(res.tokens);
      setSchedules(res.schedules);
      if (!scheduleId && res.schedules[0]) {
        setScheduleId(res.schedules[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat token ujian.');
    } finally {
      setLoading(false);
    }
  }, [scheduleId]);

  useEffect(() => {
    fetchTokens();
    const interval = setInterval(fetchTokens, 15000);
    return () => clearInterval(interval);
  }, [fetchTokens]);

  const scheduleMap = useMemo(() => new Map(schedules.map((s) => [s.id, s])), [schedules]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tokens.filter((t) => {
      const schName = scheduleMap.get(t.schedule_id)?.name.toLowerCase() || '';
      return (
        !q || t.token_code.toLowerCase().includes(q) || schName.includes(q)
      );
    });
  }, [tokens, scheduleMap, search]);

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/tokens/generate', {
        method: 'POST',
        body: JSON.stringify({
          schedule_id: scheduleId,
          manual_code: manualCode.trim() || undefined,
          validity_minutes: validityMinutes,
          auto_refresh_minutes: autoRefreshMinutes,
        }),
      });
      showToast('Token ujian baru berhasil diterbitkan', 'success');
      setGenOpen(false);
      setManualCode('');
      fetchTokens();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat token', 'error');
    }
  };

  const handleRefreshNow = async (tok: ExamToken) => {
    try {
      await apiFetch(`/api/tokens/${tok.id}`, {
        method: 'PUT',
        body: JSON.stringify({ refresh_now: true }),
      });
      showToast('Token berhasil diperbarui', 'success');
      fetchTokens();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui token', 'error');
    }
  };

  const handleToggle = async (tok: ExamToken) => {
    try {
      await apiFetch(`/api/tokens/${tok.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: !tok.is_active }),
      });
      showToast(`Token ${tok.is_active ? 'dinonaktifkan' : 'diaktifkan'}`, 'success');
      fetchTokens();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status token', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/tokens/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Token dihapus', 'success');
      setDeleteTarget(null);
      fetchTokens();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus token', 'error');
    }
  };

  const copyToken = (code: string) => {
    navigator.clipboard?.writeText(code);
    showToast(`Token ${code} disalin ke clipboard`, 'info');
  };

  const columns: TableColumn<ExamToken>[] = [
    {
      key: 'token',
      header: 'Token Ujian',
      render: (t) => (
        <div className="flex items-center gap-2">
          <span className="font-mono text-base font-bold tracking-wider text-slate-900 dark:text-slate-100">
            {t.token_code}
          </span>
          <button
            type="button"
            onClick={() => copyToken(t.token_code)}
            aria-label={`Salin token ${t.token_code}`}
            className="p-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Copy className="w-3 h-3" />
          </button>
        </div>
      ),
    },
    {
      key: 'schedule',
      header: 'Jadwal & Nama Ujian',
      render: (t) => {
        const sch = scheduleMap.get(t.schedule_id);
        return (
          <div>
            <p className="font-medium text-slate-900 dark:text-slate-100">
              {sch?.name || 'Jadwal tidak ditemukan'}
            </p>
            <p className="text-xs text-slate-500">
              {sch?.unit} · {sch?.exam_date}
            </p>
          </div>
        );
      },
    },
    {
      key: 'dates',
      header: 'Masa Berlaku',
      render: (t) => (
        <div className="text-xs tabular-nums">
          <p>Dibuat: {new Date(t.created_at).toLocaleTimeString('id-ID')}</p>
          <p className="text-slate-500">
            Berakhir: {new Date(t.expires_at).toLocaleTimeString('id-ID')}
          </p>
        </div>
      ),
    },
    {
      key: 'refresh',
      header: 'Pembaruan Otomatis',
      render: (t) => (
        <span className="text-xs tabular-nums">
          {t.auto_refresh_minutes > 0 ? `Setiap ${t.auto_refresh_minutes} menit` : 'Manual'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (t) => {
        const expired = new Date(t.expires_at).getTime() <= Date.now();
        const active = t.is_active && !expired;
        return (
          <span
            className={`text-xs font-semibold ${
              active
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {active ? 'Aktif' : expired ? 'Kedaluwarsa' : 'Nonaktif'}
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (t) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => handleRefreshNow(t)}
            aria-label={`Perbarui token ${t.token_code}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleToggle(t)}
            aria-label={`${t.is_active ? 'Nonaktifkan' : 'Aktifkan'} token ${t.token_code}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Power className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteTarget(t)}
            aria-label={`Hapus token ${t.token_code}`}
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
            Token Ujian
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Terbitkan, perbarui otomatis, dan kendalikan masa berlaku token masuk ujian.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setGenOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Terbitkan Token Baru</span>
        </button>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(t) => t.id}
        loading={loading}
        error={error}
        onRetry={fetchTokens}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari kode token atau nama ujian..."
      />

      <Modal
        open={genOpen}
        onClose={() => setGenOpen(false)}
        title="Terbitkan Token Ujian"
        subtitle="Token lama untuk jadwal yang sama akan otomatis dinonaktifkan."
      >
        <form onSubmit={handleGenerate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Jadwal Ujian</label>
            <select
              required
              value={scheduleId}
              onChange={(e) => setScheduleId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.unit} - {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">
              Kode Token Manual (kosongkan untuk acak otomatis)
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                maxLength={10}
                placeholder="Otomatis 6 karakter"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                className="w-full pl-9 pr-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Masa Berlaku (Menit)</label>
              <input
                type="number"
                min={5}
                required
                value={validityMinutes}
                onChange={(e) => setValidityMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Interval Auto-Refresh (0 = nonaktif)
              </label>
              <input
                type="number"
                min={0}
                required
                value={autoRefreshMinutes}
                onChange={(e) => setAutoRefreshMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setGenOpen(false)}
              className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              Terbitkan Token
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Hapus Token"
        description={`Hapus token ${deleteTarget?.token_code}?`}
        confirmLabel="Hapus Token"
      />
    </div>
  );
}
