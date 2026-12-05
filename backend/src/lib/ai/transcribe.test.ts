import { beforeEach, describe, expect, it, vi } from "vitest";
import { transcribeAudio } from "./transcribe";

describe("transcribeAudio", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("provides a deterministic French mock transcription", async () => {
    vi.stubEnv("STT_PROVIDER", "mock");
    const result = await transcribeAudio(new Blob(["audio"]), ["ATARAX"]);
    expect(result.text).toContain("ATARAX");
    expect(result.durationSeconds).toBeNull();
  });

  it("uses an explicitly configured French mock fixture for local end-to-end testing", async () => {
    vi.stubEnv("STT_PROVIDER", "mock");
    vi.stubEnv("STT_MOCK_TRANSCRIPT", "Un concurrent propose une formation à un médecin.");
    const result = await transcribeAudio(new Blob(["audio"]), []);
    expect(result.text).toBe("Un concurrent propose une formation à un médecin.");
  });

  it("forces French and sends catalogue vocabulary to the Groq Whisper API", async () => {
    vi.stubEnv("STT_PROVIDER", "groq");
    vi.stubEnv("STT_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ text: "Retour transcrit." }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await transcribeAudio(new Blob(["audio"]), ["AZILIDE", "ZYRTEC"]);
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = options.body as FormData;

    expect(url).toBe("https://api.groq.com/openai/v1/audio/transcriptions");
    expect(body.get("language")).toBe("fr");
    expect(body.get("model")).toBe("whisper-large-v3-turbo");
    expect(body.get("prompt")).toContain("AZILIDE, ZYRTEC");
    expect(result.text).toBe("Retour transcrit.");
  });
});
