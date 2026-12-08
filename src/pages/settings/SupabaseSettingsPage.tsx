import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Copy, Database, Download, RefreshCw, ShieldAlert, Unplug } from 'lucide-react';
import { SUPABASE_SCHEMA_SQL } from '../../data/supabaseSchemaSql';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  getSupabaseConfig,
  saveRuntimeSupabaseConfig,
  testSupabaseConnection,
} from '../../services/supabaseClient';

export function SupabaseSettingsPage() {
  const { resetSessionForBackendSwitch } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [cfg, setCfg] = useState(() => getSupabaseConfig());
  const [url, setUrl] = useState(cfg.url);
  const [anonKey, setAnonKey] = useState(cfg.anonKey);
  const [testing, setTesting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);
  const [sqlText, setSqlText] = useState(SUPABASE_SCHEMA_SQL);

  const projectName = (() => {
    try {
      if (!url) return 'Mode Preview Lokal (Belum Terhubung Supabase)';
      return new URL(url).hostname.split('.')[0];
    } catch {
      return 'URL tidak valid';
    }
  })();

  const handleSaveAndConnect = async (e: FormEvent) => {
    e.preventDefault();
    if (cfg.source === 'env') {
      showToast(
        'Environment variables VITE_SUPABASE_URL/KEY aktif sebagai sumber utama deployment.',
        'info',
      );
      return;
    }

    setConnecting(true);
    const res = await testSupabaseConnection(url, anonKey);
    setTestResult(res);

    if (!res.ok) {
      setConnecting(false);
      showToast(res.message, 'error');
      return;
    }

    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
      saveRuntimeSupabaseConfig(url, anonKey);
      const nextCfg = getSupabaseConfig();
      setCfg(nextCfg);
      await resetSessionForBackendSwitch();
      showToast(
        'Berhasil terhubung langsung ke database online Supabase. Silakan masuk dengan akun Supabase Anda.',
        'success',
      );
      navigate('/login', { replace: true });
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    saveRuntimeSupabaseConfig('', '');
    setUrl('');
    setAnonKey('');
    setTestResult(null);
    setCfg(getSupabaseConfig());
    await resetSessionForBackendSwitch();
    showToast('Koneksi runtime Supabase diputuskan. Kembali ke mode preview lokal.', 'info');
    navigate('/login', { replace: true });
  };

  const handleTest = async () => {
    setTesting(true);
    const res = await testSupabaseConnection(url, anonKey);
    setTestResult(res);
    setTesting(false);
    showToast(res.message, res.ok ? 'success' : 'error');
  };

  const handleCopySql = () => {
    navigator.clipboard?.writeText(sqlText);
    showToast('Script SQL disalin ke clipboard', 'success');
  };

  const handleDownloadSql = () => {
    const blob = new Blob([sqlText], { type: 'text/sql' });
    const dl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dl;
    a.download = 'aljannah_supabase_schema_rls.sql';
    a.click();
    URL.revokeObjectURL(dl);
    showToast('File SQL instalasi diunduh', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Connection Configuration */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Koneksi Database Online Supabase
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Setelah terhubung, seluruh perubahan data peserta, bank soal, jadwal, token, ujian, dan hasil langsung tersimpan online di PostgreSQL Supabase (bukan di local storage).
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs shrink-0">
            <Database className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
            <span className="font-semibold">
              {cfg.source === 'unconfigured'
                ? 'Mode Preview Lokal'
                : cfg.source === 'env'
                  ? 'Online · Env Vars Aktif'
                  : 'Online · Supabase Aktif'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <p className="text-slate-500">Nama Project</p>
            <p className="font-semibold mt-0.5 truncate">{projectName}</p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <p className="text-slate-500">Status Koneksi</p>
            <p className="font-semibold mt-0.5">
              {testResult
                ? testResult.ok
                  ? `Terhubung (${testResult.latencyMs} ms)`
                  : 'Perlu Perbaikan'
                : cfg.source !== 'unconfigured'
                  ? 'Terhubung Online'
                  : url
                    ? 'Siap Diuji'
                    : 'Belum Dikonfigurasi'}
            </p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <p className="text-slate-500">Penyimpanan Data</p>
            <p className="font-semibold mt-0.5">
              {cfg.source === 'unconfigured'
                ? 'Server Lokal Preview'
                : 'PostgreSQL Supabase (Online Langsung)'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveAndConnect} className="space-y-4">
          <div>
            <label
              htmlFor="supa-url"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Supabase Project URL (VITE_SUPABASE_URL)
            </label>
            <input
              id="supa-url"
              type="url"
              placeholder="https://xxxxx.supabase.co"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              disabled={cfg.source === 'env'}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor="supa-key"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Supabase Anon / Publishable Key (VITE_SUPABASE_ANON_KEY)
            </label>
            <input
              id="supa-key"
              type="password"
              placeholder="eyJhbGciOi..."
              value={anonKey}
              onChange={(e) => setAnonKey(e.target.value)}
              disabled={cfg.source === 'env'}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-60"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Keamanan: Jangan pernah memasukkan atau menyimpan Supabase Service Role Key di frontend.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={cfg.source === 'env' || connecting}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50"
            >
              {connecting ? 'Memverifikasi & Menghubungkan...' : 'Simpan & Hubungkan Online'}
            </button>
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || connecting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
              <span>{testing ? 'Menguji...' : 'Tes Koneksi'}</span>
            </button>
            {cfg.source === 'runtime' && (
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
              >
                <Unplug className="w-3.5 h-3.5" />
                <span>Putuskan Koneksi</span>
              </button>
            )}
          </div>
        </form>

        {testResult && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
              testResult.ok
                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                : 'border-red-200 dark:border-red-800 bg-red-50/70 dark:bg-red-950/40 text-red-800 dark:text-red-200'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}
      </div>

      {/* SQL Editor & Installation Guide */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              SQL Editor &amp; Script Instalasi Database Supabase
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sudah dilengkapi hak akses <code className="font-mono">GRANT</code> untuk <code className="font-mono">school_profiles</code>, RLS, seed data awal, dan fungsi RPC online (<code className="font-mono">app_rpc</code>).
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy SQL</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadSql}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download SQL</span>
            </button>
          </div>
        </div>

        <ol className="list-decimal pl-5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
          <li>Salin seluruh script SQL terbaru di bawah ini atau unduh file <code className="font-mono">.sql</code>.</li>
          <li>Masuk ke <strong>Supabase Dashboard &rarr; SQL Editor &rarr; New Query</strong>, tempelkan, lalu klik <strong>Run</strong> (aman dijalankan ulang untuk memperbarui permission &amp; fungsi RPC).</li>
          <li>Masukkan <strong>Project URL</strong> dan <strong>Anon Key</strong> di atas, lalu klik <strong>Simpan &amp; Hubungkan Online</strong> (atau atur <code className="font-mono">VITE_SUPABASE_URL</code> dan <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> pada Vercel / AI Studio).</li>
          <li>Pada login pertama di database Supabase baru, klik <strong>Aktivasi</strong> pada kotak <em>Aktivasi Administrator Pertama</em> untuk menetapkan kata sandi admin online Anda.</li>
        </ol>

        <textarea
          aria-label="Script SQL Instalasi Database Supabase"
          value={sqlText}
          onChange={(e) => setSqlText(e.target.value)}
          rows={18}
          spellCheck={false}
          className="w-full p-4 font-mono text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-950 text-emerald-300 leading-relaxed"
        />
      </div>
    </div>
  );
}
