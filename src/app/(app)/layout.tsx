import { requireUser } from "@/lib/auth/session";
import { getUsageToday } from "@/lib/limits";
import { AppNav } from "@/components/app-nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const usage = await getUsageToday(user.id);
  return (
    <div className="mx-auto grid min-h-screen w-full max-w-[1400px] grid-cols-1 lg:grid-cols-[250px_1fr]">
      <aside className="border-b border-white/10 bg-slate-950/40 px-4 py-4 lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r lg:px-5 lg:py-6">
        <AppNav email={user.email} name={user.name} usage={{ used: usage.used, limit: usage.limit }} />
      </aside>
      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-9">{children}</main>
    </div>
  );
}
