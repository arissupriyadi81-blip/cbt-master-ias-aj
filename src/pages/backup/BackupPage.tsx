import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Download, HardDriveUpload, Info } from 'lucide-react';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import { validateBackupPayload, type BackupValidationResult } from '../../utils/examLogic';
import type { AcademicYear, BackupLog, Semester } from '../../types';

export function BackupPage() {
  const { showToast } = useToast();

  const [logs, setLogs] = useState<BackupLog[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [loading, setLoading] = useState(true);

  const [scope, setScope] = useState<
    'all' | 'participants' | 'question_banks' | 'exam_schedules' | 'exam_results'
  >('all');
  const [yearId, setYearId] = useState('Semua');
  const [semesterId, setSemesterId] = useState('Semua');
  const [exporting, setExporting] = useState(false);

  const [pendingRestore, setPendingRestore] = useState<{
    filename: string;
    payload: unknown;
    validation: BackupValidationResult;
  } | null>(null);
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        backup_logs: BackupLog[];
        academic_years: AcademicYear[];
        semesters: Semester[];
      }>('/api/backup/logs');
      setLogs(res.backup_logs);
      setAcademicYears(res.academic_years);
      setSemesters(res.semesters);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat riwayat backup', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleExportBackup = async () => {
    setExporting(true);
    try {
      const res = await apiFetch<{ payload: unknown; log: BackupLog }>('/api/backup/export', {
        method: 'POST',
        body: JSON.stringify({
          scope,
          academic_year_id: yearId,
          semester_id: semesterId,
        }),
      });
      const blob = new Blob([JSON.stringify(res.payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AlJannah_Backup_${scope}_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('File backup berhasil dibuat dan diunduh', 'success');
      fetchLogs();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membuat backup', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleUploadFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const validation = validateBackupPayload(parsed);
      setPendingRestore({ filename: file.name, payload: parsed, validation });
    } catch {
      showToast('File backup tidak valid atau bukan format JSON yang benar.', 'error');
      setPendingRestore(null);
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || !pendingRestore.validation.valid) return;
    setRestoring(true);
    try {
      const res = await apiFetch<{ restored_count: number }>('/api/backup/restore', {
        method: 'POST',
        body: JSON.stringify({ payload: pendingRestore.payload }),
      });
      showToast(`Restore berhasil (${res.restored_count} entri dipulihkan)`, 'success');
      setConfirmRestoreOpen(false);
      setPendingRestore(null);
      fetchLogs();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal melakukan restore', 'error');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Backup Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Ekspor Backup Database
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Unduh arsip JSON terstruktur lengkap dengan relasi antar tabel.
            </p>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium mb-1">Cakupan Data Backup</label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as typeof scope)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">Seluruh Data Database</option>
                <option value="participants">Data Peserta Ujian</option>
                <option value="question_banks">Bank Soal &amp; Butir Soal</option>
                <option value="exam_schedules">Jadwal Ujian &amp; Token</option>
                <option value="exam_results">Hasil Ujian &amp; Sesi</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Tahun Ajaran</label>
                <select
                  value={yearId}
                  onChange={(e) => setYearId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Semua">Semua Tahun</option>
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
                  value={semesterId}
                  onChange={(e) => setSemesterId(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="Semua">Semua Semester</option>
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleExportBackup}
            disabled={exporting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? 'Menyiapkan Backup...' : 'Buat & Download Backup JSON'}</span>
          </button>
        </div>

        {/* Restore Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Restore Database dari File
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Validasi struktur file backup terlebih dahulu sebelum memulihkan data.
            </p>
          </div>

          <label className="flex flex-col items-center justify-center p-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-600 cursor-pointer text-center">
            <HardDriveUpload className="w-7 h-7 text-slate-400 mb-2" />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Pilih File Backup (.json)
            </span>
            <span className="text-[11px] text-slate-500 mt-0.5">
              File akan diperiksa integritasnya sebelum proses restore
            </span>
            <input type="file" accept=".json" onChange={handleUploadFile} className="hidden" />
          </label>

          {pendingRestore && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{pendingRestore.filename}</span>
                <span
                  className={`font-semibold ${
                    pendingRestore.validation.valid
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {pendingRestore.validation.valid ? 'Struktur Valid' : 'Struktur Tidak Valid'}
                </span>
              </div>

              {pendingRestore.validation.valid ? (
                <>
                  <p className="text-slate-600 dark:text-slate-400 tabular-nums">
                    Peserta: {pendingRestore.validation.summary.participants} · Bank Soal:{' '}
                    {pendingRestore.validation.summary.questionBanks} · Soal:{' '}
                    {pendingRestore.validation.summary.questions} · Jadwal:{' '}
                    {pendingRestore.validation.summary.schedules} · Hasil:{' '}
                    {pendingRestore.validation.summary.results}
                  </p>
                  <button
                    type="button"
                    onClick={() => setConfirmRestoreOpen(true)}
                    className="w-full py-2 rounded-lg font-semibold bg-amber-600 hover:bg-amber-700 text-white"
                  >
                    Konfirmasi &amp; Jalankan Restore
                  </button>
                </>
              ) : (
                <p className="text-red-600 dark:text-red-400">
                  {pendingRestore.validation.errors.join(' ')}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Supabase Backup Guide */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Panduan Backup &amp; Restore Database Supabase PostgreSQL
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              Penting: Backup JSON aplikasi menyimpan tabel inti dan relasinya, namun tidak otomatis
              mencakup berkas gambar/media di Supabase Storage bucket. Untuk cadangan penuh tingkat
              produksi, ikuti langkah berikut:
            </p>
          </div>
        </div>
        <ol className="list-decimal pl-5 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
          <li>
            Buka <strong>Supabase Dashboard &rarr; Database &rarr; Backups</strong> untuk mengunduh
            snapshot PostgreSQL harian atau mengaktifkan Point-in-Time Recovery (PITR).
          </li>
          <li>
            Untuk backup manual via CLI, jalankan{' '}
            <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
              supabase db dump -f backup_aljannah.sql
            </code>
            .
          </li>
          <li>
            Untuk mengarsipkan media soal/logo pada Supabase Storage, unduh isi bucket{' '}
            <code className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">
              exam-assets
            </code>{' '}
            secara terpisah melalui menu Storage.
          </li>
        </ol>
      </div>

      {/* Backup & Restore History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Riwayat Backup &amp; Restore
          </h3>
        </div>
        {loading ? (
          <div className="p-6 text-xs text-slate-500">Memuat riwayat...</div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Belum ada riwayat backup maupun restore.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Jenis</th>
                  <th className="px-4 py-2.5">Cakupan</th>
                  <th className="px-4 py-2.5 text-right">Jumlah Data</th>
                  <th className="px-4 py-2.5 text-right">Ukuran</th>
                  <th className="px-4 py-2.5">Pelaksana</th>
                  <th className="px-4 py-2.5">Tanggal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 font-semibold capitalize">
                      {l.action_kind} ({l.backup_type})
                    </td>
                    <td className="px-4 py-2.5">{l.scope}</td>
                    <td className="px-4 py-2.5 text-right">{l.record_count}</td>
                    <td className="px-4 py-2.5 text-right">
                      {(l.size_bytes / 1024).toFixed(1)} KB
                    </td>
                    <td className="px-4 py-2.5">{l.created_by}</td>
                    <td className="px-4 py-2.5">
                      {new Date(l.created_at).toLocaleString('id-ID')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmRestoreOpen}
        onClose={() => setConfirmRestoreOpen(false)}
        onConfirm={handleConfirmRestore}
        loading={restoring}
        variant="warning"
        title="Konfirmasi Restore Database"
        description="Proses restore akan memperbarui tabel sesuai isi file backup yang dipilih. Pastikan Anda sudah membuat backup terbaru sebelum melanjutkan."
        confirmLabel="Ya, Pulihkan Data"
      />
    </div>
  );
}
