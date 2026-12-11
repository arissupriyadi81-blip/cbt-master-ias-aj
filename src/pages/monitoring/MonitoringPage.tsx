import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Eye,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  StopCircle,
  Unlock,
  Users,
} from 'lucide-react';
import { StatCard } from '../../components/common/StatCard';
import { DataTable, type TableColumn } from '../../components/common/DataTable';
import { Modal } from '../../components/common/Modal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import type { AuditLog, ExamViolation, MonitoringRow } from '../../types';

interface MonitoringResponse {
  rows: MonitoringRow[];
  summary: {
    registered: number;
    belum_mulai: number;
    sedang_ujian: number;
    selesai: number;
    diblokir: number;
    total_violations: number;
  };
}

export function MonitoringPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canControl = user?.role === 'administrator' || user?.role === 'operator';

  const [tab, setTab] = useState<'sessions' | 'audit'>('sessions');
  const [data, setData] = useState<MonitoringResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('Semua');

  const [detailModal, setDetailModal] = useState<{
    row: MonitoringRow;
    violations: ExamViolation[];
    answersCount: number;
  } | null>(null);

  const [confirmAction, setConfirmAction] = useState<{
    kind: 'force-finish' | 'unblock' | 'reset';
    row: MonitoringRow;
  } | null>(null);

  const fetchMonitoring = useCallback(async () => {
    try {
      const [monRes, audRes] = await Promise.all([
        apiFetch<MonitoringResponse>('/api/monitoring'),
        apiFetch<{ audit_logs: AuditLog[] }>('/api/audit-logs'),
      ]);
      setData(monRes);
      setAuditLogs(audRes.audit_logs);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat status monitoring.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMonitoring();
    const timer = setInterval(fetchMonitoring, 5000);
    return () => clearInterval(timer);
  }, [fetchMonitoring]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.rows.filter((r) => {
      if (statusFilter !== 'Semua' && r.session.status !== statusFilter) return false;
      if (
        q &&
        !r.participant.full_name.toLowerCase().includes(q) &&
        !r.participant.participant_code.toLowerCase().includes(q) &&
        !r.schedule.name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data, statusFilter, search]);

  const openDetail = async (row: MonitoringRow) => {
    try {
      const res = await apiFetch<{
        violations: ExamViolation[];
        answers_count: number;
      }>(`/api/monitoring/sessions/${row.session.id}/detail`);
      setDetailModal({
        row,
        violations: res.violations,
        answersCount: res.answers_count,
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat detail sesi', 'error');
    }
  };

  const executeAction = async () => {
    if (!confirmAction) return;
    const { kind, row } = confirmAction;
    try {
      await apiFetch(`/api/monitoring/sessions/${row.session.id}/${kind}`, {
        method: 'POST',
      });
      const label =
        kind === 'force-finish'
          ? 'Sesi dihentikan paksa dan jawaban disimpan'
          : kind === 'unblock'
            ? 'Blokir dibuka — peserta dapat melanjutkan ujian'
            : row.session.status === 'diblokir'
              ? 'Sesi diblokir dihapus — peserta dapat mengikuti ujian ulang'
              : 'Sesi ujian direset';
      showToast(label, 'success');
      setConfirmAction(null);
      setDetailModal(null);
      fetchMonitoring();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Tindakan gagal diproses', 'error');
    }
  };

  const columns: TableColumn<MonitoringRow>[] = [
    {
      key: 'participant',
      header: 'Peserta',
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            {r.participant.full_name}
          </p>
          <p className="text-xs text-slate-500 font-mono">
            {r.participant.participant_code} · {r.participant.unit}
            {r.participant.class_name ? ` ${r.participant.class_name}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'exam',
      header: 'Ujian & Progres',
      render: (r) => (
        <div>
          <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
            {r.schedule.name}
          </p>
          <p className="text-xs text-slate-500 tabular-nums">
            Terjawab {r.answered_count} / {r.total_questions} soal
          </p>
        </div>
      ),
    },
    {
      key: 'times',
      header: 'Mulai & Aktif Terakhir',
      render: (r) => (
        <div className="text-xs tabular-nums">
          <p>
            Mulai:{' '}
            {r.session.started_at
              ? new Date(r.session.started_at).toLocaleTimeString('id-ID')
              : '-'}
          </p>
          <p className="text-slate-500">
            Aktif:{' '}
            {r.session.last_active_at
              ? new Date(r.session.last_active_at).toLocaleTimeString('id-ID')
              : '-'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status & Koneksi',
      render: (r) => {
        const statusColor =
          r.session.status === 'sedang_ujian'
            ? 'text-sky-700 dark:text-sky-400'
            : r.session.status === 'selesai'
              ? 'text-emerald-700 dark:text-emerald-400'
              : r.session.status === 'diblokir' || r.session.status === 'dihentikan_paksa'
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-500';
        return (
          <div className="text-xs">
            <p className={`font-semibold capitalize ${statusColor}`}>
              {r.session.status.replace(/_/g, ' ')}
            </p>
            <p className="text-slate-500 capitalize">Koneksi: {r.session.connection_status}</p>
          </div>
        );
      },
    },
    {
      key: 'violations',
      header: 'Pelanggaran',
      align: 'right',
      render: (r) => (
        <span
          className={`font-semibold tabular-nums ${
            r.session.violation_count > 0
              ? 'text-amber-700 dark:text-amber-400'
              : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {r.session.violation_count}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() => openDetail(r)}
            aria-label={`Lihat detail ${r.participant.full_name}`}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Eye className="w-3.5 h-3.5" />
          </button>
          {canControl && r.session.status === 'sedang_ujian' && (
            <button
              type="button"
              onClick={() => setConfirmAction({ kind: 'force-finish', row: r })}
              aria-label={`Hentikan paksa ${r.participant.full_name}`}
              className="p-1.5 rounded-lg border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
            >
              <StopCircle className="w-3.5 h-3.5" />
            </button>
          )}
          {canControl && r.session.status === 'diblokir' && (
            <>
              <button
                type="button"
                onClick={() => setConfirmAction({ kind: 'unblock', row: r })}
                aria-label={`Lanjutkan sesi ${r.participant.full_name}`}
                title="Buka blokir dan lanjutkan ujian"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 whitespace-nowrap"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Lanjutkan</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction({ kind: 'reset', row: r })}
                aria-label={`Ujian ulang ${r.participant.full_name}`}
                title="Buka ujian ulang dari awal"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border border-sky-200 dark:border-sky-900 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Ujian Ulang</span>
              </button>
            </>
          )}
          {canControl && r.session.status !== 'diblokir' && (
            <button
              type="button"
              onClick={() => setConfirmAction({ kind: 'reset', row: r })}
              aria-label={`Reset sesi ${r.participant.full_name}`}
              title="Reset sesi ujian"
              className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Monitoring Pelaksanaan Ujian
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pemantauan sesi ujian aktif, catatan pelanggaran, dan kendali pengawas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('sessions')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'sessions'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Sesi Peserta
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                tab === 'audit'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Audit Log ({auditLogs.length})
            </button>
          </div>
          <button
            type="button"
            onClick={fetchMonitoring}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {data && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <StatCard label="Terdaftar" value={data.summary.registered} icon={<Users className="w-4 h-4" />} />
          <StatCard label="Belum Mulai" value={data.summary.belum_mulai} />
          <StatCard label="Sedang Ujian" value={data.summary.sedang_ujian} icon={<Activity className="w-4 h-4" />} accent="sky" />
          <StatCard label="Sudah Selesai" value={data.summary.selesai} icon={<CheckCircle2 className="w-4 h-4" />} accent="emerald" />
          <StatCard label="Terkena Blokir" value={data.summary.diblokir} icon={<Ban className="w-4 h-4" />} accent="red" />
          <StatCard label="Pelanggaran" value={data.summary.total_violations} icon={<ShieldAlert className="w-4 h-4" />} accent="amber" />
        </div>
      )}

      {tab === 'sessions' ? (
        <DataTable
          data={filtered}
          columns={columns}
          keyExtractor={(r) => r.session.id}
          loading={loading}
          error={error}
          onRetry={fetchMonitoring}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Cari nama peserta, kode, atau ujian..."
          filters={
            <select
              aria-label="Filter Status Sesi"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Semua">Semua Status</option>
              <option value="sedang_ujian">Sedang Ujian</option>
              <option value="selesai">Selesai</option>
              <option value="diblokir">Diblokir</option>
              <option value="dihentikan_paksa">Dihentikan Paksa</option>
            </select>
          }
        />
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {auditLogs.map((log) => (
              <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{log.details}</p>
                  <p className="text-slate-500 mt-0.5">
                    Oleh {log.actor_name} ({log.actor_role}) · Aksi: {log.action}
                  </p>
                </div>
                <span className="text-slate-500 tabular-nums shrink-0">
                  {new Date(log.created_at).toLocaleString('id-ID')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Detail & Violation History Modal */}
      <Modal
        open={Boolean(detailModal)}
        onClose={() => setDetailModal(null)}
        title={`Detail Sesi: ${detailModal?.row.participant.full_name || ''}`}
        subtitle={`${detailModal?.row.schedule.name || ''} · Terjawab ${detailModal?.answersCount || 0} dari ${detailModal?.row.total_questions || 0} soal`}
        size="lg"
      >
        {detailModal && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Status</p>
                <p className="font-semibold capitalize mt-0.5">
                  {detailModal.row.session.status.replace(/_/g, ' ')}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Pelanggaran</p>
                <p className="font-semibold tabular-nums mt-0.5">
                  {detailModal.row.session.violation_count}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Percobaan Ke</p>
                <p className="font-semibold tabular-nums mt-0.5">
                  {detailModal.row.session.attempt_number}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Koneksi</p>
                <p className="font-semibold capitalize mt-0.5">
                  {detailModal.row.session.connection_status}
                </p>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Riwayat Pelanggaran ({detailModal.violations.length})
              </h4>
              {detailModal.violations.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center border border-slate-200 dark:border-slate-800 rounded-lg">
                  Tidak ada catatan pelanggaran pada sesi ini.
                </p>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {detailModal.violations.map((v) => (
                    <div
                      key={v.id}
                      className="p-3 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/30 text-xs flex justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-amber-900 dark:text-amber-200">
                          {v.violation_type}
                        </p>
                        <p className="text-amber-800 dark:text-amber-300 mt-0.5">
                          {v.description}
                        </p>
                      </div>
                      <span className="text-amber-700 dark:text-amber-400 tabular-nums shrink-0">
                        {new Date(v.occurred_at).toLocaleTimeString('id-ID')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canControl && detailModal.row.session.status === 'diblokir' && (
              <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-amber-900 dark:text-amber-200">
                  Peserta diblokir karena mencapai batas pelanggaran. Pilih <strong>Lanjutkan Sesi</strong> untuk melanjutkan jawaban sebelumnya, atau <strong>Buka Ujian Ulang</strong> untuk mengulang dari awal.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmAction({ kind: 'unblock', row: detailModal.row })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Lanjutkan Sesi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction({ kind: 'reset', row: detailModal.row })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-sky-600 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Buka Ujian Ulang</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={executeAction}
        variant={confirmAction?.kind === 'unblock' ? 'primary' : 'danger'}
        title={
          confirmAction?.kind === 'force-finish'
            ? 'Hentikan Paksa Ujian'
            : confirmAction?.kind === 'unblock'
              ? 'Buka Blokir & Lanjutkan Sesi'
              : confirmAction?.row.session.status === 'diblokir'
                ? 'Buka Ujian Ulang'
                : 'Reset Sesi Ujian'
        }
        description={
          confirmAction?.kind === 'force-finish'
            ? `Hentikan paksa ujian ${confirmAction.row.participant.full_name}? Jawaban yang sudah tersimpan akan langsung dinilai.`
            : confirmAction?.kind === 'unblock'
              ? `Buka blokir sesi ujian ${confirmAction?.row.participant.full_name} dan reset hitungan pelanggaran agar peserta dapat melanjutkan ujian yang tertunda?`
              : confirmAction?.row.session.status === 'diblokir'
                ? `Hapus sesi yang diblokir beserta hasil sementaranya agar ${confirmAction?.row.participant.full_name} dapat mengikuti ujian ulang dari awal?`
                : `Reset sesi ${confirmAction?.row.participant.full_name}? Jawaban dan hasil sesi ini akan dihapus dan tindakan dicatat ke audit log.`
        }
        confirmLabel={
          confirmAction?.kind === 'unblock'
            ? 'Ya, Buka & Lanjutkan'
            : confirmAction?.row.session.status === 'diblokir'
              ? 'Ya, Buka Ujian Ulang'
              : 'Ya, Lanjutkan'
        }
      />
    </div>
  );
}
