import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarClock,
  Database,
  HardDriveDownload,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Sun,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { apiFetch } from '../../services/api';
import { getSupabaseConfig } from '../../services/supabaseClient';
import { formatRoleLabel, type AuditLog, type StaffRole } from '../../types';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  roles: StaffRole[];
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" />, roles: ['administrator', 'operator'] },
  { to: '/profil-instansi', label: 'Profil Instansi', icon: <Building2 className="w-4 h-4" />, roles: ['administrator'] },
  { to: '/peserta-ujian', label: 'Peserta Ujian', icon: <Users className="w-4 h-4" />, roles: ['administrator', 'operator'] },
  { to: '/users', label: 'User Management', icon: <UserCog className="w-4 h-4" />, roles: ['administrator'] },
  { to: '/bank-soal', label: 'Bank Soal', icon: <BookOpen className="w-4 h-4" />, roles: ['administrator', 'operator'] },
  { to: '/jadwal-ujian', label: 'Jadwal Ujian', icon: <CalendarClock className="w-4 h-4" />, roles: ['administrator', 'operator'] },
  { to: '/token-ujian', label: 'Token Ujian', icon: <KeyRound className="w-4 h-4" />, roles: ['administrator', 'operator'] },
  { to: '/monitoring', label: 'Status Peserta', icon: <Activity className="w-4 h-4" />, roles: ['administrator', 'operator'] },
  { to: '/hasil-ujian', label: 'Hasil & Analisis', icon: <BarChart3 className="w-4 h-4" />, roles: ['administrator', 'operator'] },
  { to: '/backup', label: 'Backup Database', icon: <HardDriveDownload className="w-4 h-4" />, roles: ['administrator'] },
  { to: '/pengaturan', label: 'Pengaturan Supabase', icon: <Database className="w-4 h-4" />, roles: ['administrator'] },
];

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard Ujian',
  '/profil-instansi': 'Profil Instansi',
  '/peserta-ujian': 'Peserta Ujian',
  '/users': 'User Management',
  '/bank-soal': 'Bank Soal',
  '/jadwal-ujian': 'Jadwal Ujian',
  '/token-ujian': 'Token Ujian',
  '/monitoring': 'Status Peserta',
  '/hasil-ujian': 'Hasil Ujian & Analisis',
  '/backup': 'Backup Database',
  '/pengaturan': 'Pengaturan Supabase',
};

export function AppLayout({ children }: { children: ReactNode }) {
  const { user, brand, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [recentLogs, setRecentLogs] = useState<AuditLog[]>([]);
  const supabaseCfg = getSupabaseConfig();

  const pageTitle =
    ROUTE_TITLES[location.pathname] ||
    (location.pathname.startsWith('/bank-soal/') ? 'Editor Bank Soal' : brand.app_name);

  useEffect(() => {
    setDrawerOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  const handleOpenNotif = async () => {
    const next = !notifOpen;
    setNotifOpen(next);
    if (next && user && user.role !== 'peserta') {
      try {
        const res = await apiFetch<{ audit_logs: AuditLog[] }>('/api/audit-logs');
        setRecentLogs(res.audit_logs.slice(0, 5));
      } catch {
        setRecentLogs([]);
      }
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const allowedNav = NAV_ITEMS.filter(
    (item) => user && user.role !== 'peserta' && item.roles.includes(user.role),
  );

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-white shrink-0 flex items-center justify-center">
          <img
            src={brand.logo_url}
            alt={brand.school_name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
          />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
            {brand.school_name}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">Sistem Ujian Online</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Menu Utama">
        {allowedNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`
            }
          >
            {item.icon}
            <span className="truncate">{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
            {supabaseCfg.source === 'unconfigured' ? 'Database Lokal Aktif' : 'Supabase Terhubung'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {user?.unit || 'Semua Unit'} · {user ? formatRoleLabel(user.role) : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Tutup menu navigasi"
              className="absolute top-3 right-3 p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 z-20"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 h-16 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {supabaseCfg.source === 'unconfigured' && user?.role === 'administrator' && (
              <NavLink
                to="/pengaturan"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/60 whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" />
                <span>Hubungkan Supabase</span>
              </NavLink>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={handleOpenNotif}
                aria-label="Notifikasi aktivitas"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Bell className="w-4 h-4" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-3 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Aktivitas Terbaru
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      Tutup
                    </button>
                  </div>
                  <div className="mt-2 space-y-2 max-h-64 overflow-y-auto">
                    {recentLogs.length === 0 ? (
                      <p className="text-xs text-slate-500 py-3 text-center">
                        Belum ada catatan aktivitas baru.
                      </p>
                    ) : (
                      recentLogs.map((log) => (
                        <div
                          key={log.id}
                          className="text-xs p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800"
                        >
                          <p className="font-medium text-slate-800 dark:text-slate-200">
                            {log.details}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                            {log.actor_name} · {new Date(log.created_at).toLocaleString('id-ID')}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="hidden sm:flex flex-col items-end pl-2 border-l border-slate-200 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 max-w-[160px] truncate">
                {user?.full_name}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {user ? formatRoleLabel(user.role) : ''}
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
