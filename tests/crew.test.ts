import { describe, expect, it } from "vitest";
import { FOODS } from "@/lib/data/foods";
import { TEMPLATES } from "@/lib/data/templates";
import type { Constraints, DraftPlan, TrainingProposal } from "@/lib/types";
import { buildDraft } from "@/lib/agents/offline-chef";
import { runMealCrew } from "@/lib/agents/meal-crew";
import { reviseProposals, runTrainingCrew, safetyReview } from "@/lib/agents/training-crew";

const base: Constraints = {
  calorieTarget: 2000,
  proteinTarget: 120,
  weeklyBudgetUsd: 60,
  allergies: [],
  diet: "omnivore",
  dislikes: [],
};

function planWithAllergen(): DraftPlan {
  const plan = buildDraft(base, FOODS, TEMPLATES, 7);
  plan.days[1].meals[2] = {
    slot: "dinner",
    name: "Peanut butter noodles",
    ingredients: [
      { foodId: "noodles_wheat", foodName: "Wheat noodles", grams: 100 },
      { foodId: "peanut_butter", foodName: "Peanut butter", grams: 40 },
    ],
  };
  return plan;
}

describe("meal crew", () => {
  it("converges and records a pass with all three critics", async () => {
    const result = await runMealCrew({ constraints: base, foods: FOODS, templates: TEMPLATES, seed: 3 });
    expect(result.status).not.toBe("withheld");
    expect(result.plan).not.toBeNull();
    expect(result.reports).toHaveLength(3);
    expect(result.trace.some((event) => event.agent === "Chef" && event.type === "handoff")).toBe(true);
    expect(result.trace.some((event) => event.agent === "Safety" && event.type === "critique")).toBe(true);
  });

  it("removes a seeded peanut allergen and shows at least two rounds", async () => {
    const constraints = { ...base, allergies: ["peanuts" as const] };
    const result = await runMealCrew({
      constraints,
      foods: FOODS,
      templates: TEMPLATES,
      seed: 4,
      initialDraft: planWithAllergen(),
    });
    expect(result.plan).not.toBeNull();
    const shown = JSON.stringify(result.plan);
    expect(shown).not.toContain("peanut_butter");
    expect(result.rounds).toBeGreaterThanOrEqual(2);
    const safety = result.reports.find((report) => report.critic === "safety");
    expect(safety?.pass).toBe(true);
  });

  it("revises a non-vegetarian draft", async () => {
    const constraints = { ...base, diet: "vegetarian" as const };
    const draft = buildDraft(constraints, FOODS, TEMPLATES, 9);
    draft.days[2].meals[1] = {
      slot: "lunch",
      name: "Chicken bowl",
      ingredients: [
        { foodId: "chicken_breast", foodName: "Chicken breast", grams: 150 },
        { foodId: "rice_white", foodName: "White rice", grams: 80 },
      ],
    };
    const result = await runMealCrew({
      constraints,
      foods: FOODS,
      templates: TEMPLATES,
      seed: 9,
      initialDraft: draft,
    });
    expect(result.plan).not.toBeNull();
    expect(JSON.stringify(result.plan)).not.toContain("chicken_breast");
    const safety = result.reports.find((report) => report.critic === "safety");
    expect(safety?.pass).toBe(true);
  });

  it("withholds a plan that cannot satisfy safety", async () => {
    const constraints: Constraints = {
      ...base,
      diet: "vegan",
      allergies: ["peanuts", "tree_nuts", "dairy", "eggs", "gluten", "soy", "fish", "shellfish", "sesame"],
    };
    const result = await runMealCrew({ constraints, foods: FOODS, templates: TEMPLATES, seed: 5 });
    expect(result.status).toBe("withheld");
    expect(result.stopReason).toBe("safety_blocked");
    expect(result.plan).toBeNull();
    expect(result.rounds).toBe(3);
  });

  it("respects a tight budget or flags the result after round 3", async () => {
    const constraints = { ...base, weeklyBudgetUsd: 25 };
    const result = await runMealCrew({ constraints, foods: FOODS, templates: TEMPLATES, seed: 6 });
    expect(result.rounds).toBeLessThanOrEqual(3);
    if (result.plan && result.nutrition) {
      expect(result.nutrition.totalCostUsd).toBeLessThanOrEqual(constraints.weeklyBudgetUsd + 0.01);
    } else {
      expect(result.status).toBe("withheld");
    }
  });
});

describe("training crew safety", () => {
  const risky: TrainingProposal = {
    exercise: "Back squat",
    kind: "progress",
    currentTopSetKg: 100,
    suggestedKg: 115,
    changeKg: 15,
    rationale: "Add 15 kg",
    evidence: ["Last top set: 100 kg"],
  };

  it("rejects a +15 kg squat jump", () => {
    const review = safetyReview([risky], "");
    expect(review.pass).toBe(false);
    expect(review.issues.some((issue) => issue.code === "step_size")).toBe(true);
  });

  it("clamps the proposal inside the step limit on revision", () => {
    const revised = reviseProposals([risky], "");
    expect(revised[0].changeKg).toBeLessThanOrEqual(5);
    expect(safetyReview(revised, "").pass).toBe(true);
  });

  it("requires a lighter week when pain is reported", () => {
    const datePlus = (days: number) => {
      const date = new Date(Date.UTC(2026, 1, 2));
      date.setUTCDate(date.getUTCDate() + days);
      return date.toISOString().slice(0, 10);
    };
    const result = runTrainingCrew({
      workouts: Array.from({ length: 6 }).map((_, week) => ({
        performedOn: datePlus(week * 7),
        exercise: "Back squat",
        weightKg: 80 + week * 2.5,
        reps: 5,
        sets: 3,
        notes: week === 5 ? "Knee pain after the last set" : null,
      })),
      notes: "Knee pain this week",
    });
    expect(result.safety.pass).toBe(true);
    expect(result.proposals[0].kind).toBe("lighter_week");
    expect(result.proposals[0].rationale.toLowerCase()).toContain("professional");
  });
});
