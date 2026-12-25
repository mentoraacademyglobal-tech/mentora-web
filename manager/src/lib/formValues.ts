import type { Field } from "./modules";
export function editValue(field: Field, value: unknown): unknown {
  if (value == null) return "";
  if (field.type === "datetime-local") {
    return datetimeValue(value);
  }
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return value;
}
export function datetimeValue(value: unknown) {
  const date = new Date(String(value));
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local
    .toISOString()
    .slice(0, 23)
    .replace(/:00[.]000$/, "")
    .replace(/[.]000$/, "");
}
export function uploadCategory(slug: string): string | null {
  const categories: Record<string, string> = {
    resources: "resource",
    gallery: "gallery",
    products: "product",
    tutes: "tute",
    courses: "course",
    testimonials: "testimonial",
  };
  return categories[slug] ?? null;
}

export function localToUtc(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) throw new Error("Invalid local date and time");
  return date.toISOString();
}

export function validPage(page: number, count: number, limit: number) {
  return Math.max(1, Math.min(page, Math.ceil(count / limit)));
}
