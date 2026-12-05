import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { completeJson } from "./llm";

describe("completeJson", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("uses the deterministic mock provider without an API key", async () => {
    vi.stubEnv("LLM_PROVIDER", "mock");
    const schema = z.object({ summary: z.string() });
    await expect(
      completeJson("<tache>synthese</tache><retours>[]</retours>", schema),
    ).resolves.toMatchObject({ summary: expect.stringContaining("0 retours") });
  });

  it("retries once when the provider returns invalid JSON", async () => {
    vi.stubEnv("LLM_PROVIDER", "mistral");
    vi.stubEnv("LLM_API_KEY", "test-key");
    vi.stubEnv("LLM_BASE_URL", "https://llm.example.test/v1");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ choices: [{ message: { content: "pas du JSON" } }] }),
      )
      .mockResolvedValueOnce(
        Response.json({ choices: [{ message: { content: '{"value":7}' } }] }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(completeJson("prompt", z.object({ value: z.number() }))).resolves.toEqual({
      value: 7,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects malformed JSON after the retry", async () => {
    vi.stubEnv("LLM_PROVIDER", "deepseek");
    vi.stubEnv("LLM_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(
        async () => Response.json({ choices: [{ message: { content: '{"value":"bad"}' } }] }),
      ),
    );

    await expect(completeJson("prompt", z.object({ value: z.number() }))).rejects.toThrow(
      "JSON invalide après une nouvelle tentative",
    );
  });

  it("uses Anthropic Sonnet for insights and Haiku for structuring by default", async () => {
    vi.stubEnv("LLM_PROVIDER", "anthropic");
    vi.stubEnv("LLM_API_KEY", "test-key");
    vi.stubEnv("LLM_BASE_URL", "https://llm.example.test/v1");
    const fetchMock = vi.fn().mockImplementation(async () =>
      Response.json({ content: [{ type: "text", text: '{"value":1}' }] }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const schema = z.object({ value: z.number() });

    await completeJson("Retour terrain", schema);
    await completeJson("<tache>synthese</tache>retours", schema);

    const models = fetchMock.mock.calls.map(([, options]) => {
      const request = options as { body: string };
      return (JSON.parse(request.body) as { model: string }).model;
    });
    expect(models).toEqual(["claude-3-5-haiku-latest", "claude-sonnet-4-5"]);
  });
});
