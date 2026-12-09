export interface ExamSavePayload<TValue> {
  questionId: string;
  answer_value: TValue;
  is_flagged: boolean;
}

export type ExamSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface ExamAnswerSaverOptions<TValue> {
  debounceMs?: number;
  persist: (payload: ExamSavePayload<TValue>) => Promise<void>;
  onStatusChange?: (status: ExamSaveStatus) => void;
  onError?: (err: unknown, payload: ExamSavePayload<TValue>) => void;
}

/**
 * Serializes per-question exam answer saves so:
 * - Selecting/changing discrete choices saves immediately without racing older requests.
 * - Rapid typing in text/rich-text editors coalesces cleanly and flushes on demand.
 * - Submitting or leaving the exam can await `flushAll()` to guarantee zero lost answers.
 */
export function createExamAnswerSaver<TValue>({
  debounceMs = 350,
  persist,
  onStatusChange,
  onError,
}: ExamAnswerSaverOptions<TValue>) {
  const latestPayload = new Map<string, ExamSavePayload<TValue>>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const inFlight = new Map<string, Promise<void>>();
  const dirtyWhileSaving = new Set<string>();
  const waiters = new Map<string, Array<{ resolve: () => void; reject: (err: unknown) => void }>>();

  const updateStatus = () => {
    if (timers.size > 0 || inFlight.size > 0) {
      onStatusChange?.('saving');
    } else {
      onStatusChange?.('saved');
    }
  };

  const resolveWaiters = (questionId: string) => {
    const list = waiters.get(questionId);
    if (!list) return;
    waiters.delete(questionId);
    for (const w of list) w.resolve();
  };

  const rejectWaiters = (questionId: string, err: unknown) => {
    const list = waiters.get(questionId);
    if (!list) return;
    waiters.delete(questionId);
    for (const w of list) w.reject(err);
  };

  const runSave = (questionId: string): Promise<void> => {
    const existing = inFlight.get(questionId);
    if (existing) {
      dirtyWhileSaving.add(questionId);
      return new Promise<void>((resolve, reject) => {
        const list = waiters.get(questionId) || [];
        list.push({ resolve, reject });
        waiters.set(questionId, list);
      });
    }

    const payload = latestPayload.get(questionId);
    if (!payload) {
      resolveWaiters(questionId);
      return Promise.resolve();
    }

    onStatusChange?.('saving');

    const promise = (async () => {
      try {
        while (true) {
          dirtyWhileSaving.delete(questionId);
          const current = latestPayload.get(questionId);
          if (!current) break;
          await persist(current);
          if (!dirtyWhileSaving.has(questionId)) {
            break;
          }
        }
        inFlight.delete(questionId);
        updateStatus();
        resolveWaiters(questionId);
      } catch (err) {
        inFlight.delete(questionId);
        onStatusChange?.('error');
        onError?.(err, payload);
        rejectWaiters(questionId, err);
        throw err;
      }
    })();

    inFlight.set(questionId, promise);
    return promise;
  };

  const scheduleSave = (
    payload: ExamSavePayload<TValue>,
    immediate: boolean,
  ): Promise<void> => {
    latestPayload.set(payload.questionId, payload);

    const existingTimer = timers.get(payload.questionId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timers.delete(payload.questionId);
    }

    if (immediate) {
      return runSave(payload.questionId);
    }

    onStatusChange?.('saving');
    return new Promise<void>((resolve, reject) => {
      const list = waiters.get(payload.questionId) || [];
      list.push({ resolve, reject });
      waiters.set(payload.questionId, list);

      const timer = setTimeout(() => {
        timers.delete(payload.questionId);
        runSave(payload.questionId).catch(() => {
          // Waiters already rejected inside runSave
        });
      }, debounceMs);
      timers.set(payload.questionId, timer);
    });
  };

  const flushQuestion = async (questionId: string): Promise<void> => {
    const timer = timers.get(questionId);
    if (timer) {
      clearTimeout(timer);
      timers.delete(questionId);
      await runSave(questionId);
      return;
    }
    const pending = inFlight.get(questionId);
    if (pending) {
      await pending;
    }
  };

  const flushAll = async (): Promise<void> => {
    const queuedIds = new Set<string>([...timers.keys(), ...inFlight.keys()]);
    await Promise.all([...queuedIds].map((qid) => flushQuestion(qid)));
  };

  const dispose = () => {
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }
    timers.clear();
  };

  return {
    scheduleSave,
    flushQuestion,
    flushAll,
    dispose,
  };
}
