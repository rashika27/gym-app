import type { WORKOUT_TYPES } from "../models/User.js";

export type WorkoutType = (typeof WORKOUT_TYPES)[number];

export type Split = {
  name: string;
  days: string[]; // the focus of each training day, in order
};

// Which split to use for each number of days, at the gym or at home.
// Decided here in code (not by the AI), so the same answers always give the same split.
const SPLITS: Record<WorkoutType, Record<number, Split>> = {
  gym: {
    2: { name: "Full Body", days: ["Full Body A", "Full Body B"] },
    3: { name: "Push / Pull / Legs", days: ["Push", "Pull", "Legs"] },
    4: { name: "Upper / Lower", days: ["Upper", "Lower", "Upper", "Lower"] },
    5: { name: "Push / Pull / Legs + Upper / Lower", days: ["Push", "Pull", "Legs", "Upper", "Lower"] },
    6: { name: "Push / Pull / Legs x2", days: ["Push", "Pull", "Legs", "Push", "Pull", "Legs"] },
  },
  home: {
    2: { name: "Full Body", days: ["Full Body A", "Full Body B"] },
    3: { name: "Full Body", days: ["Full Body A", "Full Body B", "Full Body C"] },
    4: { name: "Upper / Lower", days: ["Upper", "Lower", "Upper", "Lower"] },
    5: { name: "Upper / Lower + Conditioning", days: ["Upper", "Lower", "Core & Conditioning", "Upper", "Lower"] },
    6: { name: "Push / Pull / Legs x2", days: ["Push", "Pull", "Legs", "Push", "Pull", "Legs"] },
  },
};

export function pickSplit(daysPerWeek: number, workoutType: WorkoutType): Split {
  const split = SPLITS[workoutType]?.[daysPerWeek];
  if (!split) {
    throw new Error(`No split for ${daysPerWeek} days/week (${workoutType})`);
  }
  return split;
}
