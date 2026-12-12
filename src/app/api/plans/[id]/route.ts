import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { plans } from "@/lib/db/schema";
import { getPantry } from "@/lib/db/reference";
import { checkAllergens } from "@/lib/tools/allergens";
import { nutritionCritic, nutritionSummary } from "@/lib/tools/nutrition";
import { budgetCritic } from "@/lib/tools/prices";
import { editablePlanSchema } from "@/lib/validation";
import type { PlanRow } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function serializePlan(row: PlanRow) {
  return {
    id: row.id,
    status: row.status,
    constraints: row.constraints,
    days: row.days,
    grocery: row.grocery,
    totals: row.totals,
    issues: row.issues,
    reports: row.reports,
    provider: row.provider,
    model: row.model,
    createdAt: row.createdAt,
    approvedAt: row.approvedAt,
  };
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as
    | { action?: string; days?: unknown }
    | null;
  if (!body?.action) return Response.json({ error: "Missing action" }, { status: 400 });

  const db = getDb();
  const rows = await db
    .select()
    .from(plans)
    .where(and(eq(plans.id, id), eq(plans.userId, user.id)))
    .limit(1);
  const existing = rows[0];
  if (!existing) return Response.json({ error: "Plan not found" }, { status: 404 });

  if (body.action === "reject") {
    const updated = await db
      .update(plans)
      .set({ status: "rejected" })
      .where(and(eq(plans.id, id), eq(plans.userId, user.id)))
      .returning();
    revalidatePath("/meals");
    return Response.json({ plan: updated[0] ? serializePlan(updated[0]) : null });
  }

  if (body.action === "approve") {
    if (existing.status === "withheld") {
      return Response.json({ error: "A withheld plan cannot be approved." }, { status: 400 });
    }
    const pantry = await getPantry();
    const safety = checkAllergens(existing.days, existing.constraints, pantry.foods);
    if (!safety.pass) {
      return Response.json({ error: "Safety check failed; the plan cannot be approved.", issues: safety.issues }, { status: 400 });
    }
    const updated = await db
      .update(plans)
      .set({ status: "approved", approvedAt: new Date() })
      .where(and(eq(plans.id, id), eq(plans.userId, user.id)))
      .returning();
    revalidatePath("/meals");
    revalidatePath("/crew");
    return Response.json({ plan: updated[0] ? serializePlan(updated[0]) : null });
  }

  if (body.action === "edit") {
    const parsed = editablePlanSchema.safeParse({ days: body.days });
    if (!parsed.success) {
      return Response.json({ error: "Invalid plan data.", issues: parsed.error.issues }, { status: 400 });
    }
    if (existing.status === "approved") {
      return Response.json({ error: "Approved plans cannot be edited. Reject it and generate a new one." }, { status: 400 });
    }
    const pantry = await getPantry();
    const editPlan = { days: parsed.data.days };
    const totals = nutritionSummary(editPlan, pantry.foods, existing.constraints);
    const reports = [
      nutritionCritic(editPlan, existing.constraints, pantry.foods),
      checkAllergens(editPlan, existing.constraints, pantry.foods),
      budgetCritic(editPlan, existing.constraints, pantry.foods),
    ];
    const safety = reports.find((report) => report.critic === "safety");
    const safe = Boolean(safety?.pass);
    const issues = reports.flatMap((report) => report.issues.filter((issue) => issue.severity === "fail"));
    const updated = await db
      .update(plans)
      .set({
        days: editPlan,
        grocery: totals.grocery,
        totals,
        reports,
        issues,
        nutrition: totals.days,
        status: safe ? "draft" : "withheld",
        approvedAt: null,
      })
      .where(and(eq(plans.id, id), eq(plans.userId, user.id)))
      .returning();
    revalidatePath("/meals");
    return Response.json({ plan: updated[0] ? serializePlan(updated[0]) : null, safe });
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
}
