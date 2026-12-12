import { describe, expect, it } from "vitest";
import { FOODS } from "@/lib/data/foods";
import { TEMPLATES } from "@/lib/data/templates";
import { buildDraft } from "@/lib/agents/offline-chef";
import { constraintsSchema, editablePlanSchema } from "@/lib/validation";
import type { Constraints } from "@/lib/types";

const base: Constraints = {
  calorieTarget: 2000,
  proteinTarget: 120,
  weeklyBudgetUsd: 60,
  allergies: [],
  diet: "omnivore",
  dislikes: [],
};

describe("validation", () => {
  it("accepts the client edit payload shape", () => {
    const plan = buildDraft(base, FOODS, TEMPLATES, 2);
    const parsed = editablePlanSchema.safeParse(plan);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.days).toHaveLength(7);
      expect(parsed.data.days[0].meals).toHaveLength(4);
    }
  });

  it("rejects an edit with the wrong number of days", () => {
    const plan = buildDraft(base, FOODS, TEMPLATES, 2);
    const parsed = editablePlanSchema.safeParse({ days: [plan.days[0]] });
    expect(parsed.success).toBe(false);
  });

  it("coerces numeric form strings and splits dislikes", () => {
    const parsed = constraintsSchema.safeParse({
      calorieTarget: "2200",
      proteinTarget: "150",
      weeklyBudgetUsd: "55",
      diet: "vegetarian",
      allergies: ["peanuts"],
      dislikes: "mushrooms, tofu",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.calorieTarget).toBe(2200);
      expect(parsed.data.dislikes).toEqual(["mushrooms", "tofu"]);
    }
  });
});
