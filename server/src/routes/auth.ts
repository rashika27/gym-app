import { Router } from "express";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { UserModel } from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

// One message for both "no such email" and "wrong password",
// so nobody can use the login form to discover which emails have accounts.
const INVALID_LOGIN = "Invalid email or password";

// A throwaway hash used when the email doesn't exist (see step 3 of login).
const DUMMY_HASH = bcrypt.hashSync("this-is-not-a-real-password", 12);

// The only fields a person is allowed to send when registering.
// Anything else in the request (like "createdAt" or "_id") is ignored.
const ALLOWED_FIELDS = [
  "name",
  "email",
  "password",
  "weight",
  "height",
  "gender",
  "goal",
  "level",
  "daysPerWeek",
  "workoutType",
] as const;

// POST /api/auth/register
router.post("/register", async (req, res) => {
  // 1. Pick only the allowed fields from the request body.
  const body = req.body ?? {};
  const input: Record<string, unknown> = {};
  for (const field of ALLOWED_FIELDS) {
    if (body[field] !== undefined) input[field] = body[field];
  }

  // 2. Validate using the rules already written in the User model.
  const user = new UserModel(input);
  try {
    await user.validate();
  } catch (err) {
    if (err instanceof mongoose.Error.ValidationError) {
      const errors: Record<string, string> = {};
      for (const [field, detail] of Object.entries(err.errors)) {
        // A "CastError" means the wrong type was sent (e.g. an object instead of text).
        // Its built-in message mentions internals, so replace it with a plain one.
        errors[field] =
          detail instanceof mongoose.Error.CastError
            ? `${field} has an invalid value`
            : detail.message;
      }
      return res.status(400).json({ message: "Invalid input", errors });
    }
    throw err;
  }

  // 3. Check whether the email is already taken.
  //    user.email is now a clean, lowercase string (validation made sure of that).
  if (await UserModel.exists({ email: user.email })) {
    return res.status(409).json({ message: "Email is already registered" });
  }

  // 4. Save. The pre-save hook in the model hashes the password here.
  try {
    await user.save();
  } catch (err) {
    // Two signups with the same email at the exact same moment can both pass step 3.
    // The unique index catches the second one with error code 11000.
    if ((err as { code?: number }).code === 11000) {
      return res.status(409).json({ message: "Email is already registered" });
    }
    throw err;
  }

  // 5. Respond. The model's toJSON setting strips the password.
  return res.status(201).json({ user });
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};

  // 1. Both must be non-empty text. This also blocks tricks like {"$gt": ""}.
  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }

  // 2. Find the user. Emails are stored lowercase, so search the same way.
  //    "+password" asks for the hash, which the model hides by default.
  const user = await UserModel.findOne({ email: email.trim().toLowerCase() }).select("+password");

  // 3. Compare the typed password with the stored hash.
  //    If the email doesn't exist we still compare (against a dummy hash), so both
  //    failures take the same time and can't be told apart by how fast we answer.
  const passwordMatches = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);

  if (!user || !passwordMatches) {
    return res.status(401).json({ message: INVALID_LOGIN });
  }

  // 4. Create the token: it says "this is user <id>", signed with our secret, valid 7 days.
  const token = jwt.sign({ sub: user.id }, process.env.JWT_SECRET!, { expiresIn: "7d" });

  // 5. Respond. toJSON removes the password hash even though we loaded it.
  return res.json({ token, user });
});

// GET /api/auth/me  (protected: requireAuth runs first)
router.get("/me", requireAuth, async (req, res) => {
  // requireAuth already checked the token and set req.userId.
  // The password is left out automatically (select: false in the model).
  const user = mongoose.isValidObjectId(req.userId) ? await UserModel.findById(req.userId) : null;

  // The token is genuine, but the account may have been deleted since it was issued.
  if (!user) {
    return res.status(401).json({ message: "User no longer exists" });
  }

  return res.json({ user });
});

export default router;
