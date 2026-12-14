import { Schema, model, type InferSchemaType } from "mongoose";
import { GOALS, LEVELS, WORKOUT_TYPES } from "./User.js";

// Small building blocks. `_id: false` stops Mongoose giving every exercise its own id.
const activitySchema = new Schema(
  {
    name: { type: String, required: true },
    durationMinutes: { type: Number, required: true },
  },
  { _id: false }
);

const exerciseSchema = new Schema(
  {
    name: { type: String, required: true },
    sets: { type: Number, required: true },
    reps: { type: String, required: true },
    restSeconds: { type: Number, required: true },
  },
  { _id: false }
);

const daySchema = new Schema(
  {
    day: { type: Number, required: true },
    focus: { type: String, required: true },
    warmUp: { type: [activitySchema], required: true },
    exercises: { type: [exerciseSchema], required: true },
    coolDown: { type: [activitySchema], required: true },
  },
  { _id: false }
);

const planSchema = new Schema(
  {
    // Link to the user who owns this plan (stores the user's _id).
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },

    // A snapshot of the settings this plan was made for.
    goal: { type: String, enum: GOALS, required: true },
    level: { type: String, enum: LEVELS, required: true },
    workoutType: { type: String, enum: WORKOUT_TYPES, required: true },
    daysPerWeek: { type: Number, required: true },
    split: { type: String, required: true },
    model: { type: String, required: true }, // which Gemini model wrote it (main or fallback)

    days: { type: [daySchema], required: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

export type Plan = InferSchemaType<typeof planSchema>;

export const PlanModel = model("Plan", planSchema);
