import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  KeyRound,
  LogOut,
  Moon,
  Play,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { SessionReviewModal } from '../../components/results/SessionReviewModal';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import type {
  ExamResult,
  ExamSchedule,
  ExamSession,
  Participant,
  SessionReviewData,
} from '../../types';

interface StudentExamCard {
  schedule: ExamSchedule;
  subject: string;
  question_count: number;
  attempts_used: number;
  active_session: ExamSession | null;
  is_blocked: boolean;
  latest_result: ExamResult | null;
}

interface StudentDashboardResponse {
  participant: Participant;
  school_profile: {
    school_name: string;
    app_name: string;
    logo_url: string;
  };
  exams: StudentExamCard[];
}

export function StudentDashboardPage() {
  const { logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<StudentDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCard, setSelectedCard] = useState<StudentExamCard | null>(null);
  const [tokenInput, setTokenInput] = useState('');
  const [starting, setStarting] = useState(false);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewData, setReviewData] = useState<SessionReviewData | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<StudentDashboardResponse>('/api/student/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat jadwal ujian peserta.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleOpenExam = (card: StudentExamCard) => {
    if (card.active_session) {
      navigate(`/peserta/ujian/${card.active_session.id}`);
      return;
    }
    setSelectedCard(card);
    setTokenInput('');
  };

  const handleStartExam = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCard) return;
    setStarting(true);
    try {
      const res = await apiFetch<{ session: ExamSession }>(
        `/api/student/exam/${selectedCard.schedule.id}/start`,
        {
          method: 'POST',
          body: JSON.stringify({ token_code: tokenInput.trim() }),
        },
      );
      setSelectedCard(null);
      navigate(`/peserta/ujian/${res.session.id}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memulai ujian', 'error');
    } finally {
      setStarting(false);
    }
  };

  const handleOpenReview = async (sessionId: string) => {
    setReviewOpen(true);
    setReviewLoading(true);
    setReviewError(null);
    setReviewData(null);
    try {
      const res = await apiFetch<SessionReviewData>(`/api/student/exam/${sessionId}/review`);
      setReviewData(res);
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : 'Gagal memuat rekap dan analisis hasil ujian.',
      );
    } finally {
      setReviewLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const availableExams =
    data?.exams.filter(
      (e) =>
        e.schedule.status !== 'selesai' &&
        !e.is_blocked &&
        (e.active_session !== null || e.attempts_used < e.schedule.max_attempts),
    ) || [];

  const completedExams = data?.exams.filter((e) => e.latest_result !== null) || [];
  const hiddenCompletedExams =
    data?.exams.filter(
      (e) =>
        e.latest_result === null &&
        !e.active_session &&
        (e.is_blocked || e.attempts_used >= e.schedule.max_attempts),
    ) || [];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      {/* Top Header */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {data?.school_profile.logo_url && (
            <img
              src={data.school_profile.logo_url}
              alt={data.school_profile.school_name}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
            />
          )}
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {data?.school_profile.app_name || 'Portal Peserta Ujian'}
            </p>
            <p className="text-xs text-slate-500 truncate">
              {data?.school_profile.school_name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Ubah tema"
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 space-y-6">
        {loading ? (
          <div className="h-44 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
        ) : error ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
            <p className="text-sm text-red-600">{error}</p>
            <button
              type="button"
              onClick={fetchDashboard}
              className="mt-3 px-4 py-2 text-xs font-medium rounded-lg bg-emerald-700 text-white"
            >
              Muat Ulang
            </button>
          </div>
        ) : (
          data && (
            <>
              {/* Student Profile Card */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Identitas Peserta Ujian
                  </p>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                    {data.participant.full_name}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    Kode: <span className="font-mono font-semibold">{data.participant.participant_code}</span> · Unit{' '}
                    {data.participant.unit}
                    {data.participant.class_name ? ` · Kelas ${data.participant.class_name}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-6 text-xs tabular-nums">
                  <div>
                    <p className="text-slate-500">Ujian Tersedia</p>
                    <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      {availableExams.length}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Ujian Selesai</p>
                    <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                      {completedExams.length}
                    </p>
                  </div>
                </div>
              </section>

              {/* Available Exams */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Jadwal Ujian Tersedia
                  </h2>
                  <button
                    type="button"
                    onClick={fetchDashboard}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>Muat Ulang</span>
                  </button>
                </div>
                {availableExams.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-xs text-slate-500 space-y-1.5">
                    <p className="font-medium text-slate-700 dark:text-slate-300">
                      Belum ada jadwal ujian aktif untuk Unit {data.participant.unit}
                      {data.participant.class_name
                        ? ` · Kelas ${data.participant.class_name}`
                        : ` (${data.participant.category})`}
                      .
                    </p>
                    <p>
                      Pastikan jadwal ujian berstatus Terjadwal atau Berlangsung pada unit yang sama,
                      lalu klik Muat Ulang.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {availableExams.map((card) => (
                      <div
                        key={card.schedule.id}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs text-slate-500">
                            <span>{card.subject}</span>
                            <span className="font-medium capitalize">
                              {card.schedule.status}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                            {card.schedule.name}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" />
                              {card.schedule.duration_minutes} menit
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <BookOpen className="w-3.5 h-3.5" />
                              {card.question_count} soal
                            </span>
                            <span>
                              Percobaan: {card.attempts_used}/{card.schedule.max_attempts}
                            </span>
                          </div>
                        </div>

                        {card.is_blocked ? (
                          <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>Sesi diblokir. Hubungi pengawas ujian.</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleOpenExam(card)}
                            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold bg-emerald-700 hover:bg-emerald-800 text-white transition-colors"
                          >
                            <Play className="w-4 h-4" />
                            <span>
                              {card.active_session ? 'Lanjutkan Ujian' : 'Mulai Ujian'}
                            </span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Completed Exams */}
              {(completedExams.length > 0 || hiddenCompletedExams.length > 0) && (
                <section className="space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Riwayat Hasil Ujian
                  </h2>
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                    {completedExams.map((card) => (
                      <div
                        key={card.schedule.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {card.schedule.name}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {card.subject} · Selesai pada{' '}
                            {card.latest_result
                              ? new Date(card.latest_result.finished_at).toLocaleString('id-ID')
                              : '-'}
                            {card.is_blocked ? (
                              <>
                                {' '}
                                <span className="font-semibold text-amber-700 dark:text-amber-400">
                                  (Terhenti Batas Pelanggaran)
                                </span>
                              </>
                            ) : null}
                          </p>
                        </div>
                        {card.latest_result && (
                          <div className="flex flex-wrap items-center gap-3 sm:gap-4 tabular-nums">
                            <div className="text-right">
                              <p className="text-xs text-slate-500">
                                Nilai (KKM {card.latest_result.kkm})
                              </p>
                              <p className="text-lg font-bold text-slate-900 dark:text-slate-100">
                                {card.latest_result.percentage}
                              </p>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                card.latest_result.is_passed
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              {card.latest_result.is_passed ? 'Tuntas' : 'Belum Tuntas'}
                            </span>
                            {card.schedule.show_results && (
                              <button
                                type="button"
                                onClick={() => handleOpenReview(card.latest_result!.session_id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
                              >
                                <BarChart3 className="w-3.5 h-3.5" />
                                <span>Lihat Rekap &amp; Analisis</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                    {hiddenCompletedExams.map((card) => (
                      <div
                        key={card.schedule.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {card.schedule.name}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {card.subject} · Percobaan: {card.attempts_used}/{card.schedule.max_attempts}
                          </p>
                        </div>
                        <span className="text-xs text-slate-500 italic">
                          {card.is_blocked
                            ? 'Sesi dihentikan karena batas pelanggaran (nilai disembunyikan)'
                            : 'Selesai — Nilai tidak ditampilkan sesuai pengaturan ujian'}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )
        )}
      </main>

      {/* Token & Instructions Modal */}
      <Modal
        open={Boolean(selectedCard)}
        onClose={() => setSelectedCard(null)}
        title={`Konfirmasi Ujian: ${selectedCard?.schedule.name || ''}`}
        subtitle="Baca instruksi ujian dan masukkan token dari pengawas."
      >
        {selectedCard && (
          <form onSubmit={handleStartExam} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                Petunjuk Pengerjaan Ujian:
              </p>
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  Durasi pengerjaan adalah{' '}
                  <strong>{selectedCard.schedule.duration_minutes} menit</strong> untuk{' '}
                  <strong>{selectedCard.question_count} butir soal</strong>.
                </li>
                <li>Jawaban disimpan otomatis setiap kali Anda memilih atau mengetik jawaban.</li>
                <li>
                  Dilarang berpindah tab browser atau keluar dari halaman ujian (batas pelanggaran{' '}
                  {selectedCard.schedule.anti_cheat.max_violations} kali).
                </li>
                <li>Jika waktu habis, sistem akan otomatis mengakhiri dan menilai ujian Anda.</li>
              </ul>
            </div>

            {selectedCard.schedule.require_token && (
              <div>
                <label
                  htmlFor="exam-token-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Token Ujian
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="exam-token-input"
                    type="text"
                    required
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                    placeholder="Masukkan kode token (misal: ALJN6A)"
                    className="w-full pl-9 pr-3 py-2.5 text-sm font-mono uppercase tracking-wider rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedCard(null)}
                className="px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={starting}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-60"
              >
                {starting ? 'Memulai Ujian...' : 'Mulai Mengerjakan'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <SessionReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        review={reviewData}
        loading={reviewLoading}
        error={reviewError}
        mode="participant"
      />
    </div>
  );
}
