import { expect, it, vi } from "vitest";
import { POST } from "./route";

const db = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  auth: { getUser: async () => ({ data: { user: { id: "student" } } }) },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db }));
const id = "11111111-1111-1111-1111-111111111111";
const send = (completed = true) =>
  POST(
    new Request("https://example.org", {
      method: "POST",
      body: JSON.stringify({ seconds: 93, completed }),
    }),
    { params: Promise.resolve({ id }) },
  );

it("synchronizes replays and treats only the completion index conflict as success", async () => {
  let logged = false;
  const insert = vi.fn(async () => {
    if (logged)
      return { error: { code: "23505", message: "mm_student_activity_recording_completed_once" } };
    logged = true;
    return { error: null };
  });
  db.rpc.mockResolvedValue({ error: null });
  db.from.mockImplementation((table) => ({
    select() {
      return this;
    },
    eq() {
      return this;
    },
    limit() {
      return this;
    },
    maybeSingle: async () => ({
      data: table === "recordings" ? { organisation_id: "org" } : logged ? { id: "existing" } : null,
    }),
    insert,
  }));
  expect((await Promise.all([send(), send()])).map((r) => r.status)).toEqual([204, 204]);
  expect(insert).toHaveBeenCalledTimes(2);
  expect((await send(false)).status).toBe(204);
  expect((await send()).status).toBe(204);
  expect(insert).toHaveBeenCalledTimes(2);
  expect(db.rpc).toHaveBeenCalledTimes(4);
  expect(db.rpc).toHaveBeenLastCalledWith(
    "save_recording_progress",
    expect.objectContaining({ p_completed: true }),
  );
});

it("reports activity read failures without dropping progress", async () => {
  db.rpc.mockResolvedValue({ error: null });
  db.from.mockImplementation(() => ({
    select() {
      return this;
    },
    eq() {
      return this;
    },
    limit() {
      return this;
    },
    maybeSingle: async () => ({ data: null, error: { message: "unavailable" } }),
  }));
  expect((await send()).status).toBe(500);
  expect(db.rpc).toHaveBeenLastCalledWith(
    "save_recording_progress",
    expect.objectContaining({ p_seconds: 93 }),
  );
});
