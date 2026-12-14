import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { UserModel } from "../models/User.js";
import { PlanModel } from "../models/Plan.js";
import { pickSplit } from "../services/split.js";
import { generatePlanDays, PlanGenerationError } from "../services/planGenerator.js";

const router = Router();

// POST /api/plan/generate  (protected)
router.post("/generate", requireAuth, async (req, res) => {
  // 1. Load the logged-in user (requireAuth put their id on the request).
  const user = await UserModel.findById(req.userId);
  if (!user) {
    return res.status(401).json({ message: "User no longer exists" });
  }

  // 2. Pick the split in code, from the user's profile.
  const split = pickSplit(user.daysPerWeek, user.workoutType);

  // 3. Ask Gemini for the details, and check its answer.
  let generated;
  try {
    generated = await generatePlanDays({
      goal: user.goal,
      level: user.level,
      workoutType: user.workoutType,
      split,
    });
  } catch (err) {
    if (err instanceof PlanGenerationError) {
      console.error(`[plan] ${err.reason}: ${err.message}`); // details for you, in the terminal
      if (err.reason === "not_configured") {
        return res.status(503).json({ message: "Plan generation is not set up yet" });
      }
      return res.status(502).json({ message: "Could not generate a plan right now. Please try again." });
    }
    throw err;
  }

  // 4. Save it, linked to the user.
  const plan = await PlanModel.create({
    user: user._id,
    goal: user.goal,
    level: user.level,
    workoutType: user.workoutType,
    daysPerWeek: user.daysPerWeek,
    split: split.name,
    model: generated.model,
    days: generated.days,
  });

  // 5. Return it.
  return res.status(201).json({ plan });
});

export default router;
