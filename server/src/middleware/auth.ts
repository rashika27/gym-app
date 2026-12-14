import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";

// Teach TypeScript that requests can carry a userId (set by requireAuth below).
declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

// Put this in front of any route that needs a logged-in user.
// It lets the request through only if it carries a valid token.
export const requireAuth: RequestHandler = (req, res, next) => {
  // 1. Read the header. It should look like: "Authorization: Bearer <token>"
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Not logged in" });
  }
  const token = header.slice("Bearer ".length).trim();

  // 2. Check the token's signature and expiry date with our secret.
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET!, { algorithms: ["HS256"] });

    // 3. The token must say who it belongs to (we put the user id in "sub" at login).
    if (typeof payload !== "object" || typeof payload.sub !== "string") {
      return res.status(401).json({ message: "Invalid token" });
    }

    // 4. Remember who this is, for the route that runs next.
    req.userId = payload.sub;
    return next();
  } catch (err) {
    const message =
      err instanceof jwt.TokenExpiredError
        ? "Session expired, please log in again"
        : "Invalid token";
    return res.status(401).json({ message });
  }
};
