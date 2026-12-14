import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Flag,
  Maximize2,
  Save,
  ShieldAlert,
  ZoomIn,
} from 'lucide-react';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { ImageLightboxModal } from '../../components/common/ImageLightboxModal';
import { RichTextContent } from '../../components/common/RichTextContent';
import { RichTextEditor } from '../../components/common/RichTextEditor';
import { SessionReviewModal } from '../../components/results/SessionReviewModal';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import { deduplicateMatchChoices, isAnswerProvided } from '../../utils/examLogic';
import { createExamAnswerSaver, type ExamSaveStatus } from '../../utils/examSaveQueue';
import type {
  ExamResult,
  ExamSchedule,
  ExamSession,
  QuestionType,
  SessionReviewData,
} from '../../types';

interface SafeStudentQuestion {
  id: string;
  question_type: QuestionType;
  prompt: string;
  media_url?: string;
  weight: number;
  match_choices?: string[];
  options: {
    id: string;
    label: string;
    option_text: string;
  }[];
}

interface StudentAnswerState {
  answer_value: string | string[] | Record<string, string> | null;
  is_flagged: boolean;
}

interface ExamStateResponse {
  session: ExamSession;
  schedule: ExamSchedule;
  questions: SafeStudentQuestion[];
  answers: {
    question_id: string;
    answer_value: string | string[] | Record<string, string> | null;
    is_flagged: boolean;
  }[];
  result: ExamResult | null;
}

export function StudentExamPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [session, setSession] = useState<ExamSession | null>(null);
  const [schedule, setSchedule] = useState<ExamSchedule | null>(null);
  const [questions, setQuestions] = useState<SafeStudentQuestion[]>([]);
  const [answerMap, setAnswerMap] = useState<Record<string, StudentAnswerState>>({});
  const [result, setResult] = useState<ExamResult | null>(null);
  const [showResultsFlag, setShowResultsFlag] = useState(false);

  const [loading, setLoading] = useState(true);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [saveStatus, setSaveStatus] = useState<ExamSaveStatus>('idle');
  const [finishConfirmOpen, setFinishConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [blockedAlert, setBlockedAlert] = useState(false);
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [violationModal, setViolationModal] = useState<{
    count: number;
    max: number;
    description: string;
  } | null>(null);
  const [pauseSecondsLeft, setPauseSecondsLeft] = useState(0);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewData, setReviewData] = useState<SessionReviewData | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const autoSubmittedRef = useRef(false);
  const answerMapRef = useRef<Record<string, StudentAnswerState>>({});
  const lastViolationAtRef = useRef(0);
  const violationActiveRef = useRef(false);
  const violationSubmittingRef = useRef(false);
  const saverRef = useRef<ReturnType<
    typeof createExamAnswerSaver<StudentAnswerState['answer_value']>
  > | null>(null);

  const fetchState = useCallback(async () => {
    if (!sessionId) return;
    try {
      const res = await apiFetch<ExamStateResponse>(`/api/student/exam/${sessionId}/state`);
      setSession(res.session);
      setSchedule(res.schedule);
      setQuestions(res.questions);
      setResult(res.result);
      setShowResultsFlag(res.schedule.show_results);
      if (res.session.status === 'diblokir') {
        setBlockedAlert(true);
      }

      const map: Record<string, StudentAnswerState> = {};
      for (const a of res.answers) {
        map[a.question_id] = { answer_value: a.answer_value, is_flagged: a.is_flagged };
      }
      answerMapRef.current = map;
      setAnswerMap(map);

      if (res.session.started_at && res.session.status === 'sedang_ujian') {
        const endMs =
          new Date(res.session.started_at).getTime() + res.schedule.duration_minutes * 60 * 1000;
        setSecondsLeft(Math.max(0, Math.floor((endMs - Date.now()) / 1000)));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat sesi ujian', 'error');
      navigate('/peserta');
    } finally {
      setLoading(false);
    }
  }, [sessionId, navigate, showToast]);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  useEffect(() => {
    if (!sessionId) {
      saverRef.current = null;
      return;
    }
    const saver = createExamAnswerSaver<StudentAnswerState['answer_value']>({
      debounceMs: 350,
      persist: async ({ questionId, answer_value, is_flagged }) => {
        await apiFetch(`/api/student/exam/${sessionId}/answer`, {
          method: 'POST',
          body: JSON.stringify({
            question_id: questionId,
            answer_value,
            is_flagged,
          }),
        });
      },
      onStatusChange: (status) => {
        setSaveStatus(status);
      },
      onError: () => {
        showToast('Gagal menyimpan jawaban otomatis. Periksa koneksi Anda.', 'error');
      },
    });
    saverRef.current = saver;

    const handlePageHide = () => {
      saver.flushAll().catch(() => {
        // Ignore network errors during unload
      });
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      saver.dispose();
      saverRef.current = null;
    };
  }, [sessionId, showToast]);

  const handleSubmitExam = useCallback(async () => {
    if (!sessionId || submitting) return;
    setSubmitting(true);
    try {
      await saverRef.current?.flushAll();
      const res = await apiFetch<{
        ok: boolean;
        show_results: boolean;
        result: ExamResult | null;
      }>(`/api/student/exam/${sessionId}/submit`, { method: 'POST' });
      setFinishConfirmOpen(false);
      setShowResultsFlag(res.show_results);
      setResult(res.result);
      setSession((prev) => (prev ? { ...prev, status: 'selesai' } : prev));
      showToast('Ujian berhasil diselesaikan dan disimpan', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengakhiri ujian', 'error');
    } finally {
      setSubmitting(false);
    }
  }, [sessionId, submitting, showToast]);

  // Countdown timer + auto-submit on expiry
  useEffect(() => {
    if (!session || session.status !== 'sedang_ujian') return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (!autoSubmittedRef.current) {
            autoSubmittedRef.current = true;
            handleSubmitExam();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [session, handleSubmitExam]);

  // Countdown timer for 30s violation pause
  useEffect(() => {
    if (!violationModal || pauseSecondsLeft <= 0) return;
    const timer = setInterval(() => {
      setPauseSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [violationModal, pauseSecondsLeft]);

  const handleOpenReview = useCallback(async () => {
    if (!sessionId) return;
    setReviewOpen(true);
    setReviewLoading(true);
    setReviewError(null);
    try {
      const data = await apiFetch<SessionReviewData>(`/api/student/exam/${sessionId}/review`);
      setReviewData(data);
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : 'Gagal memuat rekap dan analisis hasil ujian.',
      );
    } finally {
      setReviewLoading(false);
    }
  }, [sessionId]);

  // Anti-cheat listeners
  useEffect(() => {
    if (!session || session.status !== 'sedang_ujian' || !schedule) return;
    const ac = schedule.anti_cheat;

    const recordViolation = async (type: string, desc: string) => {
      const now = Date.now();
      if (
        violationActiveRef.current ||
        violationSubmittingRef.current ||
        now - lastViolationAtRef.current < 2500
      ) {
        return;
      }
      violationSubmittingRef.current = true;
      lastViolationAtRef.current = now;
      try {
        await saverRef.current?.flushAll().catch(() => {});
        const res = await apiFetch<{
          ok?: boolean;
          violation_count?: number;
          max_violations?: number;
          blocked?: boolean;
          show_results?: boolean;
          result?: ExamResult | null;
        }>(`/api/student/exam/${session.id}/violation`, {
          method: 'POST',
          body: JSON.stringify({ violation_type: type, description: desc }),
        });
        if (typeof res.violation_count !== 'number') return;
        const maxVio = res.max_violations ?? ac.max_violations;
        setSession((prev) => (prev ? { ...prev, violation_count: res.violation_count! } : prev));
        if (res.blocked) {
          violationActiveRef.current = true;
          setViolationModal(null);
          setPauseSecondsLeft(0);
          if (typeof res.show_results === 'boolean') {
            setShowResultsFlag(res.show_results);
          }
          if (res.result !== undefined) {
            setResult(res.result);
          }
          setBlockedAlert(true);
          setSession((prev) => (prev ? { ...prev, status: 'diblokir' } : prev));
        } else {
          violationActiveRef.current = true;
          setPauseSecondsLeft(30);
          setViolationModal({
            count: res.violation_count,
            max: maxVio,
            description: desc,
          });
        }
      } catch {
        // Ignore network errors during violation ping
      } finally {
        violationSubmittingRef.current = false;
      }
    };

    const onVisibility = () => {
      if (document.hidden && ac.detect_tab_switch) {
        recordViolation('tab_switch', 'Berpindah tab atau meminimalkan jendela browser.');
      }
    };
    const onBlur = () => {
      if (ac.detect_focus_loss) {
        recordViolation('focus_loss', 'Jendela ujian kehilangan fokus.');
      }
    };
    const onCopyPaste = (e: ClipboardEvent) => {
      if (ac.block_copy_paste) {
        e.preventDefault();
        showToast('Salin dan tempel dinonaktifkan selama ujian.', 'warning');
      }
    };
    const onContext = (e: MouseEvent) => {
      if (ac.block_right_click) {
        e.preventDefault();
      }
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && ac.detect_fullscreen_exit) {
        recordViolation('fullscreen_exit', 'Keluar dari mode layar penuh.');
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('copy', onCopyPaste);
    document.addEventListener('paste', onCopyPaste);
    document.addEventListener('contextmenu', onContext);
    document.addEventListener('fullscreenchange', onFullscreenChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('copy', onCopyPaste);
      document.removeEventListener('paste', onCopyPaste);
      document.removeEventListener('contextmenu', onContext);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [session, schedule, showToast]);

  const persistAnswer = useCallback(
    (
      questionId: string,
      patch: Partial<StudentAnswerState>,
      immediate = true,
    ) => {
      if (!sessionId || session?.status !== 'sedang_ujian') return;
      const current = answerMapRef.current[questionId] || {
        answer_value: null,
        is_flagged: false,
      };
      const next: StudentAnswerState = { ...current, ...patch };
      const nextMap = { ...answerMapRef.current, [questionId]: next };
      answerMapRef.current = nextMap;
      setAnswerMap(nextMap);

      saverRef.current
        ?.scheduleSave(
          {
            questionId,
            answer_value: next.answer_value,
            is_flagged: next.is_flagged,
          },
          immediate,
        )
        .catch(() => {
          // Error feedback handled by saver callbacks
        });
    },
    [sessionId, session?.status],
  );

  const currentQuestion = questions[currentIdx];

  const goToQuestion = useCallback(
    (nextIndex: number) => {
      if (currentQuestion) {
        saverRef.current?.flushQuestion(currentQuestion.id).catch(() => {
          // Error feedback handled by saver callbacks
        });
      }
      setCurrentIdx(nextIndex);
    },
    [currentQuestion],
  );

  const stats = useMemo(() => {
    let answered = 0;
    let flagged = 0;
    for (const q of questions) {
      const a = answerMap[q.id];
      if (isAnswerProvided(a?.answer_value)) answered++;
      if (a?.is_flagged) flagged++;
    }
    return { answered, flagged, unanswered: questions.length - answered };
  }, [questions, answerMap]);

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-500">Memuat lembar ujian...</p>
      </div>
    );
  }

  if (blockedAlert || session?.status === 'diblokir') {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900 rounded-xl p-6 text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-red-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Ujian Dihentikan Karena Batas Pelanggaran
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Sistem mendeteksi pelanggaran sebanyak {session?.violation_count}/
            {schedule?.anti_cheat.max_violations} kali. Seluruh jawaban yang telah Anda isi
            sebelumnya tetap tersimpan dan dinilai secara otomatis. Hubungi pengawas jika sesi
            perlu dibuka kembali.
          </p>

          {showResultsFlag && result ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 tabular-nums">
              <p className="text-xs text-slate-500">Nilai Akhir Dari Jawaban Tersimpan</p>
              <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
                {result.percentage}
              </p>
              <p
                className={`text-xs font-semibold ${
                  result.is_passed
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {result.is_passed ? 'Tuntas KKM' : 'Belum Tuntas'} (KKM {result.kkm})
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic">
              Nilai tidak ditampilkan langsung sesuai pengaturan ujian.
            </p>
          )}

          <div className="space-y-2">
            {showResultsFlag && result && (
              <button
                type="button"
                onClick={handleOpenReview}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
              >
                <BarChart3 className="w-4 h-4" />
                <span>Lihat Rekap &amp; Analisis Hasil</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/peserta')}
              className="w-full px-4 py-2.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
            >
              Kembali ke Dashboard Peserta
            </button>
          </div>
        </div>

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

  if (session?.status === 'selesai' || session?.status === 'dihentikan_paksa') {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-slate-50 dark:bg-slate-950">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Ujian Telah Selesai
          </h1>
          <p className="text-xs text-slate-500">
            Terima kasih, {user?.full_name}. Jawaban Anda untuk <strong>{schedule?.name}</strong>{' '}
            telah tersimpan.
          </p>

          {showResultsFlag && result ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1 tabular-nums">
              <p className="text-xs text-slate-500">Nilai Akhir Anda</p>
              <p className="text-3xl font-bold text-slate-900 dark:text-slate-100">
                {result.percentage}
              </p>
              <p
                className={`text-xs font-semibold ${
                  result.is_passed
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {result.is_passed ? 'Tuntas KKM' : 'Belum Tuntas'} (KKM {result.kkm})
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-500 italic">
              Hasil nilai tidak ditampilkan langsung sesuai pengaturan ujian.
            </p>
          )}

          <div className="space-y-2">
            {showResultsFlag && result && (
              <button
                type="button"
                onClick={handleOpenReview}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
              >
                <BarChart3 className="w-4 h-4" />
                <span>Lihat Rekap &amp; Analisis Hasil</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/peserta')}
              className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white"
            >
              Kembali ke Dashboard Peserta
            </button>
          </div>
        </div>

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

  const currentAnswer = currentQuestion ? answerMap[currentQuestion.id] : undefined;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      {/* Exam Top Bar */}
      <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
            {schedule?.name}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {user?.full_name}
            {user?.class_name ? ` · ${user.class_name}` : user?.category ? ` · ${user.category}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span
            className={`hidden sm:inline-flex items-center gap-1 text-xs ${
              saveStatus === 'error'
                ? 'text-red-600 dark:text-red-400 font-medium'
                : saveStatus === 'saved'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-slate-500'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            {saveStatus === 'saving'
              ? 'Menyimpan jawaban...'
              : saveStatus === 'saved'
                ? 'Jawaban tersimpan'
                : saveStatus === 'error'
                  ? 'Gagal menyimpan jawaban'
                  : 'Siap menyimpan otomatis'}
          </span>

          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-mono text-sm font-bold tabular-nums ${
              secondsLeft <= 300
                ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300'
                : 'border-slate-200 bg-slate-100 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>{formatTimer(secondsLeft)}</span>
          </div>

          {schedule?.anti_cheat.require_fullscreen && (
            <button
              type="button"
              onClick={() => document.documentElement.requestFullscreen?.()}
              aria-label="Aktifkan layar penuh"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setFinishConfirmOpen(true)}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white whitespace-nowrap"
          >
            Selesai Ujian
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Question Area */}
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
          {currentQuestion && (
            <>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  Soal Nomor {currentIdx + 1} dari {questions.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    persistAnswer(currentQuestion.id, {
                      is_flagged: !currentAnswer?.is_flagged,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    currentAnswer?.is_flagged
                      ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Flag className="w-3.5 h-3.5" />
                  <span>{currentAnswer?.is_flagged ? 'Ditandai' : 'Tandai Soal'}</span>
                </button>
              </div>

              <RichTextContent
                html={currentQuestion.prompt}
                className="text-base text-slate-900 dark:text-slate-100"
              />

              {currentQuestion.media_url && (
                <div>
                  <button
                    type="button"
                    onClick={() => setZoomedImageUrl(currentQuestion.media_url || null)}
                    aria-label="Perbesar gambar pendukung soal"
                    className="group relative inline-block rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-600/40 cursor-zoom-in"
                  >
                    <img
                      src={currentQuestion.media_url}
                      alt="Gambar pendukung soal"
                      referrerPolicy="no-referrer"
                      className="max-h-64 object-contain"
                    />
                    <span className="mt-1.5 mb-2 mx-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-slate-900/75 text-white group-hover:bg-emerald-700 transition-colors">
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>Klik untuk memperbesar gambar</span>
                    </span>
                  </button>
                </div>
              )}

              {/* Input by Question Type */}
              {(currentQuestion.question_type === 'pilihan_ganda' ||
                currentQuestion.question_type === 'benar_salah') && (
                <div className="space-y-2.5">
                  {currentQuestion.options.map((opt, optIdx) => {
                    const checked = currentAnswer?.answer_value === opt.id;
                    const displayLabel = String.fromCharCode(65 + optIdx);
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                          checked
                            ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${currentQuestion.id}`}
                          checked={checked}
                          onChange={() =>
                            persistAnswer(currentQuestion.id, { answer_value: opt.id })
                          }
                          className="mt-1"
                        />
                        <span className="text-sm text-slate-800 dark:text-slate-200 inline-flex items-start gap-2">
                          {currentQuestion.question_type === 'pilihan_ganda' && (
                            <strong className="shrink-0">{displayLabel}.</strong>
                          )}
                          <RichTextContent inline html={opt.option_text} />
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              {currentQuestion.question_type === 'pilihan_ganda_kompleks' && (
                <div className="space-y-2.5">
                  <p className="text-xs text-slate-500">Pilih lebih dari satu jawaban yang benar:</p>
                  {currentQuestion.options.map((opt, optIdx) => {
                    const selected = Array.isArray(currentAnswer?.answer_value)
                      ? currentAnswer.answer_value
                      : [];
                    const checked = selected.includes(opt.id);
                    const displayLabel = String.fromCharCode(65 + optIdx);
                    return (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                          checked
                            ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = checked
                              ? selected.filter((id) => id !== opt.id)
                              : [...selected, opt.id];
                            persistAnswer(currentQuestion.id, { answer_value: next });
                          }}
                          className="mt-1"
                        />
                        <span className="text-sm text-slate-800 dark:text-slate-200 inline-flex items-start gap-2">
                          <strong className="shrink-0">{displayLabel}.</strong>
                          <RichTextContent inline html={opt.option_text} />
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              {currentQuestion.question_type === 'menjodohkan' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500">
                    Pasangkan setiap pernyataan kiri dengan jawaban kanan yang sesuai:
                  </p>
                  {(() => {
                    const matchChoices = deduplicateMatchChoices(
                      currentQuestion.match_choices || [],
                    );
                    return currentQuestion.options.map((opt) => {
                      const pairs =
                        currentAnswer?.answer_value &&
                        typeof currentAnswer.answer_value === 'object' &&
                        !Array.isArray(currentAnswer.answer_value)
                          ? currentAnswer.answer_value
                          : {};
                      return (
                        <div
                          key={opt.id}
                          className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center p-3 rounded-xl border border-slate-200 dark:border-slate-800"
                        >
                          <span className="text-sm font-medium">{opt.option_text}</span>
                          <select
                            aria-label={`Pasangan untuk ${opt.option_text}`}
                            value={String(pairs[opt.id] || '').trim()}
                            onChange={(e) =>
                              persistAnswer(currentQuestion.id, {
                                answer_value: { ...pairs, [opt.id]: e.target.value },
                              })
                            }
                            className="px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            <option value="">Pilih pasangan...</option>
                            {matchChoices.map((choice) => (
                              <option key={choice} value={choice}>
                                {choice}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}

              {currentQuestion.question_type === 'isian_singkat' && (
                <div>
                  <label className="block text-xs font-medium mb-1.5">Jawaban Singkat</label>
                  <input
                    type="text"
                    value={
                      typeof currentAnswer?.answer_value === 'string'
                        ? currentAnswer.answer_value
                        : ''
                    }
                    onChange={(e) =>
                      persistAnswer(
                        currentQuestion.id,
                        { answer_value: e.target.value },
                        false,
                      )
                    }
                    onBlur={() =>
                      saverRef.current?.flushQuestion(currentQuestion.id).catch(() => {})
                    }
                    placeholder="Ketik jawaban singkat Anda..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}

              {currentQuestion.question_type === 'uraian' && (
                <RichTextEditor
                  key={currentQuestion.id}
                  id={`uraian-${currentQuestion.id}`}
                  label="Jawaban Uraian"
                  value={
                    typeof currentAnswer?.answer_value === 'string'
                      ? currentAnswer.answer_value
                      : ''
                  }
                  onChange={(html) =>
                    persistAnswer(currentQuestion.id, { answer_value: html }, false)
                  }
                  onBlur={() =>
                    saverRef.current?.flushQuestion(currentQuestion.id).catch(() => {})
                  }
                  disablePaste={Boolean(schedule?.anti_cheat.block_copy_paste)}
                  minHeight={180}
                  placeholder="Tuliskan penjelasan jawaban Anda secara lengkap..."
                />
              )}

              {/* Navigation Buttons */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => goToQuestion(Math.max(0, currentIdx - 1))}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium border border-slate-300 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Sebelumnya</span>
                </button>

                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => goToQuestion(Math.min(questions.length - 1, currentIdx + 1))}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
                  >
                    <span>Berikutnya</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (currentQuestion) {
                        saverRef.current?.flushQuestion(currentQuestion.id).catch(() => {});
                      }
                      setFinishConfirmOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
                  >
                    <span>Selesai Ujian</span>
                  </button>
                )}
              </div>
            </>
          )}
        </section>

        {/* Question Palette Sidebar */}
        <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Navigasi Soal
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Dijawab: {stats.answered} · Ditandai: {stats.flagged} · Belum: {stats.unanswered}
            </p>
          </div>

          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const a = answerMap[q.id];
              const hasAnswer = isAnswerProvided(a?.answer_value);
              const isCurrent = idx === currentIdx;
              const isFlagged = Boolean(a?.is_flagged);

              let tone =
                'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
              if (isFlagged) {
                tone =
                  'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700';
              } else if (hasAnswer) {
                tone = 'bg-emerald-700 text-white border-emerald-700';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  disabled={!schedule?.allow_navigation_jump && idx !== currentIdx}
                  onClick={() => goToQuestion(idx)}
                  className={`h-10 rounded-lg border text-xs font-semibold tabular-nums transition-all ${tone} ${
                    isCurrent ? 'ring-2 ring-offset-2 ring-emerald-600 dark:ring-offset-slate-900' : ''
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-2 text-[11px] text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-emerald-700 inline-block" />
              <span>Dijawab</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-amber-300 inline-block" />
              <span>Ditandai</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded bg-slate-200 dark:bg-slate-700 inline-block" />
              <span>Kosong</span>
            </div>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={finishConfirmOpen}
        onClose={() => setFinishConfirmOpen(false)}
        onConfirm={handleSubmitExam}
        loading={submitting}
        variant="primary"
        title="Akhiri Ujian Sekarang?"
        description={`Anda telah menjawab ${stats.answered} dari ${questions.length} soal (${stats.unanswered} belum dijawab, ${stats.flagged} ditandai). Setelah diakhiri, jawaban tidak dapat diubah lagi.`}
        confirmLabel="Ya, Akhiri & Kirim Jawaban"
      />

      <ImageLightboxModal
        src={zoomedImageUrl}
        alt={`Gambar Soal Nomor ${currentIdx + 1}`}
        onClose={() => setZoomedImageUrl(null)}
      />

      {violationModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="violation-modal-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border-2 border-amber-400 dark:border-amber-600 rounded-2xl shadow-2xl p-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h2
                id="violation-modal-title"
                className="text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                Pelanggaran Ujian Terdeteksi
              </h2>
              <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                Peringatan ke-{violationModal.count} dari batas {violationModal.max} pelanggaran
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {violationModal.description} Sesuai aturan ujian, lembar pengerjaan dijeda selama
                30 detik sebelum Anda dapat melanjutkan kembali.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 tabular-nums">
              <p className="text-[11px] uppercase tracking-wider text-slate-500">
                Waktu Jeda Tersisa
              </p>
              <p className="text-3xl font-mono font-bold text-amber-600 dark:text-amber-400 mt-1">
                {pauseSecondsLeft} detik
              </p>
            </div>

            <p className="text-[11px] text-slate-500">
              Jika mencapai {violationModal.max} kali pelanggaran, ujian akan dihentikan otomatis
              dan jawaban Anda tetap tersimpan serta dinilai.
            </p>

            <button
              type="button"
              disabled={pauseSecondsLeft > 0}
              onClick={() => {
                setViolationModal(null);
                setPauseSecondsLeft(0);
                violationActiveRef.current = false;
                lastViolationAtRef.current = Date.now();
              }}
              className="w-full py-2.5 px-4 rounded-lg text-sm font-semibold bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white transition-colors"
            >
              {pauseSecondsLeft > 0
                ? `Tunggu ${pauseSecondsLeft} detik untuk melanjutkan...`
                : 'Lanjutkan Ujian'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
