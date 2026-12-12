"use client";

import { useActionState, useEffect, useRef } from "react";
import { CheckCircle2, Loader2, Plus } from "lucide-react";
import { addWorkoutAction, type WorkoutState } from "@/app/(app)/dashboard/actions";

const SUGGESTIONS = [
  "Back squat",
  "Bench press",
  "Deadlift",
  "Overhead press",
  "Front squat",
  "Romanian deadlift",
  "Barbell row",
  "Pull-up",
  "Dumbbell bench press",
  "Lunge",
];

export function WorkoutForm() {
  const [state, formAction, pending] = useActionState<WorkoutState, FormData>(addWorkoutAction, {});
  const formRef = useRef<HTMLFormElement>(null);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (state.success) {
      formRef.current?.reset();
    }
  }, [state.success]);

  return (
    <form ref={formRef} action={formAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="performedOn">
            Date
          </label>
          <input id="performedOn" name="performedOn" type="date" required defaultValue={today} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="exercise">
            Exercise
          </label>
          <input
            id="exercise"
            name="exercise"
            required
            list="exercise-suggestions"
            className="input"
            placeholder="Back squat"
          />
          <datalist id="exercise-suggestions">
            {SUGGESTIONS.map((exercise) => (
              <option key={exercise} value={exercise} />
            ))}
          </datalist>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="label" htmlFor="weightKg">
            Weight (kg)
          </label>
          <input id="weightKg" name="weightKg" type="number" min={0} step={0.5} required className="input" placeholder="80" />
        </div>
        <div>
          <label className="label" htmlFor="reps">
            Reps
          </label>
          <input id="reps" name="reps" type="number" min={1} required className="input" placeholder="5" />
        </div>
        <div>
          <label className="label" htmlFor="sets">
            Sets
          </label>
          <input id="sets" name="sets" type="number" min={1} defaultValue={3} required className="input" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="notes">
          Notes (optional)
        </label>
        <input id="notes" name="notes" className="input" placeholder="Knee felt fine, last set was hard" />
      </div>

      {state.error ? (
        <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{state.error}</p>
      ) : null}
      {state.success ? (
        <p className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200">
          <CheckCircle2 className="size-4" /> Workout logged.
        </p>
      ) : null}

      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
        Log workout
      </button>
    </form>
  );
}
