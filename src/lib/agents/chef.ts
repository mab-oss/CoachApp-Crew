import type { Constraints, CriticReport, DraftPlan, Food, MealTemplate, UsageMeter } from "@/lib/types";

export type ChefDraftInput = {
  constraints: Constraints;
  foods: Food[];
  templates: MealTemplate[];
  seed: number;
  round: number;
};

export type ChefReviseInput = ChefDraftInput & {
  currentPlan: DraftPlan;
  reports: CriticReport[];
};

export type ChefResponse = {
  plan: DraftPlan;
  provider: string;
  model: string;
  usage: UsageMeter;
};

export interface ChefAdapter {
  name: string;
  usedOffline: boolean;
  draft(input: ChefDraftInput): Promise<ChefResponse>;
  revise(input: ChefReviseInput): Promise<ChefResponse>;
}
