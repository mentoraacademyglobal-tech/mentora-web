import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, expect, it, vi } from "vitest";
import { getAdminClassDetail } from "./queries";

vi.mock("server-only", () => ({}));
afterEach(() => { vi.useRealTimers(); });

function rosterFixture(error: { message: string } | null = null) {
  const codes = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(),
    order: vi.fn().mockResolvedValue({data: error ? null : [{id: "code"}], error}),
  };
  const roster = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), data: [],
  };
  const from = vi.fn((name: string) => name === "invite_codes" ? codes : roster);
  return { db: {from} as unknown as SupabaseClient, codes };
}

it("reads usable class codes from the invitation creation table, including codes with no expiry", async () => {
  const now = "2026-01-01T00:00:00.000Z";
  vi.useFakeTimers().setSystemTime(new Date(now));
  const { db, codes } = rosterFixture();
  const detail = await getAdminClassDetail(db, "class-one");
  expect(codes.eq).toHaveBeenCalledWith("class_id", "class-one");
  expect(codes.gt).toHaveBeenCalledWith("uses_left", 0);
  expect(codes.or).toHaveBeenCalledWith(`expires_at.is.null,expires_at.gt.${now}`);
  expect(codes.order).toHaveBeenCalledWith("created_at", { ascending: false });
  expect(detail.invites).toEqual([{id: "code"}]);
});

it("distinguishes a failed invitation lookup from an empty roster without exposing database errors", async () => {
  const { db } = rosterFixture({message: "internal database detail"});
  await expect(getAdminClassDetail(db, "class-one")).rejects.toThrow(/^Unable to load class invitations\.$/);
});
