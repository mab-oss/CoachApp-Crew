"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Send } from "lucide-react";
import { askCoachAction, type CoachState } from "@/app/(app)/coach/actions";

export function CoachAsk({ remaining }: { remaining: number }) {
  const [state, formAction, pending] = useActionState<CoachState, FormData>(askCoachAction, {});
  const router = useRouter();

  useEffect(() => {
    if (state.runId) router.refresh();
  }, [state.runId, router]);

  return (
    <form action={formAction} className="space-y-3">
      <label className="label" htmlFor="question">
        Ask your coach
      </label>
      <textarea
        id="question"
        name="question"
        rows={3}
        className="input resize-none"
        defaultValue="How am I doing?"
        placeholder="How am I doing? My knee has been sore this week…"
      />
      {state.error ? (
        <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{state.error}</p>
      ) : null}
      <button type="submit" className="btn-primary w-full" disabled={pending || remaining <= 0}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        {remaining > 0 ? "Send to training crew" : "Daily limit reached"}
      </button>
      <p className="text-[11px] leading-relaxed text-slate-500">
        {remaining} agent run{remaining === 1 ? "" : "s"} left today. The Analyst computes facts, the Planner
        proposes, and the Safety Critic reviews before you can accept.
      </p>
    </form>
  );
}
