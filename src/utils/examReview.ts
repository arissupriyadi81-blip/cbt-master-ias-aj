import type {
  Question,
  QuestionType,
  ScheduleAnswerRecapData,
  ScheduleOptionDistribution,
  ScheduleQuestionAnalysis,
  ScheduleRecapAnswerEntry,
  ScheduleRecapParticipantRow,
  SessionReviewData,
  SessionReviewItem,
} from '../types';
import { isAnswerProvided } from './examLogic';
import { stripRichTextToPlain } from './richText';

export interface SessionReviewSummary {
  totalQuestions: number;
  answeredCount: number;
  unansweredCount: number;
  correctCount: number;
  incorrectCount: number;
  manualCount: number;
  totalPoints: number;
  maxPoints: number;
  accuracyPercent: number;
  byType: {
    questionType: QuestionType;
    total: number;
    answered: number;
    correct: number;
    incorrect: number;
    manual: number;
    points: number;
    maxPoints: number;
  }[];
}

export function computeSessionReviewSummary(
  items: SessionReviewItem[],
): SessionReviewSummary {
  let answeredCount = 0;
  let correctCount = 0;
  let incorrectCount = 0;
  let manualCount = 0;
  let totalPoints = 0;
  let maxPoints = 0;

  const typeMap = new Map<
    QuestionType,
    {
      questionType: QuestionType;
      total: number;
      answered: number;
      correct: number;
      incorrect: number;
      manual: number;
      points: number;
      maxPoints: number;
    }
  >();

  for (const item of items) {
    const answered = isAnswerProvided(item.answer_value);
    if (answered) answeredCount++;

    if (item.is_correct === true) correctCount++;
    else if (item.is_correct === false) incorrectCount++;
    else manualCount++;

    const pts = Number(item.points_earned || 0);
    const weight = Number(item.weight || 0);
    totalPoints += pts;
    maxPoints += weight;

    const bucket = typeMap.get(item.question_type) || {
      questionType: item.question_type,
      total: 0,
      answered: 0,
      correct: 0,
      incorrect: 0,
      manual: 0,
      points: 0,
      maxPoints: 0,
    };
    bucket.total++;
    if (answered) bucket.answered++;
    if (item.is_correct === true) bucket.correct++;
    else if (item.is_correct === false) bucket.incorrect++;
    else bucket.manual++;
    bucket.points = Math.round((bucket.points + pts) * 100) / 100;
    bucket.maxPoints = Math.round((bucket.maxPoints + weight) * 100) / 100;
    typeMap.set(item.question_type, bucket);
  }

  const totalQuestions = items.length;
  const accuracyPercent =
    maxPoints > 0 ? Math.round((totalPoints / maxPoints) * 10000) / 100 : 0;

  return {
    totalQuestions,
    answeredCount,
    unansweredCount: Math.max(0, totalQuestions - answeredCount),
    correctCount,
    incorrectCount,
    manualCount,
    totalPoints: Math.round(totalPoints * 100) / 100,
    maxPoints: Math.round(maxPoints * 100) / 100,
    accuracyPercent,
    byType: Array.from(typeMap.values()),
  };
}

/**
 * Formats a participant's answer value into readable lines for review tables and modals.
 */
export function formatParticipantAnswerText(item: SessionReviewItem): string {
  const val = item.answer_value;
  if (!isAnswerProvided(val)) return 'Belum dijawab';

  if (item.question_type === 'pilihan_ganda' || item.question_type === 'benar_salah') {
    const opt = item.options.find((o) => o.id === val);
    if (!opt) return String(val);
    const optPlain = stripRichTextToPlain(opt.option_text);
    return item.question_type === 'benar_salah' ? optPlain : `${opt.label}. ${optPlain}`;
  }

  if (item.question_type === 'pilihan_ganda_kompleks') {
    const ids = Array.isArray(val) ? val : [];
    const matched = item.options
      .filter((o) => ids.includes(o.id))
      .map((o) => `${o.label}. ${stripRichTextToPlain(o.option_text)}`);
    return matched.length > 0 ? matched.join('; ') : 'Belum dijawab';
  }

  if (item.question_type === 'menjodohkan') {
    const pairs =
      val && typeof val === 'object' && !Array.isArray(val)
        ? (val as Record<string, string>)
        : {};
    const formatted = item.options.map(
      (o) => `${stripRichTextToPlain(o.option_text)} → ${stripRichTextToPlain(pairs[o.id] || '(kosong)')}`,
    );
    return formatted.join(' | ');
  }

  if (item.question_type === 'uraian') {
    return stripRichTextToPlain(typeof val === 'string' ? val : '');
  }

  return typeof val === 'string' ? val : JSON.stringify(val);
}

/**
 * Formats the official correct answer key for display when explanation/key visibility is allowed.
 */
export function formatCorrectKeyText(item: SessionReviewItem): string {
  if (item.question_type === 'pilihan_ganda' || item.question_type === 'benar_salah') {
    const correct = item.options.filter((o) => o.is_correct);
    return (
      correct
        .map((o) => {
          const optPlain = stripRichTextToPlain(o.option_text);
          return item.question_type === 'benar_salah' ? optPlain : `${o.label}. ${optPlain}`;
        })
        .join(', ') || '-'
    );
  }

  if (item.question_type === 'pilihan_ganda_kompleks') {
    const correct = item.options.filter((o) => o.is_correct);
    return (
      correct.map((o) => `${o.label}. ${stripRichTextToPlain(o.option_text)}`).join('; ') || '-'
    );
  }

  if (item.question_type === 'menjodohkan') {
    return (
      item.options
        .map(
          (o) =>
            `${stripRichTextToPlain(o.option_text)} → ${stripRichTextToPlain(o.match_target || '-')}`,
        )
        .join(' | ') || '-'
    );
  }

  if (typeof item.correct_answer === 'string' && item.correct_answer.trim() !== '') {
    return item.correct_answer.split('|').join(' / ');
  }

  return item.question_type === 'uraian' ? 'Penilaian rubrik / guru' : '-';
}

/**
 * Enforces exam schedule visibility settings on participant review payloads.
 */
export function sanitizeReviewForParticipant(review: SessionReviewData): SessionReviewData {
  if (!review.schedule.show_results) {
    throw new Error('Rekap hasil dan analisis tidak ditampilkan sesuai pengaturan ujian.');
  }
  const canShowExplanation = Boolean(review.schedule.show_explanation);
  return {
    ...review,
    can_show_explanation: canShowExplanation,
    items: review.items.map((item) => ({
      ...item,
      correct_answer: canShowExplanation ? item.correct_answer : undefined,
      explanation: canShowExplanation ? item.explanation : undefined,
      options: item.options.map((opt) => ({
        id: opt.id,
        label: opt.label,
        option_text: opt.option_text,
        ...(canShowExplanation
          ? { match_target: opt.match_target, is_correct: opt.is_correct }
          : {}),
      })),
    })),
  };
}

export function getDifficultyBadgeLabel(correctRate: number): {
  label: string;
  tone: 'emerald' | 'amber' | 'red';
} {
  if (correctRate >= 70) return { label: 'Mudah', tone: 'emerald' };
  if (correctRate >= 40) return { label: 'Sedang', tone: 'amber' };
  return { label: 'Sukar', tone: 'red' };
}

export function sortItemAnalysisByNumber(
  items: ScheduleQuestionAnalysis[],
): ScheduleQuestionAnalysis[] {
  return [...items].sort((a, b) => a.number - b.number);
}

/**
 * Formats a compact answer badge string for a cell in the Schedule Recap Matrix.
 */
export function formatCompactRecapAnswer(
  question: Question,
  entry: Pick<ScheduleRecapAnswerEntry, 'answer_value'> | undefined,
): string {
  const val = entry?.answer_value;
  if (!isAnswerProvided(val)) return '-';

  if (question.question_type === 'pilihan_ganda' || question.question_type === 'benar_salah') {
    const opt = question.options.find((o) => o.id === val || o.label === val);
    if (!opt) return String(val);
    return question.question_type === 'benar_salah'
      ? stripRichTextToPlain(opt.option_text)
      : opt.label;
  }

  if (question.question_type === 'pilihan_ganda_kompleks') {
    const ids = Array.isArray(val) ? val : [];
    const labels = question.options
      .filter((o) => ids.includes(o.id))
      .map((o) => o.label);
    return labels.length > 0 ? labels.join(',') : '-';
  }

  if (question.question_type === 'menjodohkan') {
    const pairs =
      val && typeof val === 'object' && !Array.isArray(val)
        ? (val as Record<string, string>)
        : {};
    const expected = question.options.filter((o) => Boolean(o.match_target?.trim()));
    const matched = expected.filter(
      (o) => String(pairs[o.id] ?? '').trim() === String(o.match_target ?? '').trim(),
    ).length;
    return `${matched}/${expected.length}`;
  }

  const plain = stripRichTextToPlain(typeof val === 'string' ? val : String(val ?? ''));
  return plain.length > 22 ? `${plain.slice(0, 22)}...` : plain || '-';
}

/**
 * Computes per-option selection distribution (analisis pengecoh) across a schedule's participants.
 */
export function computeScheduleOptionDistributions(
  questions: Question[],
  participants: ScheduleRecapParticipantRow[],
): ScheduleOptionDistribution[] {
  const totalAttempts = participants.length;
  return questions.map((q, idx) => {
    const counts = new Map<string, number>();
    let blankCount = 0;

    for (const row of participants) {
      const entry = row.answers.find((a) => a.question_id === q.id);
      const val = entry?.answer_value;
      if (!isAnswerProvided(val)) {
        blankCount++;
        continue;
      }
      if (q.question_type === 'pilihan_ganda' || q.question_type === 'benar_salah') {
        if (typeof val === 'string') {
          counts.set(val, (counts.get(val) || 0) + 1);
        }
      } else if (q.question_type === 'pilihan_ganda_kompleks' && Array.isArray(val)) {
        for (const id of new Set(val)) {
          counts.set(id, (counts.get(id) || 0) + 1);
        }
      }
    }

    const entries =
      q.question_type === 'pilihan_ganda' ||
      q.question_type === 'pilihan_ganda_kompleks' ||
      q.question_type === 'benar_salah'
        ? q.options.map((opt) => {
            const c = counts.get(opt.id) || 0;
            return {
              option_id: opt.id,
              label: opt.label,
              option_text: opt.option_text,
              is_correct: Boolean(opt.is_correct),
              count: c,
              percentage: totalAttempts > 0 ? Number(((c / totalAttempts) * 100).toFixed(1)) : 0,
            };
          })
        : [];

    return {
      question_id: q.id,
      number: idx + 1,
      question_type: q.question_type,
      total_attempts: totalAttempts,
      blank_count: blankCount,
      entries,
    };
  });
}

/**
 * Reconstructs a full SessionReviewData object from a ScheduleAnswerRecapData row
 * so admins can open the detail review modal or export batch answer sheets directly.
 */
export function buildSessionReviewFromScheduleRecap(
  recap: Pick<ScheduleAnswerRecapData, 'schedule' | 'bank' | 'questions'>,
  row: ScheduleRecapParticipantRow,
): SessionReviewData {
  const answerMap = new Map(row.answers.map((a) => [a.question_id, a]));
  const items: SessionReviewItem[] = recap.questions.map((q, idx) => {
    const ans = answerMap.get(q.id);
    return {
      question_id: q.id,
      number: idx + 1,
      question_type: q.question_type,
      prompt: q.prompt,
      media_url: q.media_url,
      weight: q.weight,
      options: q.options.map((o) => ({
        id: o.id,
        label: o.label,
        option_text: o.option_text,
        match_target: o.match_target,
        is_correct: o.is_correct,
      })),
      answer_value: ans ? ans.answer_value : null,
      is_flagged: ans ? ans.is_flagged : false,
      is_correct: ans
        ? ans.is_correct
        : q.question_type === 'uraian'
          ? null
          : false,
      points_earned: ans ? Number(ans.points_earned || 0) : 0,
      correct_answer: q.correct_answer,
      explanation: q.explanation,
    };
  });

  return {
    session: row.session,
    result: row.result,
    participant: row.participant,
    schedule: recap.schedule,
    bank: recap.bank,
    can_show_explanation: true,
    items,
  };
}

