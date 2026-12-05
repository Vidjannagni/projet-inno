import type { NextFunction, Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockedSupabase = vi.hoisted(() => ({
  auth: { getUser: vi.fn() },
  from: vi.fn(),
}));

vi.mock("./lib/supabase.js", () => ({ supabase: mockedSupabase }));

import { allowRoles, requireUser } from "./auth.js";

describe("API role authorization", () => {
  const query = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn(),
  };
  let request: Request;
  let response: Response;
  let next: NextFunction;

  beforeEach(() => {
    vi.clearAllMocks();
    query.select.mockReturnThis();
    query.eq.mockReturnThis();
    mockedSupabase.from.mockReturnValue(query);
    request = { header: vi.fn() } as unknown as Request;
    response = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;
    next = vi.fn();
  });

  it("rejects requests without a bearer token before querying Supabase", async () => {
    vi.mocked(request.header).mockReturnValue(undefined);
    await requireUser(request, response, next);
    expect(response.status).toHaveBeenCalledWith(401);
    expect(mockedSupabase.auth.getUser).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it("rejects legacy roles that are not enabled in PharmaRadar", async () => {
    vi.mocked(request.header).mockReturnValue("Bearer valid-token");
    mockedSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    query.maybeSingle.mockResolvedValue({ data: { id: "user-1", role: "manager", region: null }, error: null });

    await requireUser(request, response, next);

    expect(response.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("attaches the Supabase profile and denies roles outside a route allowlist", async () => {
    vi.mocked(request.header).mockReturnValue("Bearer valid-token");
    mockedSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    query.maybeSingle.mockResolvedValue({ data: { id: "user-1", role: "marketing", region: "Nord" }, error: null });
    await requireUser(request, response, next);

    expect(request.user).toEqual({ id: "user-1", role: "marketing", region: "Nord" });
    expect(next).toHaveBeenCalledOnce();
    const allowMsr = allowRoles("msr");
    allowMsr(request, response, next);
    expect(response.status).toHaveBeenCalledWith(403);
  });
});
