const EMAIL_PATTERN = /\b[\w.+-]+@[\w.-]+\.[A-Z]{2,}\b/giu;
const PHONE_PATTERN = /(?<!\w)(?:\+212|00212|\+33|0033|0)(?:[\s().-]*\d){9}(?!\d)/gu;
const ADDRESS_PATTERN =
  /\b\d{1,5}\s+(?:bis\s+|ter\s+)?(?:rue|avenue|av\.|boulevard|bd\.|place|chemin|impasse|allée|allee|route|passage|quai)\s+[^,.;\n]+/giu;
const TITLED_PERSON_PATTERN =
  /\b(?:patient(?:e)?|M(?:me|lle|onsieur)?|Mme|Mlle|Mr|Monsieur|Madame|Dr|Docteur)\.?\s+[\p{Lu}][\p{L}\p{M}'-]*(?:\s+[\p{Lu}][\p{L}\p{M}'-]*)?/giu;

export function anonymizeText(
  text: string,
  catalogueBrands: string[] = [],
  protectedPeople: string[] = [],
) {
  const protectedTerms: string[] = [];
  let anonymized = text;

  for (const [index, term] of [...new Set([...catalogueBrands, ...protectedPeople])]
    .sort((left, right) => right.length - left.length)
    .entries()) {
    if (!term.trim()) continue;
    const placeholder = `__PROTECTED_TERM_${index}__`;
    const pattern = new RegExp(escapeRegExp(term), "giu");
    anonymized = anonymized.replace(pattern, () => {
      protectedTerms[index] = term;
      return placeholder;
    });
  }

  anonymized = anonymized
    .replace(EMAIL_PATTERN, "[EMAIL]")
    .replace(PHONE_PATTERN, "[TÉLÉPHONE]")
    .replace(ADDRESS_PATTERN, "[ADRESSE]")
    .replace(TITLED_PERSON_PATTERN, "[PERSONNE]");

  for (const [index, term] of protectedTerms.entries()) {
    if (term) {
      anonymized = anonymized.replaceAll(`__PROTECTED_TERM_${index}__`, term);
    }
  }
  return anonymized;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
