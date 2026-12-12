import type {
  AgentName,
  CriticIssue,
  ExerciseTrend,
  SafetyReview,
  TraceEvent,
  TrainingProposal,
  TrainingRunResult,
  TrendReport,
  WeeklyTrainingPlan,
  Workout,
} from "@/lib/types";
import { computeTrends } from "@/lib/tools/progress";

const PAIN_PATTERN = /pain|hurt|injur|knee|back|shoulder|elbow|wrist|ankle|hip|ache|sore/i;
const MAX_ROUNDS = 2;

function roundToPlate(weight: number): number {
  return Math.max(0, Math.round(weight / 2.5) * 2.5);
}

function roundHalf(weight: number): number {
  return Math.max(0, Math.round(weight * 2) / 2);
}

function maxSafeIncrease(current: number): number {
  return Math.min(10, Math.max(2.5, roundHalf(current * 0.05)));
}

function hasPain(trend: ExerciseTrend, notes: string): boolean {
  return trend.hasPainNote || PAIN_PATTERN.test(notes);
}

function buildProposals(trend: TrendReport, notes: string): TrainingProposal[] {
  return trend.exercises.map((exercise) => {
    const current = exercise.lastWeightKg;
    const pain = hasPain(exercise, notes);
    if (pain) {
      const suggested = roundToPlate(current * 0.9);
      return {
        exercise: exercise.exercise,
        kind: "lighter_week",
        currentTopSetKg: current,
        suggestedKg: suggested,
        changeKg: Math.round((suggested - current) * 10) / 10,
        rationale: `Pain or injury was reported. Reduce load this week and see a health professional if it continues.`,
        evidence: [
          exercise.painNote ? `Workout note: “${exercise.painNote}”` : `User note: “${notes}”`,
          `Last top set: ${current} kg × ${exercise.lastReps}`,
        ],
      };
    }
    if (exercise.stalled) {
      const suggested = roundToPlate(current * 0.9);
      return {
        exercise: exercise.exercise,
        kind: "lighter_week",
        currentTopSetKg: current,
        suggestedKg: suggested,
        changeKg: Math.round((suggested - current) * 10) / 10,
        rationale: `No personal record for ${exercise.weeksSincePr} weeks. A lighter week before building again.`,
        evidence: [
          `Best estimated 1RM: ${exercise.bestE1rm} kg`,
          `Change over last 4 weeks: ${exercise.changeOver4Weeks > 0 ? "+" : ""}${exercise.changeOver4Weeks} kg`,
          `Weeks since PR: ${exercise.weeksSincePr}`,
        ],
      };
    }
    if (exercise.improving) {
      const increase = Math.min(maxSafeIncrease(current), exercise.changeOver4Weeks >= 5 ? 5 : 2.5);
      const suggested = roundToPlate(current + increase);
      return {
        exercise: exercise.exercise,
        kind: "progress",
        currentTopSetKg: current,
        suggestedKg: suggested,
        changeKg: Math.round((suggested - current) * 10) / 10,
        rationale: `Estimated 1RM is up ${exercise.changeOver4Weeks.toFixed(1)} kg over 4 weeks. Add a small amount of load.`,
        evidence: [
          `Best estimated 1RM: ${exercise.bestE1rm} kg`,
          `Last top set: ${current} kg × ${exercise.lastReps}`,
          `Change over last 4 weeks: +${exercise.changeOver4Weeks.toFixed(1)} kg`,
        ],
      };
    }
    return {
      exercise: exercise.exercise,
      kind: "maintain",
      currentTopSetKg: current,
      suggestedKg: current,
      changeKg: 0,
      rationale: `Progress is steady. Repeat the current load and aim for cleaner reps.`,
      evidence: [
        `Best estimated 1RM: ${exercise.bestE1rm} kg`,
        `Last top set: ${current} kg × ${exercise.lastReps}`,
      ],
    };
  });
}

function buildWeeklyPlan(trend: TrendReport, proposals: TrainingProposal[], notes: string): WeeklyTrainingPlan {
  const byName = new Map(proposals.map((proposal) => [proposal.exercise, proposal]));
  const tracked = trend.exercises.slice(0, 3).map((exercise) => exercise.exercise);
  const fallback = ["Squat", "Bench press", "Deadlift"];
  const names = [...tracked, ...fallback.filter((name) => !tracked.includes(name))].slice(0, 3);
  const pain = PAIN_PATTERN.test(notes) || trend.exercises.some((exercise) => exercise.hasPainNote);

  const days = names.map((name, index) => {
    const proposal = byName.get(name);
    const load = proposal?.suggestedKg ?? proposal?.currentTopSetKg ?? null;
    return {
      day: ["Day 1", "Day 2", "Day 3"][index],
      focus: name,
      exercises: [
        {
          name,
          sets: 3,
          reps: proposal?.kind === "lighter_week" ? "5 (light)" : "5",
          note: load ? `Target top set: ${load} kg` : "Use a load you can control",
        },
        {
          name: index === 0 ? "Romanian deadlift" : index === 1 ? "Row" : "Overhead press",
          sets: 3,
          reps: "8-10",
          note: "Leave 2 reps in reserve",
        },
        {
          name: "Core / mobility",
          sets: 2,
          reps: "10-12",
          note: pain ? "Skip movements that provoke pain" : "Easy effort",
        },
      ],
    };
  });

  return {
    days: days.map((day) =>
      pain
        ? {
            ...day,
            exercises: day.exercises.map((exercise) => ({
              ...exercise,
              note: `${exercise.note ?? ""}${exercise.note ? " · " : ""}Keep this week light while pain settles`,
            })),
          }
        : day,
    ),
  };
}

export function safetyReview(proposals: TrainingProposal[], notes: string): SafetyReview {
  const issues: CriticIssue[] = [];
  for (const proposal of proposals) {
    const current = proposal.currentTopSetKg ?? 0;
    const pain = PAIN_PATTERN.test(notes) || proposal.evidence.some((entry) => PAIN_PATTERN.test(entry));
    if (proposal.changeKg > maxSafeIncrease(current) + 0.01) {
      issues.push({
        code: "step_size",
        severity: "fail",
        message: `${proposal.exercise}: +${proposal.changeKg.toFixed(1)} kg exceeds the ${maxSafeIncrease(current).toFixed(1)} kg weekly step limit.`,
      });
    }
    if (proposal.evidence.length === 0) {
      issues.push({
        code: "unsupported_claim",
        severity: "fail",
        message: `${proposal.exercise}: the proposal has no data backing it.`,
      });
    }
    if (pain && !["lighter_week", "rest", "technique"].includes(proposal.kind)) {
      issues.push({
        code: "pain_ignored",
        severity: "fail",
        message: `${proposal.exercise}: pain was reported, so the proposal must be a lighter week or rest, not ${proposal.kind}.`,
      });
    }
    if (proposal.suggestedKg !== null && proposal.suggestedKg < current * 0.5) {
      issues.push({
        code: "excessive_drop",
        severity: "fail",
        message: `${proposal.exercise}: suggested load is more than 50% below the current top set.`,
      });
    }
  }
  const pass = !issues.some((issue) => issue.severity === "fail");
  return {
    pass,
    issues,
    summary: pass
      ? "All proposals respect step-size limits, pain notes and evidence rules."
      : `${issues.length} safety concern${issues.length === 1 ? "" : "s"} found in the proposals.`,
    reviewedBy: "Safety Critic",
  };
}

export function reviseProposals(proposals: TrainingProposal[], notes: string): TrainingProposal[] {
  const pain = PAIN_PATTERN.test(notes) || proposals.some((proposal) => proposal.evidence.some((entry) => PAIN_PATTERN.test(entry)));
  return proposals.map((proposal) => {
    const current = proposal.currentTopSetKg ?? 0;
    if (pain && !["lighter_week", "rest", "technique"].includes(proposal.kind)) {
      const suggested = roundToPlate(current * 0.9);
      return {
        ...proposal,
        kind: "lighter_week" as const,
        suggestedKg: suggested,
        changeKg: Math.round((suggested - current) * 10) / 10,
        rationale: "Revised after the Safety Critic flagged the pain note. Lighter week, then reassess.",
      };
    }
    if (proposal.changeKg > maxSafeIncrease(current)) {
      const suggested = roundToPlate(current + maxSafeIncrease(current));
      return {
        ...proposal,
        suggestedKg: suggested,
        changeKg: Math.round((suggested - current) * 10) / 10,
        rationale: `${proposal.rationale} Load was reduced to stay inside the weekly step limit.`,
      };
    }
    if (!proposal.evidence.length) {
      return {
        ...proposal,
        rationale: `${proposal.rationale} (Evidence added from the trend report.)`,
        evidence: [`Last top set: ${current} kg`, `Trend data covers ${proposal.exercise}.`],
      };
    }
    return proposal;
  });
}

export type TrainingCrewInput = {
  workouts: Workout[];
  notes?: string;
  emit?: (event: TraceEvent) => void;
};

export function runTrainingCrew(input: TrainingCrewInput): TrainingRunResult {
  const startedAt = Date.now();
  const trace: TraceEvent[] = [];
  const emit = (agent: AgentName, type: TraceEvent["type"], message: string, round: number, data?: unknown) => {
    const event: TraceEvent = { round, agent, type, message, at: new Date().toISOString(), data };
    trace.push(event);
    input.emit?.(event);
  };
  const notes = input.notes ?? "";

  const trend = computeTrends(input.workouts);
  emit(
    "Analyst",
    "handoff",
    trend.totalWorkouts
      ? `${trend.totalWorkouts} workouts over ${trend.weeksCovered} weeks. ${trend.headline}`
      : "No workouts logged yet, so there are no trends to analyze.",
    1,
    trend,
  );

  if (!trend.exercises.length) {
    const safety: SafetyReview = {
      pass: true,
      issues: [],
      summary: "No proposals to review.",
      reviewedBy: "Safety Critic",
    };
    emit("Orchestrator", "stop", "Log workouts first; no training plan can be proposed yet.", 1);
    return {
      trend,
      proposals: [],
      weeklyPlan: null,
      safety,
      rounds: 1,
      status: "passed",
      provider: "offline",
      model: "rules-planner",
      usedOffline: true,
      durationMs: Date.now() - startedAt,
      costUsd: 0,
      tokensIn: 0,
      tokensOut: 0,
      trace,
    };
  }

  let proposals = buildProposals(trend, notes);
  emit(
    "Planner",
    "handoff",
    proposals
      .map((proposal) => `${proposal.exercise}: ${proposal.suggestedKg ?? "—"} kg (${proposal.kind})`)
      .join("; "),
    1,
    proposals,
  );

  let safety = safetyReview(proposals, notes);
  emit("Safety", "critique", safety.summary, 1, safety);
  for (const issue of safety.issues.filter((entry) => entry.severity === "fail")) {
    emit("Safety", "critique", issue.message, 1, issue);
  }

  let round = 1;
  while (!safety.pass && round < MAX_ROUNDS) {
    round += 1;
    proposals = reviseProposals(proposals, notes);
    emit("Planner", "revision", "Revised the proposals to address the Safety Critic's objections.", round);
    safety = safetyReview(proposals, notes);
    emit("Safety", "critique", safety.summary, round, safety);
    for (const issue of safety.issues.filter((entry) => entry.severity === "fail")) {
      emit("Safety", "critique", issue.message, round, issue);
    }
  }

  const weeklyPlan = buildWeeklyPlan(trend, proposals, notes);
  emit(
    "Orchestrator",
    "stop",
    safety.pass
      ? "Safety Critic approved the proposals. User approval is still required before any load change is applied."
      : "Safety Critic still has concerns after the revision round. The proposals are shown with warnings.",
    round,
    { safety },
  );

  return {
    trend,
    proposals,
    weeklyPlan,
    safety,
    rounds: round,
    status: safety.pass ? "passed" : "flagged",
    provider: "offline",
    model: "rules-planner",
    usedOffline: true,
    durationMs: Date.now() - startedAt,
    costUsd: 0,
    tokensIn: 0,
    tokensOut: 0,
    trace,
  };
}
