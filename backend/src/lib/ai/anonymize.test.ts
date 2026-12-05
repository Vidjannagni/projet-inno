import { describe, expect, it } from "vitest";
import { anonymizeText } from "./anonymize";

describe("anonymizeText", () => {
  it("redacts French and Moroccan contact details, names, and addresses", () => {
    const text = anonymizeText(
      "Mme Martin, cardiologue, a joint le patient Jean Dupont et M. Benali au 06 12 34 56 78, " +
        "+212 6 12 34 56 78, jean@example.ma, au 15 rue Victor Hugo.",
    );

    expect(text).toContain("[PERSONNE]");
    expect(text).toContain("[TÉLÉPHONE]");
    expect(text).toContain("[EMAIL]");
    expect(text).toContain("[ADRESSE]");
    expect(text).toContain("cardiologue");
    expect(text).not.toContain("Martin");
    expect(text).not.toContain("Jean Dupont");
    expect(text).not.toContain("Benali");
    expect(text).not.toContain("jean@example.ma");
    expect(text).not.toContain("Victor Hugo");
  });

  it("preserves ordinary words after titles that are not followed by names", () => {
    const text = anonymizeText(
      "Le patient tolère bien le produit, le dr préfère un générique. " +
        "Le docteur trouve le prix trop élevé.",
    );

    expect(text).toContain("patient tolère bien le produit");
    expect(text).toContain("dr préfère un générique");
    expect(text).toContain("docteur trouve le prix trop élevé");
    expect(text).not.toContain("[PERSONNE]");
  });

  it("redacts titled patient names while preserving the surrounding statement", () => {
    const text = anonymizeText(
      "Mme Alaoui a eu des nausées, tandis que la patiente Fatima tolère bien le produit.",
    );

    expect(text).toContain("[PERSONNE] a eu des nausées");
    expect(text).toContain("la [PERSONNE] tolère bien le produit");
    expect(text).not.toContain("Alaoui");
    expect(text).not.toContain("Fatima");
    expect(text).toContain("nausées");
    expect(text).toContain("tolère bien le produit");
  });

  it("preserves every catalogue brand while removing a patient name", () => {
    const text = anonymizeText(
      "Le patient AZILIDE rapporte une gêne. Mme ZYRTEC demande des informations.",
      ["AZILIDE", "ZYRTEC"],
    );

    expect(text).toContain("AZILIDE");
    expect(text).toContain("ZYRTEC");
    expect(text).not.toContain("[PERSONNE]");
  });

  it("keeps protected brand names even when they follow a title", () => {
    const text = anonymizeText(
      "Le patient AZILIDE tolère le traitement. Mme ZYRTEC demande des informations.",
      ["AZILIDE", "ZYRTEC"],
    );

    expect(text).toContain("patient AZILIDE");
    expect(text).toContain("Mme ZYRTEC");
    expect(text).not.toContain("[PERSONNE]");
  });

  it("preserves the selected doctor's name while anonymizing other named people", () => {
    const text = anonymizeText(
      "Dr Exemple 01 rapporte que Mme Benali a décrit une gêne légère.",
      [],
      ["Dr Exemple 01"],
    );

    expect(text).toContain("Dr Exemple 01");
    expect(text).toContain("[PERSONNE]");
    expect(text).not.toContain("Benali");
  });
});
