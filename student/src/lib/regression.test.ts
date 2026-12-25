import { afterEach, expect, it, vi } from "vitest";
import { allRows } from "@/lib/allRows";
import { draftKey, readDraft, remaining, saveDraft, sessionSchema, submissionGate } from "./exam";

afterEach(() => vi.unstubAllGlobals());
const session = {
  attempt_id: "id",
  exam_name: "Paper",
  started_at: "2026-01-01T00:00:00Z",
  duration_minutes: 1,
  questions: [{ id: "q", prompt: "Choose", options: ["A", "B"], marks: 1 }],
};
it("uses the original deadline even after sleep", () => {
  const end = Date.parse(session.started_at) + 60000;
  expect(remaining(session, end - 1)).toBe(1);
  expect(remaining(session, end)).toBe(0);
  expect(remaining(session, end + 60000)).toBe(0);
  expect(remaining({ ...session, duration_minutes: null }, end)).toBeNull();
});
it("allows manual retry after a failed automatic submission only", () => {
  const gate = submissionGate();
  expect(gate.start(true)).toBe(true);
  expect(gate.start(false)).toBe(false);
  gate.finish(false);
  expect(gate.start(true)).toBe(false);
  expect(gate.start(false)).toBe(true);
  gate.finish(true);
  expect(gate.start(false)).toBe(false);
});
it("restores only the matching student and attempt with server timing", () => {
  const map = new Map();
  vi.stubGlobal("localStorage", { setItem: map.set.bind(map), getItem: map.get.bind(map) });
  const key = draftKey("s", "e", "id");
  expect(saveDraft(key, session, { q: "A" })).toBe(true);
  const active = { attempt_id: "id", started_at: session.started_at, duration_minutes: 2 };
  expect(readDraft(key, active)).toEqual({
    session: { ...session, duration_minutes: 2 },
    answers: { q: "A" },
  });
  expect(readDraft(draftKey("other", "e", "id"), active)).toBeNull();
  expect(readDraft(key, { ...active, attempt_id: "other" })).toBeNull();
});
it("handles unavailable storage", () => {
  vi.stubGlobal("localStorage", null);
  expect(saveDraft("k", session, {})).toBe(false);
  expect(readDraft("k", session)).toBeNull();
});
it("strips private question fields", () => {
  expect(
    sessionSchema.parse({ ...session, questions: [{ ...session.questions[0], correct_answer: "A" }] }),
  ).toEqual(session);
});
it("continues through server response caps", async () => {
  const rows = Array.from({ length: 1205 }, (_, id) => ({ id: String(id) }));
  const result = await allRows(async (from) => ({
    data: rows.slice(from, from + 73),
    count: rows.length,
    error: null,
  }));
  expect(result.data).toEqual(rows);
});
it("discards incomplete totals on a later query error", async () => {
  expect(
    await allRows(async (from) => ({ count: 2, error: from ? "failed" : null, data: [{ id: "a" }] })),
  ).toEqual({ data: [], error: true });
});
it("distinguishes empty results", async () => {
  expect(await allRows(async () => ({ count: 0, error: null, data: [] }))).toEqual({
    data: [],
    error: false,
  });
});
