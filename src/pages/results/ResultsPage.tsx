import { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Award,
  BarChart3,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  Table2,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StatCard } from '../../components/common/StatCard';
import { DataTable, type TableColumn } from '../../components/common/DataTable';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { SessionReviewModal } from '../../components/results/SessionReviewModal';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { apiFetch } from '../../services/api';
import {
  downloadBatchAnswerSheetsDoc,
  downloadParticipantAnswerSheetDoc,
  downloadScheduleRecapExcel,
  toExportBrand,
} from '../../utils/documentExport';
import { computeResultAnalytics, isAnswerProvided } from '../../utils/examLogic';
import {
  buildSessionReviewFromScheduleRecap,
  computeScheduleOptionDistributions,
  formatCompactRecapAnswer,
  getDifficultyBadgeLabel,
  sortItemAnalysisByNumber,
} from '../../utils/examReview';
import { stripRichTextToPlain } from '../../utils/richText';
import {
  EDUCATION_UNITS,
  QUESTION_TYPE_LABELS,
  type AcademicYear,
  type ExamSchedule,
  type QuestionBank,
  type ResultRow,
  type ScheduleAnswerRecapData,
  type ScheduleOptionDistribution,
  type ScheduleQuestionAnalysis,
  type SchoolProfile,
  type Semester,
  type SessionReviewData,
} from '../../types';

export function ResultsPage() {
  const { user, brand } = useAuth();
  const { showToast } = useToast();

  const [rows, setRows] = useState<ResultRow[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
  const [schoolProfile, setSchoolProfile] = useState<SchoolProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState('Semua');
  const [semesterFilter, setSemesterFilter] = useState('Semua');
  const [unitFilter, setUnitFilter] = useState('Semua');
  const [classFilter, setClassFilter] = useState('Semua');
  const [scheduleFilter, setScheduleFilter] = useState('Semua');
  const [breakdownTab, setBreakdownTab] = useState<'unit' | 'kelas' | 'mapel'>('unit');

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewData, setReviewData] = useState<SessionReviewData | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [retakeTarget, setRetakeTarget] = useState<ResultRow | null>(null);
  const [retakeLoading, setRetakeLoading] = useState(false);

  const [analysisScheduleId, setAnalysisScheduleId] = useState('');
  const [analysisTab, setAnalysisTab] = useState<'recap' | 'items'>('recap');
  const [analysisData, setAnalysisData] = useState<{
    schedule: ExamSchedule;
    bank: QuestionBank;
    total_participants: number;
    items: ScheduleQuestionAnalysis[];
  } | null>(null);
  const [recapData, setRecapData] = useState<ScheduleAnswerRecapData | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [downloadingSessionId, setDownloadingSessionId] = useState<string | null>(null);

  const fetchResults = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        rows: ResultRow[];
        academic_years: AcademicYear[];
        semesters: Semester[];
        schedules: ExamSchedule[];
        school_profile: SchoolProfile;
      }>('/api/results');
      setRows(res.rows);
      setAcademicYears(res.academic_years);
      setSemesters(res.semesters);
      setSchedules(res.schedules);
      setSchoolProfile(res.school_profile);
      setAnalysisScheduleId((prev) => {
        if (prev && res.schedules.some((s) => s.id === prev)) return prev;
        return res.rows[0]?.schedule.id || res.schedules[0]?.id || '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat hasil ujian.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchResults();
  }, [fetchResults]);

  const fetchItemAnalysis = useCallback(async (scheduleId: string) => {
    if (!scheduleId) {
      setAnalysisData(null);
      setRecapData(null);
      return;
    }
    setAnalysisLoading(true);
    setAnalysisError(null);
    try {
      const [analysisRes, recapRes] = await Promise.all([
        apiFetch<{
          schedule: ExamSchedule;
          bank: QuestionBank;
          total_participants: number;
          items: ScheduleQuestionAnalysis[];
        }>(`/api/results/schedule/${scheduleId}/analysis`),
        apiFetch<ScheduleAnswerRecapData>(`/api/results/schedule/${scheduleId}/recap`),
      ]);
      setAnalysisData({
        ...analysisRes,
        items: sortItemAnalysisByNumber(analysisRes.items),
      });
      setRecapData(recapRes);
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Gagal memuat rekap dan analisis hasil ujian.',
      );
    } finally {
      setAnalysisLoading(false);
    }
  }, []);

  useEffect(() => {
    if (analysisScheduleId) {
      fetchItemAnalysis(analysisScheduleId);
    }
  }, [analysisScheduleId, fetchItemAnalysis]);

  const handleOpenSessionReview = async (sessionId: string) => {
    setReviewOpen(true);
    setReviewLoading(true);
    setReviewError(null);
    setReviewData(null);
    try {
      const res = await apiFetch<SessionReviewData>(`/api/results/${sessionId}/review`);
      setReviewData(res);
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : 'Gagal memuat rekap jawaban peserta.',
      );
    } finally {
      setReviewLoading(false);
    }
  };

  const handleDownloadAnswerSheet = async (sessionId: string) => {
    setDownloadingSessionId(sessionId);
    try {
      const res = await apiFetch<SessionReviewData>(`/api/results/${sessionId}/review`);
      downloadParticipantAnswerSheetDoc({
        review: res,
        brand: toExportBrand(schoolProfile, brand),
      });
      showToast(
        `Lembar jawaban ${res.participant.full_name} (.doc) berhasil diunduh`,
        'success',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal mengunduh lembar jawaban peserta.',
        'error',
      );
    } finally {
      setDownloadingSessionId(null);
    }
  };

  const handleConfirmRetake = async () => {
    if (!retakeTarget) return;
    setRetakeLoading(true);
    try {
      await apiFetch(`/api/monitoring/sessions/${retakeTarget.result.session_id}/reset`, {
        method: 'POST',
      });
      showToast(
        `Sesi diblokir ${retakeTarget.participant.full_name} dibuka kembali untuk ujian ulang.`,
        'success',
      );
      setRetakeTarget(null);
      await fetchResults();
      if (analysisScheduleId) {
        fetchItemAnalysis(analysisScheduleId);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Gagal membuka ulang sesi ujian.',
        'error',
      );
    } finally {
      setRetakeLoading(false);
    }
  };

  const availableClasses = useMemo(() => {
    const classes = new Set<string>();
    for (const r of rows) {
      if (unitFilter === 'Semua' || r.participant.unit === unitFilter) {
        classes.add(r.participant.class_name);
      }
    }
    return Array.from(classes).sort();
  }, [rows, unitFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (yearFilter !== 'Semua' && r.schedule.academic_year_id !== yearFilter) return false;
      if (semesterFilter !== 'Semua' && r.schedule.semester_id !== semesterFilter) return false;
      if (unitFilter !== 'Semua' && r.participant.unit !== unitFilter) return false;
      if (classFilter !== 'Semua' && r.participant.class_name !== classFilter) return false;
      if (scheduleFilter !== 'Semua' && r.schedule.id !== scheduleFilter) return false;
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
  }, [rows, yearFilter, semesterFilter, unitFilter, classFilter, scheduleFilter, search]);

  const analytics = useMemo(
    () => computeResultAnalytics(filtered.map((r) => r.result)),
    [filtered],
  );

  const breakdownRows = useMemo(() => {
    const groups = new Map<string, ResultRow[]>();
    for (const item of filtered) {
      const key =
        breakdownTab === 'unit'
          ? item.participant.unit
          : breakdownTab === 'kelas'
            ? item.participant.class_name
              ? `${item.participant.unit} · ${item.participant.class_name}`
              : `${item.participant.unit} · Guru (Tanpa Kelas)`
            : `${item.bank.subject} (${item.bank.unit})`;
      const arr = groups.get(key) || [];
      arr.push(item);
      groups.set(key, arr);
    }
    return Array.from(groups.entries()).map(([label, items]) => {
      const summary = computeResultAnalytics(items.map((i) => i.result));
      return { label, ...summary };
    });
  }, [filtered, breakdownTab]);

  const handleExportExcel = () => {
    const detailRows = filtered.map((r, idx) => ({
      No: idx + 1,
      Nama_Peserta: r.participant.full_name,
      Kode_Peserta: r.participant.participant_code,
      Unit: r.participant.unit,
      Kelas: r.participant.class_name,
      Nama_Ujian: r.schedule.name,
      Mata_Pelajaran: r.bank.subject,
      Nilai: r.result.percentage,
      KKM: r.result.kkm,
      Status_Ketuntasan: r.result.is_passed ? 'Tuntas' : 'Belum Tuntas',
      Waktu_Mulai: new Date(r.result.started_at).toLocaleString('id-ID'),
      Waktu_Selesai: new Date(r.result.finished_at).toLocaleString('id-ID'),
      Durasi_Menit: Math.max(1, Math.round(r.result.duration_seconds / 60)),
    }));

    const summaryRows = [
      { Metrik: 'Jumlah Peserta', Nilai: analytics.count },
      { Metrik: 'Nilai Tertinggi', Nilai: analytics.highest },
      { Metrik: 'Nilai Terendah', Nilai: analytics.lowest },
      { Metrik: 'Rata-rata', Nilai: analytics.average },
      { Metrik: 'Median', Nilai: analytics.median },
      { Metrik: 'Peserta Tuntas', Nilai: analytics.passCount },
      { Metrik: 'Peserta Belum Tuntas', Nilai: analytics.failCount },
      { Metrik: 'Persentase Ketuntasan (%)', Nilai: analytics.passRate },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Hasil Ujian');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Ringkasan Analisis');
    XLSX.writeFile(wb, `Laporan_Hasil_Ujian_Al_Jannah_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('Laporan Excel berhasil diekspor', 'success');
  };

  const columns: TableColumn<ResultRow>[] = [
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
      header: 'Ujian & Mapel',
      render: (r) => (
        <div>
          <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
            {r.schedule.name}
          </p>
          <p className="text-xs text-slate-500">{r.bank.subject}</p>
        </div>
      ),
    },
    {
      key: 'score',
      header: 'Nilai / KKM',
      align: 'right',
      render: (r) => (
        <span className="font-bold tabular-nums">
          {r.result.percentage} <span className="text-xs font-normal text-slate-500">/ {r.result.kkm}</span>
        </span>
      ),
    },
    {
      key: 'passed',
      header: 'Ketuntasan',
      render: (r) => (
        <div>
          <span
            className={`text-xs font-semibold ${
              r.result.is_passed
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {r.result.is_passed ? 'Tuntas' : 'Belum Tuntas'}
          </span>
          {r.session_status === 'diblokir' && (
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
              Diblokir (3x Pelanggaran)
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'duration',
      header: 'Waktu & Durasi',
      render: (r) => (
        <div className="text-xs tabular-nums">
          <p>{new Date(r.result.finished_at).toLocaleString('id-ID')}</p>
          <p className="text-slate-500">
            Durasi: {Math.max(1, Math.round(r.result.duration_seconds / 60))} menit
          </p>
        </div>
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
            onClick={() => handleOpenSessionReview(r.result.session_id)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Rekap</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadAnswerSheet(r.result.session_id)}
            disabled={downloadingSessionId === r.result.session_id}
            aria-label={`Unduh Lembar Jawaban ${r.participant.full_name}`}
            title="Unduh Lembar Jawaban Peserta (.doc)"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>{downloadingSessionId === r.result.session_id ? '...' : 'Unduh LJ'}</span>
          </button>
          {r.session_status === 'diblokir' &&
            (user?.role === 'administrator' || user?.role === 'operator') && (
              <button
                type="button"
                onClick={() => setRetakeTarget(r)}
                title="Buka kembali untuk ujian ulang"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-sky-600 text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/30 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Ujian Ulang</span>
              </button>
            )}
        </div>
      ),
    },
  ];

  const optionDistributions = useMemo(() => {
    if (!recapData) return new Map<string, ScheduleOptionDistribution>();
    const list = computeScheduleOptionDistributions(recapData.questions, recapData.participants);
    return new Map<string, ScheduleOptionDistribution>(list.map((d) => [d.question_id, d]));
  }, [recapData]);

  const handleExportItemAnalysis = () => {
    if (!analysisData || analysisData.items.length === 0) return;
    const sheetRows = analysisData.items.map((item) => ({
      No_Soal: item.number,
      Tipe_Soal: QUESTION_TYPE_LABELS[item.question_type],
      Pertanyaan: stripRichTextToPlain(item.prompt),
      Bobot: item.weight,
      Peserta: item.attempts,
      Terjawab: item.answered_count,
      Kosong: item.unanswered_count,
      Benar: item.correct_count,
      Salah: item.incorrect_count,
      Esai_Manual: item.manual_count,
      Rata_Rata_Poin: item.avg_points,
      Tingkat_Benar_Persen: item.correct_rate,
      Kategori_Kesukaran: getDifficultyBadgeLabel(item.correct_rate).label,
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetRows), 'Analisis Butir Soal');
    XLSX.writeFile(
      wb,
      `Analisis_Butir_Soal_${analysisData.schedule.name.replace(/\s+/g, '_')}.xlsx`,
    );
    showToast('Analisis butir soal berhasil diekspor', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Print Header */}
      <div className="hidden print:flex items-center gap-4 pb-4 border-b border-slate-300">
        <img
          src={schoolProfile?.logo_url || brand.logo_url}
          alt={brand.school_name}
          className="w-14 h-14 object-contain"
        />
        <div>
          <h1 className="text-lg font-bold">{schoolProfile?.school_name || brand.school_name}</h1>
          <p className="text-xs text-slate-600">{schoolProfile?.address}</p>
          <p className="text-sm font-semibold mt-1">Laporan Hasil Ujian &amp; Analisis Ketuntasan</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Hasil Ujian &amp; Analisis Nilai
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Evaluasi capaian nilai, median, distribusi, ketuntasan KKM, serta ekspor laporan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Laporan</span>
          </button>
        </div>
      </div>

      {/* Analytics Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Rata-rata & Median"
          value={analytics.average}
          helper={`Median: ${analytics.median}`}
          icon={<Award className="w-5 h-5" />}
          accent="sky"
        />
        <StatCard
          label="Nilai Tertinggi"
          value={analytics.highest}
          helper={`Dari ${analytics.count} peserta`}
          icon={<TrendingUp className="w-5 h-5" />}
          accent="emerald"
        />
        <StatCard
          label="Nilai Terendah"
          value={analytics.lowest}
          helper="Skala 0 - 100"
          icon={<TrendingDown className="w-5 h-5" />}
          accent="amber"
        />
        <StatCard
          label="Ketuntasan KKM"
          value={`${analytics.passRate}%`}
          helper={`Tuntas: ${analytics.passCount} · Belum: ${analytics.failCount}`}
          icon={<Users className="w-5 h-5" />}
          accent="emerald"
        />
      </div>

      {/* Charts & Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Distribusi Nilai Peserta
          </h3>
          <p className="text-xs text-slate-500 mb-4">Rentang nilai sesuai filter aktif</p>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.35} />
                <XAxis dataKey="range" interval={0} tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" name="Peserta" fill="#047857" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Analisis Perbandingan Nilai
              </h3>
              <p className="text-xs text-slate-500">
                Rincian capaian berdasarkan unit, kelas, atau mata pelajaran
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start no-print">
              {(
                [
                  { id: 'unit', label: 'Unit' },
                  { id: 'kelas', label: 'Kelas' },
                  { id: 'mapel', label: 'Mapel' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setBreakdownTab(t.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                    breakdownTab === t.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 font-semibold">Kelompok</th>
                  <th className="py-2 font-semibold text-right">Peserta</th>
                  <th className="py-2 font-semibold text-right">Rata-rata</th>
                  <th className="py-2 font-semibold text-right">Tertinggi</th>
                  <th className="py-2 font-semibold text-right">Ketuntasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {breakdownRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      Tidak ada data untuk dianalisis.
                    </td>
                  </tr>
                ) : (
                  breakdownRows.map((b) => (
                    <tr key={b.label}>
                      <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        {b.label}
                      </td>
                      <td className="py-2.5 text-right">{b.count}</td>
                      <td className="py-2.5 text-right font-semibold">{b.average}</td>
                      <td className="py-2.5 text-right">{b.highest}</td>
                      <td className="py-2.5 text-right text-emerald-700 dark:text-emerald-400 font-semibold">
                        {b.passRate}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Results Table with Filters */}
      <DataTable
        data={filtered}
        columns={columns}
        keyExtractor={(r) => r.result.id}
        loading={loading}
        error={error}
        onRetry={fetchResults}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Cari nama peserta, kode, atau ujian..."
        filters={
          <>
            <select
              aria-label="Filter Tahun Ajaran"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Semua">Semua Tahun</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter Semester"
              value={semesterFilter}
              onChange={(e) => setSemesterFilter(e.target.value)}
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Semua">Semua Semester</option>
              {semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {user?.unit === 'Semua Unit' && (
              <select
                aria-label="Filter Unit"
                value={unitFilter}
                onChange={(e) => {
                  setUnitFilter(e.target.value);
                  setClassFilter('Semua');
                }}
                className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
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
              aria-label="Filter Kelas"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Semua">Semua Kelas</option>
              {availableClasses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter Ujian"
              value={scheduleFilter}
              onChange={(e) => setScheduleFilter(e.target.value)}
              className="px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="Semua">Semua Ujian</option>
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </>
        }
      />

      {/* Per-Schedule Answer Recap Matrix & Question Item Analysis */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Rekap &amp; Analisis Hasil Jawaban Peserta Ujian</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Pantau matriks jawaban seluruh peserta per soal, sebaran pilihan, daya serap soal, dan unduh lembar jawaban.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <select
              aria-label="Pilih Jadwal untuk Rekap dan Analisis"
              value={analysisScheduleId}
              onChange={(e) => setAnalysisScheduleId(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">Pilih jadwal ujian...</option>
              {schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.unit})
                </option>
              ))}
            </select>
            {recapData && recapData.participants.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  downloadBatchAnswerSheetsDoc({
                    recap: recapData,
                    brand: toExportBrand(schoolProfile, brand),
                  });
                  showToast(
                    `Kumpulan lembar jawaban (${recapData.participants.length} peserta) berhasil diunduh`,
                    'success',
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Unduh Semua LJ (.doc)</span>
              </button>
            )}
            {recapData && recapData.questions.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  downloadScheduleRecapExcel(recapData, analysisData?.items);
                  showToast('Rekap jawaban & analisis lengkap (.xlsx) berhasil diekspor', 'success');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>Export Rekap (.xlsx)</span>
              </button>
            )}
            {analysisData && analysisData.items.length > 0 && (
              <button
                type="button"
                onClick={handleExportItemAnalysis}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Analisis</span>
              </button>
            )}
          </div>
        </div>

        {analysisLoading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Menghitung rekap jawaban dan analisis butir soal...
          </div>
        ) : analysisError ? (
          <div className="p-4 rounded-lg border border-red-200 dark:border-red-900 text-xs text-red-600 dark:text-red-400">
            {analysisError}
          </div>
        ) : !analysisData ? (
          <p className="py-8 text-center text-xs text-slate-500">
            Pilih jadwal ujian untuk melihat rekap jawaban peserta dan analisis butir soal.
          </p>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                <span>
                  Mata Pelajaran:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {analysisData.bank.subject}
                  </strong>
                </span>
                <span>
                  Total Soal:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {analysisData.items.length}
                  </strong>
                </span>
                <span>
                  Peserta Dinilai:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {recapData?.participants.length ?? analysisData.total_participants}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start no-print">
                <button
                  type="button"
                  onClick={() => setAnalysisTab('recap')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    analysisTab === 'recap'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  <span>Matriks Rekap Jawaban</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAnalysisTab('items')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    analysisTab === 'items'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  <span>Analisis Butir Soal &amp; Opsi</span>
                </button>
              </div>
            </div>

            {analysisTab === 'recap' ? (
              !recapData || recapData.participants.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500">
                  Belum ada peserta yang menyelesaikan ujian pada jadwal ini.
                </p>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-100 dark:bg-emerald-950 border border-emerald-400 inline-block" />
                      Benar
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-red-100 dark:bg-red-950 border border-red-400 inline-block" />
                      Salah
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-100 dark:bg-amber-950 border border-amber-400 inline-block" />
                      Uraian / Rubrik
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 inline-block" />
                      Kosong
                    </span>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2.5 px-3 font-semibold min-w-[170px] sticky left-0 bg-slate-50 dark:bg-slate-950 z-10">
                            Peserta
                          </th>
                          <th className="py-2.5 px-2 font-semibold text-right whitespace-nowrap">
                            Nilai
                          </th>
                          <th className="py-2.5 px-2 font-semibold text-center whitespace-nowrap">
                            B / S / K
                          </th>
                          {recapData.questions.map((q, idx) => (
                            <th
                              key={q.id}
                              title={stripRichTextToPlain(q.prompt)}
                              className="py-2.5 px-2 font-semibold text-center whitespace-nowrap tabular-nums"
                            >
                              #{idx + 1}
                            </th>
                          ))}
                          <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                            Lembar Jawaban
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                        {recapData.participants.map((row) => {
                          const ansMap = new Map(row.answers.map((a) => [a.question_id, a]));
                          let bCount = 0;
                          let sCount = 0;
                          let kCount = 0;
                          for (const q of recapData.questions) {
                            const entry = ansMap.get(q.id);
                            const answered = entry ? isAnswerProvided(entry.answer_value) : false;
                            if (!answered) kCount++;
                            else if (entry?.is_correct === true) bCount++;
                            else if (entry?.is_correct === false) sCount++;
                          }

                          return (
                            <tr key={row.session.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                              <td className="py-2 px-3 sticky left-0 bg-white dark:bg-slate-900 z-10">
                                <p className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[180px]">
                                  {row.participant.full_name}
                                </p>
                                <p className="text-[11px] text-slate-500 font-mono">
                                  {row.participant.participant_code} · {row.participant.unit}
                                  {row.participant.class_name ? ` ${row.participant.class_name}` : ''}
                                </p>
                              </td>
                              <td className="py-2 px-2 text-right whitespace-nowrap">
                                <span
                                  className={`font-bold ${
                                    row.result.is_passed
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-red-600 dark:text-red-400'
                                  }`}
                                >
                                  {row.result.percentage}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-center whitespace-nowrap text-[11px]">
                                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                  {bCount}
                                </span>
                                {' / '}
                                <span className="text-red-600 dark:text-red-400 font-semibold">
                                  {sCount}
                                </span>
                                {' / '}
                                <span className="text-slate-500">{kCount}</span>
                              </td>
                              {recapData.questions.map((q, qIdx) => {
                                const entry = ansMap.get(q.id);
                                const answered = entry ? isAnswerProvided(entry.answer_value) : false;
                                const cellLabel = formatCompactRecapAnswer(q, entry);
                                const cellClass = !answered
                                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                                  : entry?.is_correct === true
                                    ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                                    : entry?.is_correct === false
                                      ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900'
                                      : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900';

                                return (
                                  <td key={q.id} className="py-2 px-1.5 text-center">
                                    <span
                                      title={`Soal #${qIdx + 1}: ${cellLabel} (${entry?.points_earned ?? 0}/${q.weight} poin)`}
                                      className={`inline-block min-w-[28px] max-w-[80px] truncate px-1.5 py-0.5 rounded text-[11px] font-medium ${cellClass}`}
                                    >
                                      {cellLabel}
                                    </span>
                                  </td>
                                );
                              })}
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewData(
                                        buildSessionReviewFromScheduleRecap(recapData, row),
                                      );
                                      setReviewError(null);
                                      setReviewLoading(false);
                                      setReviewOpen(true);
                                    }}
                                    className="px-2 py-1 rounded border border-emerald-600 text-emerald-700 dark:text-emerald-400 text-[11px] font-medium hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                                  >
                                    Rekap
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const built = buildSessionReviewFromScheduleRecap(
                                        recapData,
                                        row,
                                      );
                                      downloadParticipantAnswerSheetDoc({
                                        review: built,
                                        brand: toExportBrand(schoolProfile, brand),
                                      });
                                      showToast(
                                        `Lembar jawaban ${row.participant.full_name} (.doc) berhasil diunduh`,
                                        'success',
                                      );
                                    }}
                                    aria-label={`Unduh LJ Matriks ${row.participant.full_name}`}
                                    className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    LJ (.doc)
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2.5 px-2 font-semibold w-12">No</th>
                      <th className="py-2.5 px-2 font-semibold">Ringkasan Soal &amp; Sebaran Pilihan</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Terjawab</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Benar</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Salah</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Rata-rata Poin</th>
                      <th className="py-2.5 px-2 font-semibold text-right">Daya Serap</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                    {analysisData.items.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-500">
                          Belum ada butir soal pada bank soal jadwal ini.
                        </td>
                      </tr>
                    ) : (
                      analysisData.items.map((item) => {
                        const diff = getDifficultyBadgeLabel(item.correct_rate);
                        const diffClass =
                          diff.tone === 'emerald'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : diff.tone === 'amber'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400';
                        const dist = optionDistributions.get(item.question_id);

                        return (
                          <tr key={item.question_id}>
                            <td className="py-2.5 px-2 font-bold text-slate-700 dark:text-slate-300 align-top">
                              #{item.number}
                            </td>
                            <td className="py-2.5 px-2 max-w-md space-y-1">
                              <p className="text-slate-900 dark:text-slate-100 line-clamp-2">
                                {stripRichTextToPlain(item.prompt) || '(Soal tanpa teks)'}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {QUESTION_TYPE_LABELS[item.question_type]} · Bobot {item.weight}
                              </p>
                              {dist && dist.entries.length > 0 && (
                                <p className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-2.5 gap-y-0.5 pt-0.5">
                                  {dist.entries.map((opt) => (
                                    <span
                                      key={opt.option_id}
                                      className={
                                        opt.is_correct
                                          ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                          : ''
                                      }
                                    >
                                      {opt.label}: {opt.count} ({opt.percentage}%)
                                      {opt.is_correct ? ' [Kunci]' : ''}
                                    </span>
                                  ))}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-2 text-right">
                              {item.answered_count}/{item.attempts}
                            </td>
                            <td className="py-2.5 px-2 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                              {item.correct_count}
                            </td>
                            <td className="py-2.5 px-2 text-right text-red-600 dark:text-red-400">
                              {item.incorrect_count}
                              {item.manual_count > 0 ? ` (+${item.manual_count} esai)` : ''}
                            </td>
                            <td className="py-2.5 px-2 text-right font-medium">
                              {item.avg_points} / {item.weight}
                            </td>
                            <td className="py-2.5 px-2 text-right">
                              <span className={`font-semibold ${diffClass}`}>
                                {item.correct_rate}% ({diff.label})
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      <SessionReviewModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        review={reviewData}
        loading={reviewLoading}
        error={reviewError}
        mode="admin"
        brandHeader={toExportBrand(schoolProfile, brand)}
      />

      <ConfirmDialog
        open={Boolean(retakeTarget)}
        onClose={() => setRetakeTarget(null)}
        onConfirm={handleConfirmRetake}
        loading={retakeLoading}
        variant="primary"
        title="Buka Ujian Ulang Peserta Diblokir"
        description={
          retakeTarget
            ? `Sesi ${retakeTarget.participant.full_name} pada "${retakeTarget.schedule.name}" dihentikan karena batas pelanggaran. Hapus sesi & hasil sementara agar peserta dapat mengikuti ujian ulang dari awal?`
            : ''
        }
        confirmLabel="Ya, Buka Ujian Ulang"
      />
    </div>
  );
}
