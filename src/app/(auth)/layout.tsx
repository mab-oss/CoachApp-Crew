import { ChefHat, Dumbbell, ShieldCheck, Sparkles, Wallet } from "lucide-react";

const points = [
  { icon: Sparkles, title: "A crew, not one prompt", text: "A Chef drafts. Nutrition, Safety and Budget critics review. The Orchestrator runs the loop." },
  { icon: ShieldCheck, title: "Allergens checked by code", text: "Every ingredient is matched against your allergies and diet before you see a plan." },
  { icon: Wallet, title: "Budget-aware meals", text: "The grocery list is priced and compared with your weekly budget on every round." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-10 px-5 py-10 lg:grid lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-16 lg:py-16">
      <section className="order-2 lg:order-1">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20">
            <Dumbbell className="size-6" />
          </span>
          <div>
            <p className="text-xl font-bold tracking-tight text-white">CoachApp Crew</p>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-emerald-300/80">
              Training + meals, reviewed
            </p>
          </div>
        </div>
        <h1 className="mt-8 max-w-xl text-4xl font-bold leading-tight tracking-tight text-white sm:text-5xl">
          Your training and meal plans, <span className="text-emerald-300">critiqued before you commit.</span>
        </h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-400">
          Log workouts, get a Safety-Critic-approved training plan, and generate a 7-day meal plan that survives
          Nutrition, Safety and Budget review. Watch every round in the Crew Activity panel.
        </p>
        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          {points.map((point) => (
            <div key={point.title} className="card card-pad">
              <point.icon className="size-5 text-emerald-300" />
              <p className="mt-3 text-sm font-semibold text-white">{point.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{point.text}</p>
            </div>
          ))}
        </div>
        <div className="mt-8 flex items-center gap-3 text-xs text-slate-500">
          <ChefHat className="size-4 text-emerald-300/70" />
          Nutrition estimates are for education only — not medical advice.
        </div>
      </section>
      <section className="order-1 w-full lg:order-2">
        <div className="card card-pad mx-auto w-full max-w-md">{children}</div>
      </section>
    </div>
  );
}
