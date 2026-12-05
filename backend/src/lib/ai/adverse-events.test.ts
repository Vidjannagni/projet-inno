import { describe, expect, it } from "vitest";
import { detectAdverseEvent, findAdverseEventExcerpt } from "./adverse-events";

describe("French adverse-event rules", () => {
  it.each([
    "Le médecin rapporte un effet indésirable.",
    "Une allergie légère est survenue.",
    "Le patient a eu une petite nausée.",
    "Un vertige transitoire a été signalé.",
    "Une éruption cutanée est apparue.",
    "Une hospitalisation a suivi la prise.",
    "Le médecin signale une intolérance.",
    "Le patient mentionne un malaise léger.",
  ])("detects %s", (text) => {
    expect(detectAdverseEvent(text)).toBe(true);
  });

  it("does not mark unrelated feedback and extracts the event sentence", () => {
    expect(detectAdverseEvent("Le médecin apprécie l’efficacité observée.")).toBe(false);
    expect(
      findAdverseEventExcerpt("Le médecin apprécie le produit. Une nausée légère est rapportée."),
    ).toBe("Une nausée légère est rapportée.");
  });
});
