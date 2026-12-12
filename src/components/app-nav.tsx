"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, ChefHat, Dumbbell, LayoutDashboard, LogOut, MessagesSquare } from "lucide-react";
import { logoutAction } from "@/app/(auth)/actions";

const items = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/coach", label: "Coach", icon: MessagesSquare },
  { href: "/meals", label: "Meals", icon: ChefHat },
  { href: "/crew", label: "Crew activity", icon: Activity },
];

export function AppNav({
  email,
  name,
  usage,
}: {
  email: string;
  name: string | null;
  usage: { used: number; limit: number };
}) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col gap-6">
      <Link href="/dashboard" className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20">
          <Dumbbell className="size-5" />
        </span>
        <div>
          <p className="text-sm font-bold tracking-tight text-white">CoachApp Crew</p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-300/80">
            reviewed plans
          </p>
        </div>
      </Link>

      <nav className="flex flex-row gap-1 overflow-x-auto lg:flex-col">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-emerald-400/10 text-emerald-200 ring-1 ring-inset ring-emerald-400/25"
                  : "text-slate-400 hover:bg-white/5 hover:text-slate-100"
              }`}
            >
              <item.icon className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto hidden space-y-3 lg:block">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Today&apos;s agent runs</p>
          <p className="mt-1 text-sm font-semibold text-slate-200">
            {usage.used} / {usage.limit}
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-400"
              style={{ width: `${Math.min(100, (usage.used / Math.max(1, usage.limit)) * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] leading-snug text-slate-500">Limits protect API credit on the public app.</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <p className="truncate text-xs font-medium text-slate-300">{name || email}</p>
          <p className="truncate text-[11px] text-slate-500">{email}</p>
          <form action={logoutAction} className="mt-2">
            <button type="submit" className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-rose-300">
              <LogOut className="size-3.5" /> Sign out
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
