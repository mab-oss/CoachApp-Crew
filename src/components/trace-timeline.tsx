import {
  Apple,
  ChartLine,
  ChefHat,
  ClipboardList,
  GitMerge,
  ShieldCheck,
  UserRound,
  Wallet,
} from "lucide-react";
import type { AgentName, TraceEvent } from "@/lib/types";

const AGENT_STYLE: Record<AgentName, { icon: typeof ChefHat; classes: string }> = {
  Profile: { icon: UserRound, classes: "border-sky-400/30 bg-sky-400/10 text-sky-200" },
  Chef: { icon: ChefHat, classes: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" },
  Nutrition: { icon: Apple, classes: "border-amber-400/30 bg-amber-400/10 text-amber-200" },
  Safety: { icon: ShieldCheck, classes: "border-rose-400/30 bg-rose-400/10 text-rose-200" },
  Budget: { icon: Wallet, classes: "border-violet-400/30 bg-violet-400/10 text-violet-200" },
  Orchestrator: { icon: GitMerge, classes: "border-slate-300/25 bg-slate-300/10 text-slate-200" },
  Analyst: { icon: ChartLine, classes: "border-sky-400/30 bg-sky-400/10 text-sky-200" },
  Planner: { icon: ClipboardList, classes: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200" },
};

export function TraceTimeline({ events, compact = false }: { events: TraceEvent[]; compact?: boolean }) {
  if (!events.length) {
    return <p className="text-sm text-slate-500">No agent handoffs recorded yet.</p>;
  }
  const rounds = [...new Set(events.map((event) => event.round))].sort((a, b) => a - b);
  return (
    <div className="space-y-5">
      {rounds.map((round) => (
        <div key={round}>
          <div className="mb-2 flex items-center gap-2">
            <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 ring-1 ring-inset ring-white/10">
              Round {round}
            </span>
            <div className="h-px flex-1 bg-white/10" />
          </div>
          <ol className="space-y-1.5">
            {events
              .filter((event) => event.round === round)
              .map((event, index) => {
                const style = AGENT_STYLE[event.agent];
                const Icon = style.icon;
                const isStop = event.type === "stop";
                const isError = event.type === "error";
                return (
                  <li
                    key={`${round}-${index}-${event.at}`}
                    className={`flex gap-2.5 rounded-xl border px-3 py-2 ${
                      isStop
                        ? "border-emerald-400/25 bg-emerald-400/[0.06]"
                        : isError
                          ? "border-rose-400/25 bg-rose-400/[0.06]"
                          : "border-white/[0.06] bg-white/[0.02]"
                    }`}
                  >
                    <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg border ${style.classes}`}>
                      <Icon className="size-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        {event.agent}
                        {event.type !== "handoff" && event.type !== "critique" ? ` · ${event.type}` : ""}
                      </p>
                      <p className={`mt-0.5 leading-relaxed ${compact ? "text-xs" : "text-sm"} text-slate-300`}>
                        {event.message}
                      </p>
                    </div>
                  </li>
                );
              })}
          </ol>
        </div>
      ))}
    </div>
  );
}
