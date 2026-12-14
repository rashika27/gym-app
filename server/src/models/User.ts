import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import bcrypt from "bcrypt";

// The allowed values for each "pick one" field.
// `as const` tells TypeScript these exact strings are the only options.
export const GENDERS = ["male", "female", "other"] as const;
export const GOALS = ["fat_loss", "muscle_gain", "general_fitness"] as const;
export const LEVELS = ["beginner", "intermediate", "advanced"] as const;
export const WORKOUT_TYPES = ["gym", "home"] as const;

// How much work bcrypt does per hash. Higher = slower to crack, slower to run.
const SALT_ROUNDS = 12;

const userSchema = new Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true, // one account per email (enforced by a database index)
      lowercase: true, // "Sam@Mail.com" is saved as "sam@mail.com"
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please enter a valid email"],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must be at least 8 characters"],
      select: false, // never returned by queries unless you ask for it
    },
    weight: {
      type: Number, // kilograms
      required: [true, "Weight is required"],
      min: [20, "Weight must be at least 20 kg"],
      max: [300, "Weight must be at most 300 kg"],
    },
    height: {
      type: Number, // centimetres
      required: [true, "Height is required"],
      min: [100, "Height must be at least 100 cm"],
      max: [250, "Height must be at most 250 cm"],
    },
    gender: {
      type: String,
      required: [true, "Gender is required"],
      enum: { values: GENDERS, message: "{VALUE} is not a valid gender" },
    },
    goal: {
      type: String,
      required: [true, "Goal is required"],
      enum: { values: GOALS, message: "{VALUE} is not a valid goal" },
    },
    level: {
      type: String,
      required: [true, "Level is required"],
      enum: { values: LEVELS, message: "{VALUE} is not a valid level" },
    },
    daysPerWeek: {
      type: Number,
      required: [true, "Days per week is required"],
      min: [2, "Train at least 2 days per week"],
      max: [6, "Train at most 6 days per week"],
      validate: {
        validator: Number.isInteger,
        message: "Days per week must be a whole number",
      },
    },
    workoutType: {
      type: String,
      required: [true, "Workout type is required"],
      enum: { values: WORKOUT_TYPES, message: "{VALUE} is not a valid workout type" },
    },
  },
  {
    timestamps: true, // adds createdAt and updatedAt automatically
    toJSON: {
      // Runs whenever a user is turned into JSON (e.g. res.json(user)).
      // Removes the password hash so it can never be sent to the browser.
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.password;
        delete ret.__v; // Mongoose's internal version number, not useful to clients
        return ret;
      },
    },
  }
);

// Pre-save hook: runs right before a user is saved to the database.
userSchema.pre("save", async function () {
  // Only hash when the password is new or was changed.
  // Otherwise saving a user for any other reason would hash the hash.
  if (!this.isModified("password")) return;

  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
});

export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;

export const UserModel = model("User", userSchema);
