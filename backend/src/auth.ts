import type { NextFunction, Request, Response } from "express";
import { supabase } from "./lib/supabase.js";

export type AppRole = "msr" | "marketing" | "admin";

export type AuthenticatedUser = {
  id: string;
  role: AppRole;
  region: string | null;
};

export async function requireUser(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  const authorization = request.header("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/iu)?.[1];
  if (!token) {
    response.status(401).json({ error: "Authentification requise." });
    return;
  }

  const { data: { user }, error: authError } = await supabase.auth.getUser(token);
  if (authError || !user) {
    response.status(401).json({ error: "Session invalide ou expirée." });
    return;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, role, region")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    next(profileError);
    return;
  }
  if (!profile || !isAppRole(profile.role)) {
    response.status(403).json({ error: "Rôle non autorisé dans PharmaRadar." });
    return;
  }

  request.user = { id: profile.id, role: profile.role, region: profile.region };
  request.accessToken = token;
  next();
}

export function allowRoles(...roles: AppRole[]) {
  return (request: Request, response: Response, next: NextFunction) => {
    if (!request.user || !roles.includes(request.user.role)) {
      response.status(403).json({ error: "Accès interdit pour ce rôle." });
      return;
    }
    next();
  };
}

function isAppRole(value: string): value is AppRole {
  return value === "msr" || value === "marketing" || value === "admin";
}
