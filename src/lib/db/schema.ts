import { date, doublePrecision, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type {
  Allergen,
  Constraints,
  CriticIssue,
  CriticReport,
  DayNutrition,
  Diet,
  DraftPlan,
  GroceryItem,
  MealRunResult,
  MealSlot,
  NutritionSummary,
  PlanIngredient,
  TraceEvent,
  TrainingRunResult,
} from "@/lib/types";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name"),
    passwordHash: text("password_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const profiles = pgTable("profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  calorieTarget: integer("calorie_target").notNull().default(2000),
  proteinTarget: integer("protein_target").notNull().default(120),
  weeklyBudgetCents: integer("weekly_budget_cents").notNull().default(6000),
  allergies: jsonb("allergies").$type<Allergen[]>().notNull().default([]),
  diet: text("diet").$type<Diet>().notNull().default("omnivore"),
  dislikes: jsonb("dislikes").$type<string[]>().notNull().default([]),
  notes: text("notes"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const workouts = pgTable("workouts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  performedOn: date("performed_on").notNull(),
  exercise: text("exercise").notNull(),
  weightKg: doublePrecision("weight_kg").notNull(),
  reps: integer("reps").notNull(),
  sets: integer("sets").notNull().default(1),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const foods = pgTable("foods", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  kcal: doublePrecision("kcal").notNull(),
  protein: doublePrecision("protein").notNull(),
  carbs: doublePrecision("carbs").notNull(),
  fat: doublePrecision("fat").notNull(),
  pricePer100g: doublePrecision("price_per_100g").notNull(),
  allergens: jsonb("allergens").$type<Allergen[]>().notNull().default([]),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
});

export const mealTemplates = pgTable("meal_templates", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slot: text("slot").$type<MealSlot>().notNull(),
  ingredients: jsonb("ingredients").$type<PlanIngredient[]>().notNull(),
  baseKcal: doublePrecision("base_kcal").notNull(),
  baseProtein: doublePrecision("base_protein").notNull(),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
});

export const runs = pgTable("runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"meal" | "training">().notNull(),
  status: text("status").notNull().default("running"),
  provider: text("provider"),
  model: text("model"),
  rounds: integer("rounds").notNull().default(0),
  tokensIn: integer("tokens_in").notNull().default(0),
  tokensOut: integer("tokens_out").notNull().default(0),
  costUsd: doublePrecision("cost_usd").notNull().default(0),
  durationMs: integer("duration_ms").notNull().default(0),
  trace: jsonb("trace").$type<TraceEvent[]>().notNull().default([]),
  result: jsonb("result").$type<MealRunResult | TrainingRunResult | null>(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  runId: uuid("run_id").references(() => runs.id, { onDelete: "set null" }),
  status: text("status").$type<"draft" | "approved" | "rejected" | "withheld">().notNull().default("draft"),
  constraints: jsonb("constraints").$type<Constraints>().notNull(),
  days: jsonb("days").$type<DraftPlan>().notNull(),
  grocery: jsonb("grocery").$type<GroceryItem[]>().notNull().default([]),
  totals: jsonb("totals").$type<NutritionSummary>().notNull(),
  issues: jsonb("issues").$type<CriticIssue[]>().notNull().default([]),
  reports: jsonb("reports").$type<CriticReport[]>().notNull().default([]),
  nutrition: jsonb("nutrition").$type<DayNutrition[]>().notNull().default([]),
  provider: text("provider"),
  model: text("model"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
});

export const usageDaily = pgTable(
  "usage_daily",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    runs: integer("runs").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.userId, table.day] })],
);

export type UserRow = typeof users.$inferSelect;
export type PlanRow = typeof plans.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type ProfileRow = typeof profiles.$inferSelect;
