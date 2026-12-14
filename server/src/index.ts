// Load server/.env FIRST, before anything reads process.env.
// The path is relative to this file, so it works no matter which folder you start from.
import dotenv from "dotenv";
dotenv.config({ path: new URL("../.env", import.meta.url), quiet: true });

import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import { connectDB } from "./db.js";
import authRoutes from "./routes/auth.js";
import planRoutes from "./routes/plan.js";

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:3000";

// Allow the Next.js app (and only it) to call this API from the browser.
app.use(cors({ origin: CLIENT_ORIGIN }));

// Read JSON request bodies into req.body.
app.use(express.json());

// Health check: a simple way to confirm the server is up.
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// Auth routes: everything in routes/auth.ts lives under /api/auth.
app.use("/api/auth", authRoutes);

// Workout plan routes: everything in routes/plan.ts lives under /api/plan.
app.use("/api/plan", planRoutes);

// Last resort: any error not handled in a route ends up here.
// Logs the details for you, and sends the client a short JSON message (no internals).
const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const status = typeof err.status === "number" ? err.status : 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ message: status >= 500 ? "Something went wrong" : err.message });
};
app.use(errorHandler);

// Refuse to start without the secret used to sign login tokens.
if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is missing. Add it to server/.env");
  process.exit(1);
}

// Connect to the database first, then start accepting requests.
try {
  await connectDB();
} catch (err) {
  console.error("Could not connect to MongoDB:", (err as Error).message);
  process.exit(1);
}

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
