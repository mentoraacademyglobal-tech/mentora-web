import { expect, it, vi } from "vitest";
import { POST } from "./route";

const db = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  auth: { getUser: async () => ({ data: { user: { id: "student" } } }) },
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => db, studentSession:async()=>({selected:{id:"school"}}) }));
const id = "11111111-1111-1111-1111-111111111111";
const send = (completed = true) =>
  POST(
    new Request("https://example.org", {
      method: "POST", headers:{"x-mentora-student-academy":"school"},
      body: JSON.stringify({ seconds: 93, completed }),
    }),
    { params: Promise.resolve({ id }) },
  );

it("delegates concurrent completions and subsequent playback to the RPC without touching audit rows", async () => {
  db.rpc.mockClear().mockResolvedValue({ error: null });
  expect((await Promise.all([send(), send()])).map(r => r.status)).toEqual([204, 204]);
  expect((await send(false)).status).toBe(204);
  expect(db.rpc.mock.calls.map(([, args]) => args.p_completed)).toEqual([true, true, false]);
  expect(db.from).not.toHaveBeenCalled();
});

it.each([["42501",403],["P0001",403],["23505",500],["XX000",500]] as const)(
  "reports RPC failure %s without exposing database messages", async (code, status) => {
    db.rpc.mockResolvedValueOnce({error:{code, message:"internal database detail"}});
    const response = await send();
    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain("internal database detail");
    expect(db.from).not.toHaveBeenCalled();
  },
);

it("uses the granted three-argument overload even for incomplete playback", async () => {
  db.rpc.mockResolvedValue({data:null,error:null});
  expect((await send(false)).status).toBe(204);
  expect(db.rpc).toHaveBeenLastCalledWith("save_recording_progress", {
    p_recording:id, p_seconds:93, p_completed:false,
  });
});

it("rejects seconds outside the PostgreSQL integer range before saving", async () => {
  db.rpc.mockClear();
  const request = new Request("https://example.org", {
    method:"POST", body:JSON.stringify({seconds:2147483648}),
  });
  expect((await POST(request,{params:Promise.resolve({id})})).status).toBe(400);
  expect(db.rpc).not.toHaveBeenCalled();
});
