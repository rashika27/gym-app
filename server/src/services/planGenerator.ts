import { ApiError, GoogleGenAI } from "@google/genai";
import { z } from "zod";
import type { GOALS, LEVELS } from "../models/User.js";
import type { Split, WorkoutType } from "./split.js";

// ---------------------------------------------------------------------------
// 1. The exact shape we want back from Gemini (written once, used twice:
//    to tell Gemini the format, and to check its answer).
// ---------------------------------------------------------------------------
const activitySchema = z.object({
  name: z.string().min(1).describe("e.g. Arm circles"),
  durationMinutes: z.number().int().min(1).max(15),
});

const exerciseSchema = z.object({
  name: z.string().min(1).describe("Common exercise name, e.g. Goblet Squat"),
  sets: z.number().int().min(1).max(8),
  reps: z.string().min(1).describe('A rep range like "8-12", or a time like "30 seconds"'),
  restSeconds: z.number().int().min(0).max(300),
});

const daySchema = z.object({
  day: z.number().int().min(1).max(6),
  focus: z.string().min(1),
  warmUp: z.array(activitySchema).min(1).max(6),
  exercises: z.array(exerciseSchema).min(3).max(10),
  coolDown: z.array(activitySchema).min(1).max(6),
});

export const aiPlanSchema = z.object({
  days: z.array(daySchema).min(2).max(6),
});

export type PlanDay = z.infer<typeof daySchema>;

// The schema we send Gemini describes the SHAPE only (fields and types).
// Number/length limits (minimum, maxItems...) are left out on purpose: lighter models
// reject schemas with many of them ("too many states"). The prompt states the limits,
// and aiPlanSchema still enforces every one of them on the answer.
const GEMINI_KEYWORDS = new Set([
  "type", "format", "title", "description", "enum", "items",
  "anyOf", "properties", "additionalProperties", "required",
]);
function toGeminiSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toGeminiSchema);
  if (node === null || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (!GEMINI_KEYWORDS.has(key)) continue;
    out[key] =
      key === "properties" // these keys are field names, not keywords: keep them all
        ? Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, toGeminiSchema(v)]))
        : toGeminiSchema(value);
  }
  return out;
}
const GEMINI_RESPONSE_SCHEMA = toGeminiSchema(z.toJSONSchema(aiPlanSchema));

// ---------------------------------------------------------------------------
// 2. Errors the route can turn into the right HTTP response.
// ---------------------------------------------------------------------------
export class PlanGenerationError extends Error {
  constructor(
    message: string,
    public reason: "not_configured" | "ai_failed" | "invalid_output"
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// 3. The prompt.
// ---------------------------------------------------------------------------
type PlanInput = {
  goal: (typeof GOALS)[number];
  level: (typeof LEVELS)[number];
  workoutType: WorkoutType;
  split: Split;
};

const GOAL_GUIDE: Record<PlanInput["goal"], string> = {
  fat_loss: "fat loss: mostly 10-15 reps, shorter rest (30-60 seconds), include some conditioning work",
  muscle_gain: "muscle gain: mostly 6-12 reps, longer rest (60-120 seconds), focus on progressive overload",
  general_fitness: "general fitness: balanced 8-15 reps, moderate rest (45-90 seconds)",
};

const EQUIPMENT: Record<WorkoutType, string> = {
  gym: "a fully equipped gym (barbells, dumbbells, cables, machines)",
  home: "home, bodyweight exercises only (no equipment)",
};

const SYSTEM_INSTRUCTION =
  "You are an experienced, safety-conscious strength and conditioning coach. " +
  "You write weekly workout plans and reply with JSON only.";

function buildPrompt({ goal, level, workoutType, split }: PlanInput): string {
  const dayList = split.days.map((focus, i) => `${i + 1}. ${focus}`).join("\n");
  return `Create a weekly workout plan.

Goal: ${GOAL_GUIDE[goal]}
Experience level: ${level}
Training location: ${EQUIPMENT[workoutType]}
Split: ${split.name} (${split.days.length} days per week)

Training days, in this exact order:
${dayList}

Rules:
- Return exactly ${split.days.length} days, in the order above, using the focus given for each day.
- Each day has a warm-up (3-5 items), 4-8 exercises, and a cool-down (2-4 items).
- "sets" and "restSeconds" are whole numbers. "reps" is text like "8-12", or "30 seconds" for timed exercises.
- Match exercise difficulty and volume to the experience level.
- Use common exercise names.`;
}

// ---------------------------------------------------------------------------
// 4. Call Gemini, then check its answer.
// ---------------------------------------------------------------------------
let client: GoogleGenAI | null = null;

// How many extra tries the main model gets after a 503, and how long to wait before each.
const RETRY_DELAYS_MS = [1000, 2000];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// 503 = "Service Unavailable": Gemini is overloaded right now. Worth trying again.
const isOverloaded = (err: unknown) => err instanceof ApiError && err.status === 503;

// One request to one model. Returns Gemini's raw text.
async function askModel(ai: GoogleGenAI, model: string, prompt: string): Promise<string | undefined> {
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseJsonSchema: GEMINI_RESPONSE_SCHEMA,
    },
  });
  return response.text;
}

// Try the main model (1 try + up to 2 retries on 503), then the lighter model once.
// Model names come from server/.env (GEMINI_MODEL, GEMINI_FALLBACK_MODEL).
async function askWithRetryAndFallback(ai: GoogleGenAI, prompt: string, mainModel: string, fallbackModel?: string) {
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      return { text: await askModel(ai, mainModel, prompt), model: mainModel };
    } catch (err) {
      if (!isOverloaded(err)) throw err; // other errors (bad key, bad request...) won't fix themselves
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined) break; // out of retries
      console.warn(`[plan] ${mainModel} returned 503, retrying in ${delay / 1000}s`);
      await sleep(delay);
    }
  }

  if (!fallbackModel) {
    throw new Error(`${mainModel} is overloaded and no GEMINI_FALLBACK_MODEL is set`);
  }
  console.warn(`[plan] ${mainModel} still unavailable, falling back to ${fallbackModel}`);
  return { text: await askModel(ai, fallbackModel, prompt), model: fallbackModel };
}

export async function generatePlanDays(input: PlanInput): Promise<{ days: PlanDay[]; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  const mainModel = process.env.GEMINI_MODEL;
  const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || undefined; // optional
  if (!apiKey || !mainModel) {
    throw new PlanGenerationError("GEMINI_API_KEY and GEMINI_MODEL must be set in server/.env", "not_configured");
  }
  client ??= new GoogleGenAI({ apiKey, httpOptions: { timeout: 60_000 } });

  // Ask Gemini (with retries and fallback).
  let text: string | undefined;
  let model: string;
  try {
    ({ text, model } = await askWithRetryAndFallback(client, buildPrompt(input), mainModel, fallbackModel));
  } catch (err) {
    throw new PlanGenerationError(`Gemini request failed: ${(err as Error).message}`, "ai_failed");
  }

  // Is it JSON at all?
  let data: unknown;
  try {
    data = JSON.parse(text ?? "");
  } catch {
    throw new PlanGenerationError(`Gemini did not return JSON: ${String(text).slice(0, 300)}`, "invalid_output");
  }

  // Does it match our shape?
  const result = aiPlanSchema.safeParse(data);
  if (!result.success) {
    throw new PlanGenerationError(`Gemini JSON has the wrong shape:\n${z.prettifyError(result.error)}`, "invalid_output");
  }

  // Does it have the right number of days?
  const { days } = result.data;
  if (days.length !== input.split.days.length) {
    throw new PlanGenerationError(
      `Expected ${input.split.days.length} days, got ${days.length}`,
      "invalid_output"
    );
  }

  // Our code picked the split, so our day numbers and focus names win.
  return {
    days: days.map((day, i) => ({ ...day, day: i + 1, focus: input.split.days[i] })),
    model,
  };
}
