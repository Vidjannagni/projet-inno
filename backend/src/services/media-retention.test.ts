import { beforeEach, describe, expect, it, vi } from "vitest";

const mockedSupabase = vi.hoisted(() => ({
  from: vi.fn(),
  storage: { from: vi.fn() },
}));

vi.mock("../lib/supabase.js", () => ({ supabase: mockedSupabase }));

import { removeExpiredMedia } from "./media-retention.js";

describe("removeExpiredMedia", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("processes expired records beyond the first database page", async () => {
    const records = Array.from({ length: 501 }, (_, index) => ({
      id: `feedback-${index}`,
      document_image_paths: [],
      audio_path: index === 500 ? "user/audio.m4a" : null,
    }));
    let rangeCalls = 0;
    const query = {
      select: vi.fn(),
      lt: vi.fn(),
      order: vi.fn(),
      range: vi.fn(() => {
        const start = rangeCalls++ * 500;
        return Promise.resolve({ data: records.slice(start, start + 500), error: null });
      }),
      update: vi.fn(),
      eq: vi.fn(),
    };
    query.select.mockReturnValue(query);
    query.lt.mockReturnValue(query);
    query.order.mockReturnValue(query);
    query.update.mockReturnValue(query);
    query.eq.mockResolvedValue({ error: null });
    const remove = vi.fn().mockResolvedValue({ error: null });
    mockedSupabase.from.mockReturnValue(query);
    mockedSupabase.storage.from.mockReturnValue({ remove });

    await removeExpiredMedia(new Date("2026-12-05T00:00:00.000Z"));

    expect(query.range).toHaveBeenCalledTimes(2);
    expect(query.eq).toHaveBeenCalledTimes(501);
    expect(remove).toHaveBeenCalledWith(["user/audio.m4a"]);
  });
});
