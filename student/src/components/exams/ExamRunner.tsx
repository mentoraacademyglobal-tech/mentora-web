"use client";
import {studentFetch} from '@/lib/studentFetch';
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  draftKey,
  readDraft,
  remaining,
  saveDraft,
  submissionGate,
  type Answers,
  type Attempt,
  type Session,
} from "@/lib/exam";

type Result = { score: number; total: number; submitted: boolean };
export default function ExamRunner({
  examId,
  studentId,
  active,
}: {
  examId: string;
  studentId: string;
  active: Attempt | null;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(!!active);
  const [unsaved, setUnsaved] = useState(false);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState<number | null>(null);
  const gate = useRef(submissionGate());
  const opening = useRef(false);
  const keyFor = useCallback((id: string) => draftKey(studentId, examId, id), [studentId, examId]);

  useEffect(() => {
    if (!active) return;
    const task = window.setTimeout(() => {
      const saved = readDraft(keyFor(active.attempt_id), active);
      if (saved) {
        setAnswers(saved.answers);
        setSeconds(remaining(active));
        setSession(saved.session);
      }
      setChecking(false);
    }, 0);
    return () => window.clearTimeout(task);
  }, [active, keyFor]);

  async function begin() {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await studentFetch(`/api/student/exams/${examId}/begin`, {
        method: "POST",
        cache: "no-store",
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Cannot open exam");
      const key = keyFor(body.attempt_id);
      const restored = readDraft(key, body)?.answers ?? {};
      setUnsaved(!saveDraft(key, body, restored));
      setAnswers(restored);
      setSeconds(remaining(body));
      setSession(body);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Cannot open exam");
    } finally {
      opening.current = false;
      setBusy(false);
    }
  }

  const submit = useCallback(
    async (auto = false) => {
      if (!session || !gate.current.start(auto)) return;
      setBusy(true);
      setError("");
      try {
        const response = await studentFetch("/api/student/exams/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ attempt_id: session.attempt_id, answers }),
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Submission failed");
        gate.current.finish(true);
        try {
          localStorage.removeItem(keyFor(session.attempt_id));
        } catch {
          /* Storage unavailable. */
        }
        setResult(body);
      } catch (e) {
        gate.current.finish(false);
        setError(e instanceof Error ? e.message : "Submission failed");
      } finally {
        setBusy(false);
      }
    },
    [session, answers, keyFor],
  );

  useEffect(() => {
    if (!session || result || session.duration_minutes === null) return;
    let timer: number;
    const tick = () => {
      window.clearTimeout(timer);
      const left = remaining(session);
      setSeconds(left);
      if (left === 0) {
        void submit(true);
        return;
      }
      const end = Date.parse(session.started_at) + session.duration_minutes! * 60000;
      timer = window.setTimeout(tick, Math.max(1, Math.min(1000, end - Date.now())));
    };
    tick();

    document.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", tick);
    window.addEventListener("focus", tick);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", tick);
      window.removeEventListener("focus", tick);
    };
  }, [session, result, submit]);

  function choose(id: string, choice: string) {
    if (!session || busy || seconds === 0 || remaining(session) === 0) return;
    const next = { ...answers, [id]: choice };
    setAnswers(next);
    setUnsaved(!saveDraft(keyFor(session.attempt_id), session, next));
  }
  if (checking) return <p role="status">Checking your attempt…</p>;
  if (result)
    return (
      <section className="student-card p-6">
        <h2 className="text-xl font-bold">Exam submitted</h2>
        <p className="mt-3">
          Your score:{" "}
          <strong>
            {result.score} / {result.total}
          </strong>
        </p>
        <Link href="/assessments" className="student-action student-action-primary mt-4 inline-flex">
          Back to assessments
        </Link>
      </section>
    );
  if (!session)
    return (
      <section className="student-card p-6">
        <h2 className="text-xl font-bold">Ready to take this exam?</h2>
        <p className="my-3 text-sm text-slate-text">
          Starting may use one attempt. The timer begins when the exam opens.
        </p>
        <button
          className="student-action student-action-primary"
          onClick={() => void begin()}
          disabled={busy}
        >
          {busy ? "Opening…" : active ? "Resume exam" : "Start exam"}
        </button>
        {error && (
          <p role="alert" className="mt-3 text-red-600">
            {error}
          </p>
        )}
      </section>
    );
  return (
    <section className="student-card p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between">
        <h2 className="text-xl font-bold">{session.exam_name}</h2>
        {seconds !== null && (
          <strong role="timer">
            Time remaining: {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </strong>
        )}
      </div>
      {unsaved && (
        <p role="alert">Draft storage is unavailable. Keep this page open until you submit.</p>
      )}
      {session.questions.length === 0 && (
        <p role="status">This exam has no questions yet. Contact your academy.</p>
      )}
      <div className="space-y-5">
        {session.questions.map((q, index) => (
          <fieldset
            disabled={busy || seconds === 0}
            key={q.id}
            className="rounded-xl border border-line p-4"
          >
            <legend className="text-sm font-bold">
              {index + 1}. {q.prompt} ({q.marks} marks)
            </legend>
            <div className="mt-3 grid gap-2">
              {q.options.map((choice) => (
                <label
                  key={choice}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-3 text-sm"
                >
                  <input
                    type="radio"
                    name={q.id}
                    value={choice}
                    checked={answers[q.id] === choice}
                    onChange={() => choose(q.id, choice)}
                  />
                  {choice}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-red-600">
          {error}
        </p>
      )}
      <button
        className="student-action student-action-primary mt-6"
        onClick={() => {
          if (seconds === 0 || confirm("Submit your answers? You cannot edit them afterwards."))
            void submit();
        }}
        disabled={busy || session.questions.length === 0}
      >
        {busy ? "Submitting…" : error ? "Retry submission" : "Submit exam"}
      </button>
    </section>
  );
}
