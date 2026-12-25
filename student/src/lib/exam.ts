import { z } from "zod";

// Only these public fields can leave the begin endpoint or enter a draft.
export const sessionSchema = z.object({
  attempt_id: z.string(),
  exam_name: z.string(),
  duration_minutes: z.number().nonnegative().nullable(),
  started_at: z.string().refine((value) => Number.isFinite(Date.parse(value))),
  questions: z.array(
    z.object({
      id: z.string(),
      prompt: z.string(),
      type: z.string().optional(),
      options: z.array(z.string()),
      marks: z.number(),
    }),
  ),
});
export type Session = z.infer<typeof sessionSchema>;
export type Answers = Record<string, string>;
export type Attempt = Pick<Session, "attempt_id" | "started_at" | "duration_minutes">;

export function remaining(attempt: Attempt, now = Date.now()) {
  if (attempt.duration_minutes === null) return null;
  const end = Date.parse(attempt.started_at) + attempt.duration_minutes * 60000;
  return Math.max(0, Math.ceil((end - now) / 1000));
}

export function draftKey(student: string, exam: string, attempt: string) {
  return `mentora:exam:${student}:${exam}:${attempt}`;
}

export function readDraft(key: string, attempt: Attempt) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null");
    const saved = sessionSchema.parse(raw.session);
    if (saved.attempt_id !== attempt.attempt_id) return null;
    const answers: Answers = {};
    for (const q of saved.questions) {
      if (q.options.includes(raw.answers[q.id])) answers[q.id] = raw.answers[q.id];
    }
    return { session: { ...saved, ...attempt }, answers };
  } catch {
    return null;
  }
}

export function saveDraft(key: string, session: Session, answers: Answers) {
  try {
    localStorage.setItem(key, JSON.stringify({ session, answers }));
    return true;
  } catch {
    return false;
  }
}

export function submissionGate() {
  let busy = false,
    automatic = false,
    done = false;
  return {
    start(auto: boolean) {
      if (done || busy || (auto && automatic)) return false;
      busy = true;
      automatic ||= auto;
      return true;
    },
    finish(success: boolean) {
      busy = false;
      done = success;
    },
  };
}
