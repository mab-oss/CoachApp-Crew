import type {
  Constraints,
  CriticReport,
  DraftPlan,
  Food,
  NutritionSummary,
  UsageMeter,
} from "@/lib/types";

export type CriticKind = "nutrition" | "safety" | "budget";

export type CriticFacts = {
  nutrition: NutritionSummary;
  deterministic: CriticReport;
};

export type CriticInput = {
  kind: CriticKind;
  constraints: Constraints;
  foods: Food[];
  plan: DraftPlan;
  facts: CriticFacts;
};

export type CriticResponse = {
  report: CriticReport;
  provider: string;
  model: string;
  usage: UsageMeter;
};

export interface CriticAdapter {
  name: string;
  usedOffline: boolean;
  review(input: CriticInput): Promise<CriticResponse>;
}
