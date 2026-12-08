import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppLayout } from './components/layout/AppLayout';
import { LoginPage } from './pages/auth/LoginPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { SchoolProfilePage } from './pages/profile/SchoolProfilePage';
import { ParticipantsPage } from './pages/participants/ParticipantsPage';
import { UsersPage } from './pages/users/UsersPage';
import { QuestionBanksPage } from './pages/question-banks/QuestionBanksPage';
import { QuestionBankEditorPage } from './pages/question-banks/QuestionBankEditorPage';
import { SchedulesPage } from './pages/schedules/SchedulesPage';
import { TokensPage } from './pages/tokens/TokensPage';
import { MonitoringPage } from './pages/monitoring/MonitoringPage';
import { ResultsPage } from './pages/results/ResultsPage';
import { BackupPage } from './pages/backup/BackupPage';
import { SupabaseSettingsPage } from './pages/settings/SupabaseSettingsPage';
import { StudentDashboardPage } from './pages/student/StudentDashboardPage';
import { StudentExamPage } from './pages/student/StudentExamPage';
import type { UserRole } from './types';

function RoleGuard({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: ReactNode;
}) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-500">Memuat sesi pengguna...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(user.role)) {
    return <Navigate to={user.role === 'peserta' ? '/peserta' : '/'} replace />;
  }

  return <>{children}</>;
}

function StaffShell({
  allowedRoles = ['administrator', 'operator'],
  children,
}: {
  allowedRoles?: UserRole[];
  children: ReactNode;
}) {
  return (
    <RoleGuard allowedRoles={allowedRoles}>
      <AppLayout>{children}</AppLayout>
    </RoleGuard>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />

              {/* Staff Routes */}
              <Route
                path="/"
                element={
                  <StaffShell>
                    <DashboardPage />
                  </StaffShell>
                }
              />
              <Route
                path="/profil-instansi"
                element={
                  <StaffShell allowedRoles={['administrator']}>
                    <SchoolProfilePage />
                  </StaffShell>
                }
              />
              <Route
                path="/peserta-ujian"
                element={
                  <StaffShell>
                    <ParticipantsPage />
                  </StaffShell>
                }
              />
              <Route
                path="/users"
                element={
                  <StaffShell allowedRoles={['administrator']}>
                    <UsersPage />
                  </StaffShell>
                }
              />
              <Route
                path="/bank-soal"
                element={
                  <StaffShell>
                    <QuestionBanksPage />
                  </StaffShell>
                }
              />
              <Route
                path="/bank-soal/:id"
                element={
                  <StaffShell>
                    <QuestionBankEditorPage />
                  </StaffShell>
                }
              />
              <Route
                path="/jadwal-ujian"
                element={
                  <StaffShell>
                    <SchedulesPage />
                  </StaffShell>
                }
              />
              <Route
                path="/token-ujian"
                element={
                  <StaffShell>
                    <TokensPage />
                  </StaffShell>
                }
              />
              <Route
                path="/monitoring"
                element={
                  <StaffShell>
                    <MonitoringPage />
                  </StaffShell>
                }
              />
              <Route
                path="/hasil-ujian"
                element={
                  <StaffShell>
                    <ResultsPage />
                  </StaffShell>
                }
              />
              <Route
                path="/backup"
                element={
                  <StaffShell allowedRoles={['administrator']}>
                    <BackupPage />
                  </StaffShell>
                }
              />
              <Route
                path="/pengaturan"
                element={
                  <StaffShell allowedRoles={['administrator']}>
                    <SupabaseSettingsPage />
                  </StaffShell>
                }
              />

              {/* Student Portal Routes */}
              <Route
                path="/peserta"
                element={
                  <RoleGuard allowedRoles={['peserta']}>
                    <StudentDashboardPage />
                  </RoleGuard>
                }
              />
              <Route
                path="/peserta/ujian/:sessionId"
                element={
                  <RoleGuard allowedRoles={['peserta']}>
                    <StudentExamPage />
                  </RoleGuard>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
