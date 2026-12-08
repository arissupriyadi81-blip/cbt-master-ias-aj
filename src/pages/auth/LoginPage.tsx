import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, Database, Download, Eye, EyeOff, Lock, Moon, RefreshCw, Sun, User } from 'lucide-react';
import { SUPABASE_SCHEMA_SQL } from '../../data/supabaseSchemaSql';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import { getSupabaseConfig, saveRuntimeSupabaseConfig } from '../../services/supabaseClient';

function EducationPatternBackground() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full text-emerald-900/[0.08] dark:text-emerald-300/[0.09] transition-colors duration-300"
    >
      <defs>
        <pattern
          id="aljannah-edu-pattern"
          width="168"
          height="168"
          patternUnits="userSpaceOnUse"
        >
          {/* Graduation Cap (top-left) */}
          <g
            transform="translate(18, 18) rotate(-8 16 16)"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M16 5L3 11l13 6 13-6-13-6z" />
            <path d="M8 13.5v6.5c0 2.2 3.6 4 8 4s8-1.8 8-4v-6.5" />
            <path d="M27 12v8" />
          </g>

          {/* Open Book (top-right) */}
          <g
            transform="translate(104, 20) rotate(6 16 16)"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 7.5A3.5 3.5 0 0 1 7.5 4H16v20H7a3 3 0 0 0-3 3V7.5z" />
            <path d="M28 7.5A3.5 3.5 0 0 0 24.5 4H16v20h9a3 3 0 0 1 3 3V7.5z" />
            <path d="M8 10h4M8 14h4M20 10h4M20 14h4" />
          </g>

          {/* Exam Sheet & Pencil (bottom-left) */}
          <g
            transform="translate(22, 104) rotate(5 16 16)"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="6" y="4" width="18" height="24" rx="2.5" />
            <path d="M10 10h10M10 15h6M10 20l2 2 4-4" />
          </g>

          {/* Academic Globe / Knowledge (bottom-right) */}
          <g
            transform="translate(106, 102) rotate(-6 16 16)"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="16" cy="16" r="11" />
            <ellipse cx="16" cy="16" rx="5" ry="11" />
            <path d="M5.5 13h21M5.5 19h21" />
          </g>

          {/* Subtle geometric accents */}
          <circle cx="84" cy="84" r="2" fill="currentColor" opacity="0.7" />
          <circle cx="84" cy="16" r="1.5" fill="currentColor" opacity="0.5" />
          <circle cx="16" cy="84" r="1.5" fill="currentColor" opacity="0.5" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#aljannah-edu-pattern)" />
    </svg>
  );
}

export function LoginPage() {
  const { user, brand, refreshBrand, login, claimAdmin } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [adminClaimed, setAdminClaimed] = useState<boolean>(true);
  const [adminUsername, setAdminUsername] = useState('admin');
  const [claimPassword, setClaimPassword] = useState('');
  const [claimMode, setClaimMode] = useState(false);
  const [supabaseSetupError, setSupabaseSetupError] = useState<string | null>(null);
  const [checkingSetup, setCheckingSetup] = useState(false);

  const supabaseCfg = getSupabaseConfig();

  useEffect(() => {
    if (user) {
      navigate(user.role === 'peserta' ? '/peserta' : '/', { replace: true });
    }
  }, [user, navigate]);

  const checkClaimStatus = useCallback(async () => {
    setCheckingSetup(true);
    try {
      const res = await apiFetch<{
        admin_claimed: boolean;
        admin_username: string;
      }>('/api/auth/claim-status');
      setAdminClaimed(res.admin_claimed);
      setAdminUsername(res.admin_username);
      setSupabaseSetupError(null);
      await refreshBrand();
    } catch (err) {
      if (getSupabaseConfig().source !== 'unconfigured') {
        setSupabaseSetupError(
          err instanceof Error
            ? err.message
            : 'Database Supabase belum siap. Jalankan Script SQL terbaru di SQL Editor.',
        );
      }
    } finally {
      setCheckingSetup(false);
    }
  }, [refreshBrand]);

  useEffect(() => {
    checkClaimStatus();
  }, [checkClaimStatus]);

  const handleCopySql = () => {
    navigator.clipboard?.writeText(SUPABASE_SCHEMA_SQL);
    showToast('Script SQL terbaru disalin ke clipboard', 'success');
  };

  const handleDownloadSql = () => {
    const blob = new Blob([SUPABASE_SCHEMA_SQL], { type: 'text/sql' });
    const dl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = dl;
    a.download = 'aljannah_supabase_schema_rls.sql';
    a.click();
    URL.revokeObjectURL(dl);
    showToast('File SQL instalasi diunduh', 'success');
  };

  const handleDisconnectRuntime = () => {
    saveRuntimeSupabaseConfig('', '');
    setSupabaseSetupError(null);
    checkClaimStatus();
    showToast('Beralih ke mode preview lokal.', 'info');
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!identifier.trim() || !password) {
      setErrorMsg('Username dan password wajib diisi.');
      return;
    }
    setSubmitting(true);
    try {
      const loggedIn = await login(identifier.trim(), password);
      showToast(`Selamat datang, ${loggedIn.full_name}`, 'success');
      navigate(loggedIn.role === 'peserta' ? '/peserta' : '/', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaimAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (claimPassword.length < 8) {
      setErrorMsg('Kata sandi administrator minimal 8 karakter.');
      return;
    }
    setSubmitting(true);
    try {
      const loggedIn = await claimAdmin(claimPassword);
      showToast('Kata sandi administrator berhasil diaktivasi', 'success');
      navigate(loggedIn.role === 'peserta' ? '/peserta' : '/', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengaktivasi akun.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen relative overflow-hidden flex flex-col justify-between bg-gradient-to-br from-emerald-50/70 via-slate-50 to-sky-50/60 dark:from-emerald-950/25 dark:via-slate-950 dark:to-slate-900 transition-colors">
      <EducationPatternBackground />

      {/* Topbar with Light/Dark Toggle */}
      <header className="relative z-10 flex items-center justify-end px-6 pt-5">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shadow-xs"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
          <span>{theme === 'dark' ? 'Mode Terang' : 'Mode Gelap'}</span>
        </button>
      </header>

      {/* Centered Login Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-6">
        <div className="w-full max-w-md bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg p-6 sm:p-8">
          {/* School Identity Header */}
          <div className="flex flex-col items-center text-center pb-5 mb-6 border-b border-slate-200 dark:border-slate-800">
            <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 dark:border-slate-700 p-1.5 shadow-xs mb-3 flex items-center justify-center">
              <img
                src={brand.logo_url}
                alt={brand.school_name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {brand.school_name}
            </p>
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mt-0.5">
              {brand.app_name}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Pra Dasar · SD · SMP · SMA
            </p>
          </div>

          <div className="mb-5">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {claimMode ? 'Aktivasi Akun Administrator' : 'Masuk ke Sistem Ujian'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {claimMode
                ? `Tetapkan kata sandi awal untuk akun "${adminUsername}" sebelum memulai.`
                : 'Masuk menggunakan username dan password akun Anda.'}
            </p>
          </div>

          {supabaseSetupError && (
            <div className="mb-5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 space-y-3 text-xs">
              <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                <Database className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Setup SQL Database Supabase Diperlukan</p>
                  <p className="mt-0.5 text-amber-800 dark:text-amber-300 leading-relaxed">
                    {supabaseSetupError}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-medium"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Script SQL</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSql}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh .sql</span>
                </button>
                <button
                  type="button"
                  onClick={checkClaimStatus}
                  disabled={checkingSetup}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 font-medium"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingSetup ? 'animate-spin' : ''}`} />
                  <span>Coba Lagi</span>
                </button>
                {supabaseCfg.source === 'runtime' && (
                  <button
                    type="button"
                    onClick={handleDisconnectRuntime}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-amber-800 dark:text-amber-300 underline"
                  >
                    Mode Lokal
                  </button>
                )}
              </div>
            </div>
          )}

          {!supabaseSetupError && !adminClaimed && !claimMode && (
            <div className="mb-5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex items-start justify-between gap-3">
              <div className="text-xs text-amber-900 dark:text-amber-200">
                <p className="font-semibold">Aktivasi Administrator Pertama</p>
                <p className="mt-0.5 text-amber-800 dark:text-amber-300">
                  Akun administrator utama belum memiliki kata sandi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setClaimMode(true);
                }}
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-700 text-white hover:bg-amber-800 shrink-0"
              >
                Aktivasi
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          {claimMode ? (
            <form onSubmit={handleClaimAdmin} className="space-y-4">
              <div>
                <label
                  htmlFor="claim-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Kata Sandi Baru Administrator (minimal 8 karakter)
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="claim-password"
                    type={showPassword ? 'text' : 'password'}
                    value={claimPassword}
                    onChange={(e) => setClaimPassword(e.target.value)}
                    placeholder="Masukkan kata sandi baru"
                    className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setClaimMode(false)}
                  className="px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Kembali
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 rounded-lg text-sm font-semibold bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Mengaktifkan...' : 'Simpan & Masuk sebagai Admin'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Username
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-identifier"
                    type="text"
                    autoComplete="username"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Masukkan username"
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold bg-emerald-700 hover:bg-emerald-800 text-white transition-colors disabled:opacity-60"
              >
                {submitting ? 'Memeriksa Kredensial...' : 'Masuk'}
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="relative z-10 pb-5 px-4 text-xs text-slate-500 dark:text-slate-400 text-center">
        &copy; {new Date().getFullYear()} {brand.school_name}. Hak cipta dilindungi.
      </footer>
    </div>
  );
}
