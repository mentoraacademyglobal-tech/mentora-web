import { expect, it } from "vitest";
import { datetimeValue, localToUtc, validPage } from "./formValues";
import { moduleBySlug } from "./modules";
import { parseFields, parseAnswer } from "./requestValidation";

it("round trips 9 AM in the process timezone", () => {
  const local = "2026-06-15T09:00";
  const utc = localToUtc(local);
  expect(datetimeValue(utc)).toBe(local);
  if (process.env.TZ === "Asia/Colombo") expect(utc).toBe("2026-06-15T03:30:00.000Z");
  if (process.env.TZ === "UTC") expect(utc).toBe("2026-06-15T09:00:00.000Z");
  expect(datetimeValue(localToUtc(local + ":15.123"))).toBe(local + ":15.123");
});
it.each(["lessons", "exams", "messages", "invites", "assessments"])(
  "requires absolute instants for %s",
  (slug) => {
    const mod = moduleBySlug[slug];
    const dates = mod.fields.filter((f) => f.type === "datetime-local");
    expect(dates.length).toBeGreaterThan(0);
    for (const { key } of dates) {
      expect(() => parseFields(mod, { [key]: "2026-06-15T09:00" })).toThrow();
      expect(parseFields(mod, { [key]: "2026-06-15T09:00:00+05:30" })[key]).toBe(
        "2026-06-15T03:30:00.000Z",
      );
    }
  },
);
it.each([
  "{",
  "null",
  "{}",
  ...[
    { options: ["A"], value: "A" },
    { options: ["A", 1], value: "A" },
    { options: ["A", "B"], value: "C" },
    { options: ["A", "x".repeat(301)], value: "A" },
  ].map((v) => JSON.stringify(v)),
])("rejects malformed answer %s", (raw) => {
  expect(() => parseFields(moduleBySlug["exam-questions"], { correct_answer: raw })).toThrow();
});
it("allows true/false and 300 character options", () => {
  for (const options of [
    ["true", "false"],
    ["a".repeat(300), "b"],
  ]) {
    expect(parseAnswer(JSON.stringify({ options, value: options[0] })).options).toEqual(options);
  }
});
it("clamps archived and empty pages while retaining valid pages", () => {
  expect(validPage(3, 20, 10)).toBe(2);
  expect(validPage(9, 0, 10)).toBe(1);
  expect(validPage(2, 50, 10)).toBe(2);
  expect(validPage(0, 50, 10)).toBe(1);
});
