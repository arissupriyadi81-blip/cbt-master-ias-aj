import test from 'node:test';
import assert from 'node:assert/strict';
import { createExamAnswerSaver, type ExamSaveStatus } from './examSaveQueue';

test('createExamAnswerSaver serializes rapid selections so latest answer always wins and flushes cleanly', async () => {
  const persisted: Array<{ questionId: string; answer_value: unknown; is_flagged: boolean }> = [];
  const statuses: ExamSaveStatus[] = [];

  let releaseFirst!: () => void;
  const firstPending = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  let callCount = 0;
  const saver = createExamAnswerSaver<string | null>({
    debounceMs: 30,
    onStatusChange: (s) => statuses.push(s),
    persist: async (payload) => {
      callCount++;
      if (callCount === 1) {
        await firstPending;
      }
      persisted.push(payload);
    },
  });

  // Immediate click 1 (starts in-flight) and quick follow-up click 2 & 3 on same question
  const p1 = saver.scheduleSave({ questionId: 'q1', answer_value: 'opt-A', is_flagged: false }, true);
  const p2 = saver.scheduleSave({ questionId: 'q1', answer_value: 'opt-B', is_flagged: false }, true);
  const p3 = saver.scheduleSave({ questionId: 'q1', answer_value: 'opt-C', is_flagged: true }, true);

  // While call 1 is still in-flight, no duplicate concurrent request should fire
  assert.equal(callCount, 1);

  releaseFirst();
  await Promise.all([p1, p2, p3]);

  // First call persisted opt-A, then coalesced follow-up immediately persisted the latest opt-C
  assert.equal(persisted.length, 2);
  assert.deepEqual(persisted[0], { questionId: 'q1', answer_value: 'opt-A', is_flagged: false });
  assert.deepEqual(persisted[1], { questionId: 'q1', answer_value: 'opt-C', is_flagged: true });
  assert.equal(statuses[statuses.length - 1], 'saved');
});

test('createExamAnswerSaver coalesces debounced rich-text edits and flushes before submit', async () => {
  const persisted: Array<{ questionId: string; answer_value: unknown }> = [];

  const saver = createExamAnswerSaver<string | null>({
    debounceMs: 200,
    persist: async (payload) => {
      persisted.push({ questionId: payload.questionId, answer_value: payload.answer_value });
    },
  });

  // Simulate rapid typing in uraian rich text editor
  void saver.scheduleSave({ questionId: 'q-essay', answer_value: '<p>D</p>', is_flagged: false }, false);
  void saver.scheduleSave({ questionId: 'q-essay', answer_value: '<p>Dinding</p>', is_flagged: false }, false);
  void saver.scheduleSave({ questionId: 'q-essay', answer_value: '<p>Dinding sel</p>', is_flagged: false }, false);

  // Immediately flush before debounce timer fires (simulating Submit Exam or Next button)
  await saver.flushAll();

  assert.equal(persisted.length, 1);
  assert.deepEqual(persisted[0], {
    questionId: 'q-essay',
    answer_value: '<p>Dinding sel</p>',
  });
});
