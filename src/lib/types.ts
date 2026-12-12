export const ALLERGENS = [
  "peanuts",
  "tree_nuts",
  "dairy",
  "eggs",
  "gluten",
  "soy",
  "fish",
  "shellfish",
  "sesame",
] as const;

export type Allergen = (typeof ALLERGENS)[number];

export const DIETS = [
  "omnivore",
  "vegetarian",
  "vegan",
  "pescatarian",
  "gluten_free",
  "dairy_free",
] as const;

export type Diet = (typeof DIETS)[number];

export const ALLERGEN_LABELS: Record<Allergen, string> = {
  peanuts: "Peanuts",
  tree_nuts: "Tree nuts",
  dairy: "Dairy",
  eggs: "Eggs",
  gluten: "Gluten",
  soy: "Soy",
  fish: "Fish",
  shellfish: "Shellfish",
  sesame: "Sesame",
};

export const DIET_LABELS: Record<Diet, string> = {
  omnivore: "Omnivore",
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  pescatarian: "Pescatarian",
  gluten_free: "Gluten-free",
  dairy_free: "Dairy-free",
};

export type Food = {
  id: string;
  name: string;
  category: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  pricePer100g: number;
  allergens: Allergen[];
  tags: string[];
};

export const MEAL_SLOTS = ["breakfast", "lunch", "dinner", "snack"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export type DayName = (typeof DAYS)[number];

export type PlanIngredient = {
  foodId: string;
  foodName: string;
  grams: number;
};

export type PlanMeal = {
  slot: MealSlot;
  templateId?: string;
  name: string;
  ingredients: PlanIngredient[];
};

export type PlanDay = {
  day: DayName;
  meals: PlanMeal[];
};

export type DraftPlan = {
  days: PlanDay[];
};

export type Constraints = {
  calorieTarget: number;
  proteinTarget: number;
  weeklyBudgetUsd: number;
  allergies: Allergen[];
  diet: Diet;
  dislikes: string[];
  notes?: string;
};

export type MealTemplate = {
  id: string;
  name: string;
  slot: MealSlot;
  ingredients: PlanIngredient[];
  baseKcal: number;
  baseProtein: number;
  tags: string[];
};

export type CriticIssue = {
  code: string;
  severity: "fail" | "warning";
  message: string;
  day?: DayName;
  slot?: MealSlot;
  foodId?: string;
};

export type CriticReport = {
  critic: "nutrition" | "safety" | "budget";
  pass: boolean;
  summary: string;
  issues: CriticIssue[];
};

export type DayNutrition = {
  day: DayName;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  costUsd: number;
  calorieGapPct: number;
  proteinGapPct: number;
};

export type GroceryItem = {
  foodId: string;
  foodName: string;
  grams: number;
  costUsd: number;
};

export type NutritionSummary = {
  days: DayNutrition[];
  avgKcal: number;
  avgProtein: number;
  avgCostPerDay: number;
  totalCostUsd: number;
  grocery: GroceryItem[];
};

export type AgentName =
  | "Profile"
  | "Chef"
  | "Nutrition"
  | "Safety"
  | "Budget"
  | "Orchestrator"
  | "Analyst"
  | "Planner";

export type TraceEvent = {
  round: number;
  agent: AgentName;
  type: "handoff" | "critique" | "revision" | "stop" | "info" | "error";
  message: string;
  at: string;
  data?: unknown;
};

export type RunStatus =
  | "passed"
  | "flagged"
  | "withheld"
  | "accepted"
  | "rejected"
  | "failed";

export type MealRunResult = {
  constraints: Constraints;
  plan: DraftPlan | null;
  reports: CriticReport[];
  rounds: number;
  status: RunStatus;
  stopReason: "pass" | "round_limit" | "safety_blocked" | "resource_limit";
  nutrition: NutritionSummary | null;
  issues: CriticIssue[];
  provider: string;
  model: string;
  usedOffline: boolean;
  durationMs: number;
  costUsd: number;
  tokensIn: number;
  tokensOut: number;
  trace: TraceEvent[];
};

export type Workout = {
  id?: string;
  performedOn: string;
  exercise: string;
  weightKg: number;
  reps: number;
  sets: number;
  notes?: string | null;
};

export type ExerciseTrend = {
  exercise: string;
  sessions: number;
  firstDate: string;
  lastDate: string;
  bestE1rm: number;
  recentE1rm: number;
  lastWeightKg: number;
  lastReps: number;
  changeOver4Weeks: number;
  weeksSincePr: number;
  stalled: boolean;
  improving: boolean;
  hasPainNote: boolean;
  painNote?: string;
};

export type TrendReport = {
  generatedAt: string;
  totalWorkouts: number;
  weeksCovered: number;
  exercises: ExerciseTrend[];
  headline: string;
};

export type ProposalKind = "progress" | "lighter_week" | "rest" | "maintain" | "technique";

export type TrainingProposal = {
  exercise: string;
  kind: ProposalKind;
  currentTopSetKg: number | null;
  suggestedKg: number | null;
  changeKg: number;
  rationale: string;
  evidence: string[];
};

export type WeeklyTrainingPlan = {
  days: {
    day: string;
    focus: string;
    exercises: { name: string; sets: number; reps: string; note?: string }[];
  }[];
};

export type SafetyReview = {
  pass: boolean;
  issues: CriticIssue[];
  summary: string;
  reviewedBy: "Safety Critic";
};

export type TrainingRunResult = {
  trend: TrendReport;
  proposals: TrainingProposal[];
  weeklyPlan: WeeklyTrainingPlan | null;
  safety: SafetyReview;
  rounds: number;
  status: RunStatus;
  provider: string;
  model: string;
  usedOffline: boolean;
  durationMs: number;
  costUsd: number;
  tokensIn: number;
  tokensOut: number;
  trace: TraceEvent[];
};

export type UsageMeter = {
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
};

export type Pantry = {
  foods: Food[];
  templates: MealTemplate[];
};
