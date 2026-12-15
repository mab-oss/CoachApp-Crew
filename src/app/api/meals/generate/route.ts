import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { plans, profiles, runs } from "@/lib/db/schema";
import { getPantry } from "@/lib/db/reference";
import { runMealCrew } from "@/lib/agents/meal-crew";
import { createLiveChef } from "@/lib/llm/chef";
import { createLiveCritics } from "@/lib/llm/critic";
import { nutritionSummary } from "@/lib/tools/nutrition";
import { consumeRun, DailyLimitError } from "@/lib/limits";
import { constraintsSchema } from "@/lib/validation";
import type { TraceEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await request.json().catch(() => null);
  const parsed = constraintsSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid meal constraints.", issues: parsed.error.issues }, { status: 400 });
  }
  const constraints = parsed.data;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      try {
        const usage = await consumeRun(user.id);
        send({ type: "start", usage });
        await getDb()
          .insert(profiles)
          .values({
            userId: user.id,
            calorieTarget: constraints.calorieTarget,
            proteinTarget: constraints.proteinTarget,
            weeklyBudgetCents: Math.round(constraints.weeklyBudgetUsd * 100),
            allergies: constraints.allergies,
            diet: constraints.diet,
            dislikes: constraints.dislikes,
            notes: constraints.notes ?? null,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: profiles.userId,
            set: {
              calorieTarget: constraints.calorieTarget,
              proteinTarget: constraints.proteinTarget,
              weeklyBudgetCents: Math.round(constraints.weeklyBudgetUsd * 100),
              allergies: constraints.allergies,
              diet: constraints.diet,
              dislikes: constraints.dislikes,
              notes: constraints.notes ?? null,
              updatedAt: new Date(),
            },
          });
        const pantry = await getPantry();
        const chef = createLiveChef() ?? undefined;
        const critics = createLiveCritics() ?? undefined;
        const result = await runMealCrew({
          constraints,
          foods: pantry.foods,
          templates: pantry.templates,
          chef,
          critics,
          seed: Math.floor(Math.random() * 1_000_000),
          emit: (event: TraceEvent) => send({ type: "trace", event }),
        });

        const db = getDb();
        const runInsert = await db
          .insert(runs)
          .values({
            userId: user.id,
            kind: "meal",
            status: result.status,
            provider: result.provider,
            model: result.model,
            rounds: result.rounds,
            tokensIn: result.tokensIn,
            tokensOut: result.tokensOut,
            costUsd: result.costUsd,
            durationMs: result.durationMs,
            trace: result.trace,
            result,
          })
          .returning({ id: runs.id });
        const runId = runInsert[0]?.id ?? null;

        const totals = result.nutrition ?? nutritionSummary({ days: [] }, pantry.foods, constraints);
        const planInsert = await db
          .insert(plans)
          .values({
            userId: user.id,
            runId,
            status: result.status === "withheld" ? "withheld" : "draft",
            constraints,
            days: result.plan ?? { days: [] },
            grocery: totals.grocery,
            totals,
            issues: result.issues,
            reports: result.reports,
            nutrition: totals.days,
            provider: result.provider,
            model: result.model,
          })
          .returning({ id: plans.id });

        revalidatePath("/meals");
        revalidatePath("/crew");
        send({ type: "done", result, planId: planInsert[0]?.id ?? null, runId });
      } catch (error) {
        if (error instanceof DailyLimitError) {
          send({ type: "error", code: "limit", message: error.message });
        } else {
          send({
            type: "error",
            message: error instanceof Error ? error.message : "Meal generation failed.",
          });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
