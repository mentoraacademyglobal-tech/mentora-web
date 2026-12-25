"use client";
import { useEffect, useState } from "react";
import { GRACE_MS } from "../join-window";
import { joinSession } from "../actions";
import SubmitButton from "@/components/ui/SubmitButton";
import { primaryButton } from "@/components/ui/styles";

export default function JoinButton({
  endsAt,
  sessionId,
  classId,
  returnTo,
}: {
  endsAt: string;
  sessionId: string;
  classId: string;
  returnTo?: string;
}) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const end = Date.parse(endsAt) + GRACE_MS;
    const check = () => setExpired(Date.now() > end);
    const timer = window.setTimeout(check, Math.max(0, end - Date.now() + 1));
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [endsAt]);
  if (expired) return null;
  return (
    <form action={joinSession}>
      <input type="hidden" name="session_id" value={sessionId} />
      <input type="hidden" name="class_id" value={classId} />
      <input type="hidden" name="return_to" value={returnTo ?? `/classes/${classId}`} />
      <SubmitButton className={`${primaryButton} w-full sm:w-auto`} pendingText="Opening class">
        Join class
      </SubmitButton>
    </form>
  );
}
