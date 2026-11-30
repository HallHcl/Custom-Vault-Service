import { Request, Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { ApiError } from "../middleware/errorHandler";
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateLinkedPersonSchema,
  updateMeSchema,
  updateThemePreferenceSchema,
} from "../validators/auth.validator";
import {
  findRoleNamesForUser,
  findUserById,
  findUserByUsername,
  getRegistrationStatus,
  registerUser,
  updateUserFilterPreferences,
  updateUserLinkedPerson,
  updateUserPassword,
  updateUserThemePreference,
} from "../services/auth.service";

// NULL theme_preference (no explicit choice persisted yet) is surfaced to the
// client as "light" so the frontend never has to interpret a missing value.
const DEFAULT_THEME = "light" as const;
import { logActivity } from "../middleware/activityLogger";
import { requireChangedBy } from "../utils/requestContext";

export async function login(req: Request, res: Response) {
  const input = loginSchema.parse(req.body);

  const user = await findUserByUsername(input.username);
  if (!user) {
    throw new ApiError(401, "Invalid username or password", "UNAUTHORIZED");
  }

  const passwordMatches = await bcrypt.compare(input.password, user.password_hash);
  if (!passwordMatches) {
    throw new ApiError(401, "Invalid username or password", "UNAUTHORIZED");
  }

  const roles = await findRoleNamesForUser(user.id);

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new ApiError(500, "JWT secret is not configured");
  }

  const token = jwt.sign(
    { id: user.id, peopleId: user.people_id, roles },
    secret,
    { expiresIn: "8h" }
  );

  res.json({
    token,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      peopleId: user.people_id,
      person: user.person_name
        ? {
            id: user.people_id,
            name: user.person_name,
            email: user.person_email ?? null,
          }
        : null,
      roles,
      theme_preference: user.theme_preference ?? DEFAULT_THEME,
      filter_preferences: user.filter_preferences ?? {},
    },
  });
}

export async function me(req: Request, res: Response) {
  if (!req.user) {
    throw new ApiError(401, "Not authenticated", "UNAUTHORIZED");
  }

  const user = await findUserById(req.user.id);
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  res.json({
    id: user.id,
    username: user.username,
    email: user.email,
    peopleId: user.people_id,
    person: user.person_name
      ? {
          id: user.people_id,
          name: user.person_name,
          email: user.person_email ?? null,
        }
      : null,
    roles: req.user.roles,
    theme_preference: user.theme_preference ?? DEFAULT_THEME,
    filter_preferences: user.filter_preferences ?? {},
  });
}

export async function updateMe(req: Request, res: Response) {
  if (!req.user) {
    throw new ApiError(401, "Not authenticated", "UNAUTHORIZED");
  }

  const parseResult = updateMeSchema.safeParse(req.body);
  if (!parseResult.success) {
    throw new ApiError(
      400,
      "Validation failed",
      "VALIDATION_ERROR",
      parseResult.error.flatten()
    );
  }

  // Scoped to the caller's own row via the JWT identity — the request body
  // carries no user id and none would be honoured.
  if (parseResult.data.theme_preference !== undefined) {
    await updateUserThemePreference(
      req.user.id,
      parseResult.data.theme_preference
    );
  }

  if (parseResult.data.filter_preferences !== undefined) {
    await updateUserFilterPreferences(
      req.user.id,
      parseResult.data.filter_preferences
    );
  }

  const user = await findUserById(req.user.id);
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  res.json({
    id: user.id,
    username: user.username,
    email: user.email,
    peopleId: user.people_id,
    person: user.person_name
      ? {
          id: user.people_id,
          name: user.person_name,
          email: user.person_email ?? null,
        }
      : null,
    roles: req.user.roles,
    theme_preference: user.theme_preference ?? DEFAULT_THEME,
    filter_preferences: user.filter_preferences ?? {},
  });
}

export async function updateLinkedPerson(req: Request, res: Response) {
  if (!req.user) {
    throw new ApiError(401, "Not authenticated", "UNAUTHORIZED");
  }

  const parseResult = updateLinkedPersonSchema.safeParse(req.body);
  if (!parseResult.success) {
    throw new ApiError(
      400,
      "Validation failed",
      "VALIDATION_ERROR",
      parseResult.error.flatten()
    );
  }

  const updatedUser = await updateUserLinkedPerson(
    req.user.id,
    parseResult.data.people_id,
    req.user.peopleId
  );

  const roles = await findRoleNamesForUser(updatedUser.id);

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new ApiError(500, "JWT secret is not configured");
  }

  const token = jwt.sign(
    { id: updatedUser.id, peopleId: updatedUser.people_id, roles },
    secret,
    { expiresIn: "8h" }
  );

  res.json({
    token,
    user: {
      id: updatedUser.id,
      username: updatedUser.username,
      email: updatedUser.email,
      peopleId: updatedUser.people_id,
      person: updatedUser.person_name
        ? {
            id: updatedUser.people_id,
            name: updatedUser.person_name,
            email: updatedUser.person_email ?? null,
          }
        : null,
      roles,
      theme_preference: updatedUser.theme_preference ?? DEFAULT_THEME,
    },
  });
}

export async function logout(_req: Request, res: Response) {
  res.json({ message: "Logged out" });
}

export async function changePassword(req: Request, res: Response) {
  if (!req.user) {
    throw new ApiError(401, "Not authenticated", "UNAUTHORIZED");
  }

  const parseResult = changePasswordSchema.safeParse(req.body);
  if (!parseResult.success) {
    throw new ApiError(
      400,
      "Validation failed",
      "VALIDATION_ERROR",
      parseResult.error.flatten()
    );
  }
  const input = parseResult.data;

  const user = await findUserById(req.user.id);
  if (!user) {
    throw new ApiError(404, "User not found");
  }

  const passwordMatches = await bcrypt.compare(
    input.current_password,
    user.password_hash
  );
  if (!passwordMatches) {
    throw new ApiError(401, "Current password is incorrect", "UNAUTHORIZED");
  }

  const newHash = await bcrypt.hash(input.new_password, 10);
  await updateUserPassword(user.id, newHash);

  await logActivity(
    "user",
    user.id,
    "update",
    requireChangedBy(req),
    undefined,
    { action: "password_changed" }
  );

  res.json({ message: "Password updated" });
}


export async function getRegistrationStatusController(_req: Request, res: Response) {
  const status = await getRegistrationStatus();
  res.json(status);
}

export async function register(req: Request, res: Response) {
  const parseResult = registerSchema.safeParse(req.body);
  if (!parseResult.success) {
    throw new ApiError(
      400,
      "Validation failed",
      "VALIDATION_ERROR",
      parseResult.error.flatten()
    );
  }

  const result = await registerUser(parseResult.data);

  res.status(201).json({
    token: result.token,
    user: {
      id: result.user.id,
      username: result.user.username,
      email: result.user.email,
      peopleId: result.user.people_id,
      person: null,
      roles: result.roles,
    },
  });
}
