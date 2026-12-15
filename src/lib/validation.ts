import { z } from "zod";
import { ALLERGENS, DAYS, DIETS, MEAL_SLOTS } from "@/lib/types";

export const constraintsSchema = z.object({
  calorieTarget: z.coerce.number().int().min(1200).max(5000),
  proteinTarget: z.coerce.number().int().min(40).max(300),
  weeklyBudgetUsd: z.coerce.number().min(10).max(1000),
  allergies: z.array(z.enum(ALLERGENS)).default([]),
  diet: z.enum(DIETS).default("omnivore"),
  dislikes: z
    .union([z.string(), z.array(z.string())])
    .transform((value) =>
      (Array.isArray(value) ? value : value.split(","))
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 10),
    )
    .default([]),
  notes: z.string().max(500).optional(),
});

export type ConstraintsInput = z.input<typeof constraintsSchema>;

export const llmPlanSchema = z.object({
  days: z
    .array(
      z.object({
        day: z.enum(DAYS),
        meals: z
          .array(
            z.object({
              slot: z.enum(MEAL_SLOTS),
              name: z.string().min(1).max(120),
              ingredients: z
                .array(
                  z.object({
                    foodId: z.string().min(1),
                    grams: z.number().positive().max(2000),
                  }),
                )
                .min(1)
                .max(12),
            }),
          )
          .min(4)
          .max(4),
      }),
    )
    .min(7)
    .max(7),
});

export const llmCriticSchema = z.object({
  pass: z.boolean(),
  summary: z.string().min(1).max(600),
  issues: z
    .array(
      z.object({
        code: z.string().min(1).max(60),
        severity: z.enum(["fail", "warning"]),
        message: z.string().min(1).max(400),
        day: z.enum(DAYS).optional(),
        slot: z.enum(MEAL_SLOTS).optional(),
        foodId: z.string().max(80).optional(),
      }),
    )
    .max(30)
    .default([]),
});

export const editablePlanSchema = z.object({
  days: z
    .array(
      z.object({
        day: z.enum(DAYS),
        meals: z
          .array(
            z.object({
              slot: z.enum(MEAL_SLOTS),
              templateId: z.string().optional(),
              name: z.string().min(1).max(120),
              ingredients: z
                .array(
                  z.object({
                    foodId: z.string().min(1),
                    foodName: z.string().min(1),
                    grams: z.number().positive().max(2000),
                  }),
                )
                .min(1)
                .max(12),
            }),
          )
          .length(4),
      }),
    )
    .length(7),
});

export const workoutSchema = z.object({
  performedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  exercise: z.string().min(1).max(60),
  weightKg: z.coerce.number().min(0).max(500),
  reps: z.coerce.number().int().min(1).max(100),
  sets: z.coerce.number().int().min(1).max(20),
  notes: z.string().max(300).optional(),
});

export const credentialsSchema = z.object({
  email: z.string().email().max(200).transform((value) => value.trim().toLowerCase()),
  password: z.string().min(8).max(200),
});

export const loginSchema = credentialsSchema;

export const registerSchema = credentialsSchema.extend({
  name: z.string().trim().min(1).max(60).optional(),
});
