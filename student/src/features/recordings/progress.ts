import { formatTimestamp } from "./recordings";

export type Progress = {
  last_position_seconds: number;
  completed: boolean;
  updated_at: string;
};

export function progressLabel(row?: Progress) {
  if (row?.completed) return "Completed";
  return row?.last_position_seconds ? `Resume at ${formatTimestamp(row.last_position_seconds)}` : "Ready to watch";
}

export function summarizeProgress<T extends { id: string }>(lessons: T[], progress: Map<string, Progress>) {
  let completed = 0, started = 0;
  let resume: T | undefined;
  let latest = -Infinity;
  for (const lesson of lessons) {
    const row = progress.get(lesson.id);
    if (row?.completed) completed++;
    else if (row && row.last_position_seconds > 0) {
      started++;
      const updated = Date.parse(row.updated_at);
      if (updated > latest) {
        latest = updated;
        resume = lesson;
      }
    }
  }
  return { completed, started, resume };
}

// Duration is supplied by the player. Teacher-entered durations are estimates.
export function resumePosition(position: number, duration: number) {
  return Number.isInteger(position) && position > 0 && position <= 86400 &&
    !(duration > 0 && position >= Math.floor(duration)) ? position : 0;
}
