import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  KeyRound,
  RefreshCw,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { StatCard } from '../../components/common/StatCard';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../services/api';
import { computeUnitKetuntasan } from '../../utils/examLogic';
import {
  EDUCATION_UNITS,
  type AcademicYear,
  type ExamResult,
  type ExamSchedule,
  type ExamSession,
  type Participant,
  type QuestionBank,
  type Semester,
} from '../../types';

interface DashboardResponse {
  participants: Participant[];
  question_banks: QuestionBank[];
  exam_schedules: ExamSchedule[];
  active_tokens_count: number;
  exam_sessions: ExamSession[];
  exam_results: ExamResult[];
  academic_years: AcademicYear[];
  semesters: Semester[];
}

export function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [unitFilter, setUnitFilter] = useState<string>('Semua');
  const [yearFilter, setYearFilter] = useState<string>('Semua');
  const [semesterFilter, setSemesterFilter] = useState<string>('Semua');
  const [periodFilter, setPeriodFilter] = useState<string>('Semua');

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (unitFilter !== 'Semua') params.set('unit', unitFilter);
      if (yearFilter !== 'Semua') params.set('academic_year_id', yearFilter);
      if (semesterFilter !== 'Semua') params.set('semester_id', semesterFilter);
      const res = await apiFetch<DashboardResponse>(`/api/dashboard?${params.toString()}`, {
        retries: 1,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan dashboard.');
    } finally {
      setLoading(false);
    }
  }, [unitFilter, yearFilter, semesterFilter]);

  useEffect(() => {
    fetchDashboard();
    const timer = setInterval(fetchDashboard, 30000);
    return () => clearInterval(timer);
  }, [fetchDashboard]);

  const filteredSchedules = useMemo(() => {
    if (!data) return [];
    if (periodFilter === 'Semua') return data.exam_schedules;
    return data.exam_schedules.filter((s) => s.exam_type === periodFilter);
  }, [data, periodFilter]);

  const scheduleIdSet = useMemo(
    () => new Set(filteredSchedules.map((s) => s.id)),
    [filteredSchedules],
  );

  const stats = useMemo(() => {
    if (!data) return null;
    const participants = data.participants;
    const byUnit = EDUCATION_UNITS.map((u) => ({
      unit: u,
      jumlah: participants.filter((p) => p.unit === u).length,
    }));
    const siswaCount = participants.filter((p) => p.category === 'Siswa').length;
    const guruCount = participants.filter((p) => p.category === 'Guru').length;

    const ongoingExams = filteredSchedules.filter((s) => s.status === 'berlangsung').length;
    const completedExams = filteredSchedules.filter((s) => s.status === 'selesai').length;
    const scheduledExams = filteredSchedules.filter((s) => s.status === 'terjadwal').length;

    const relevantSessions = data.exam_sessions.filter((s) => scheduleIdSet.has(s.schedule_id));
    const attendedParticipantIds = new Set(relevantSessions.map((s) => s.participant_id));
    const notAttendedCount = participants.filter(
      (p) => p.is_active && !attendedParticipantIds.has(p.id),
    ).length;

    const relevantResults = data.exam_results.filter((r) => scheduleIdSet.has(r.schedule_id));
    const ketuntasanByUnit = computeUnitKetuntasan(relevantResults, participants);

    return {
      totalParticipants: participants.length,
      byUnit,
      siswaCount,
      guruCount,
      bankCount: data.question_banks.length,
      scheduleCount: filteredSchedules.length,
      activeTokensCount: data.active_tokens_count,
      ongoingExams,
      completedExams,
      scheduledExams,
      notAttendedCount,
      ketuntasanByUnit,
      statusChart: [
        { status: 'Terjadwal', jumlah: scheduledExams },
        { status: 'Berlangsung', jumlah: ongoingExams },
        { status: 'Selesai', jumlah: completedExams },
        { status: 'Draft', jumlah: filteredSchedules.filter((s) => s.status === 'draft').length },
      ],
      roleChart: [
        { name: 'Siswa', value: siswaCount },
        { name: 'Guru', value: guruCount },
      ],
    };
  }, [data, filteredSchedules, scheduleIdSet]);

  const examTypes = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.exam_schedules.map((s) => s.exam_type)));
  }, [data]);

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
        <p className="text-sm font-medium text-red-600 dark:text-red-400">{error}</p>
        <button
          type="button"
          onClick={fetchDashboard}
          className="mt-4 px-4 py-2 text-xs font-medium rounded-lg bg-emerald-700 text-white hover:bg-emerald-800"
        >
          Muat Ulang
        </button>
      </div>
    );
  }

  if (!data || !stats) return null;

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Ringkasan Pelaksanaan Ujian
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Statistik peserta, jadwal, token aktif, dan ketuntasan KKM per unit.
          </p>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 shrink-0">
          {user?.unit === 'Semua Unit' && (
            <select
              aria-label="Filter Unit Pendidikan"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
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
            aria-label="Filter Tahun Ajaran"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
          >
            <option value="Semua">Semua Tahun</option>
            {data.academic_years.map((ay) => (
              <option key={ay.id} value={ay.id}>
                TA {ay.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Semester"
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
          >
            <option value="Semua">Semua Semester</option>
            {data.semesters.map((s) => (
              <option key={s.id} value={s.id}>
                Semester {s.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Periode Ujian"
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
          >
            <option value="Semua">Semua Periode</option>
            {examTypes.map((et) => (
              <option key={et} value={et}>
                {et}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={fetchDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Perbarui</span>
          </button>
        </div>
      </div>

      {/* 9 Stat Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Seluruh Peserta Ujian"
          value={stats.totalParticipants}
          helper={`Siswa: ${stats.siswaCount} · Guru: ${stats.guruCount}`}
          icon={<Users className="w-5 h-5" />}
          accent="emerald"
        />
        <StatCard
          label="Bank Soal Tersedia"
          value={stats.bankCount}
          helper="Paket soal lintas unit"
          icon={<BookOpen className="w-5 h-5" />}
          accent="sky"
        />
        <StatCard
          label="Total Jadwal Ujian"
          value={stats.scheduleCount}
          helper={`${stats.ongoingExams} berlangsung · ${stats.completedExams} selesai`}
          icon={<CalendarClock className="w-5 h-5" />}
        />
        <StatCard
          label="Token Ujian Aktif"
          value={stats.activeTokensCount}
          helper="Token valid saat ini"
          icon={<KeyRound className="w-5 h-5" />}
          accent="amber"
        />
        <StatCard
          label="Ujian Sedang Berlangsung"
          value={stats.ongoingExams}
          helper="Sesi ujian terbuka"
          icon={<Clock className="w-5 h-5" />}
          accent="emerald"
        />
        <StatCard
          label="Ujian Sudah Selesai"
          value={stats.completedExams}
          helper="Siap dianalisis"
          icon={<CheckCircle2 className="w-5 h-5" />}
        />
        <StatCard
          label="Peserta Belum Mengikuti"
          value={stats.notAttendedCount}
          helper="Peserta aktif belum mulai"
          icon={<UserCheck className="w-5 h-5" />}
          accent="amber"
        />
        <StatCard
          label="Rincian Per Unit"
          value={stats.byUnit.map((u) => u.jumlah).join(' / ')}
          helper="Pra Dasar / SD / SMP / SMA"
          icon={<Users className="w-5 h-5" />}
        />
      </div>

      {/* Unit Breakdown Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.byUnit.map((item) => (
          <div
            key={item.unit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between"
          >
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Unit {item.unit}
            </span>
            <span className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {item.jumlah}
            </span>
          </div>
        ))}
      </div>

      {/* Interactive Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Peserta Berdasarkan Unit
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Distribusi peserta pada Pra Dasar, SD, SMP, dan SMA
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.byUnit}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.35} />
                <XAxis dataKey="unit" interval={0} tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="jumlah" name="Peserta" fill="#047857" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Komposisi Siswa &amp; Guru
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Perbandingan kategori peserta terdaftar
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.roleChart}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={4}
                >
                  <Cell fill="#047857" />
                  <Cell fill="#0284c7" />
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Ujian Berdasarkan Status
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Status jadwal ujian sesuai filter terpilih
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.statusChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.35} />
                <XAxis dataKey="status" interval={0} tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="jumlah" name="Jadwal" fill="#0284c7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Ketuntasan Chart & Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Ketuntasan Hasil Ujian Berdasarkan Unit
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Perbandingan peserta tuntas dan belum tuntas berdasarkan KKM ujian
          </p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.ketuntasanByUnit}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.35} />
                <XAxis dataKey="unit" interval={0} tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="passedCount" name="Tuntas" fill="#16a34a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="failedCount" name="Belum Tuntas" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Persentase Ketuntasan KKM per Unit
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Rekapitulasi nilai terhadap batas KKM
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 font-semibold">Unit</th>
                  <th className="py-2 font-semibold text-right">Peserta</th>
                  <th className="py-2 font-semibold text-right">Tuntas</th>
                  <th className="py-2 font-semibold text-right">Belum</th>
                  <th className="py-2 font-semibold text-right">Ketuntasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 tabular-nums">
                {stats.ketuntasanByUnit.map((row) => (
                  <tr key={row.unit}>
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {row.unit}
                    </td>
                    <td className="py-2.5 text-right">{row.totalParticipants}</td>
                    <td className="py-2.5 text-right text-emerald-700 dark:text-emerald-400 font-medium">
                      {row.passedCount}
                    </td>
                    <td className="py-2.5 text-right text-red-600 dark:text-red-400 font-medium">
                      {row.failedCount}
                    </td>
                    <td className="py-2.5 text-right font-semibold">{row.passRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
