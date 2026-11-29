const EMAIL_PATTERN = /\b[\w.+-]+@[\w.-]+\.[A-Z]{2,}\b/giu;
const PHONE_PATTERN = /(?<!\w)(?:\+212|00212|\+33|0033|0)(?:[\s().-]*\d){9}(?!\d)/gu;
const ADDRESS_PATTERN =
  /\b\d{1,5}\s+(?:bis\s+|ter\s+)?(?:rue|avenue|av\.|boulevard|bd\.|place|chemin|impasse|allée|allee|route|passage|quai)\s+[^,.;\n]+/giu;
const TITLED_PERSON_PATTERN =
  /\b(?:patient(?:e)?|M(?:me|lle|onsieur)?|Mme|Mlle|Mr|Monsieur|Madame|Dr|Docteur)\.?\s+[\p{Lu}][\p{L}\p{M}'-]*(?:\s+[\p{Lu}][\p{L}\p{M}'-]*)?/giu;

export function anonymizeText(text: string, catalogueBrands: string[] = []) {
  const protectedBrands: string[] = [];
  let anonymized = text;

  for (const [index, brand] of [...new Set(catalogueBrands)]
    .sort((left, right) => right.length - left.length)
    .entries()) {
    if (!brand.trim()) continue;
    const placeholder = `__CATALOGUE_BRAND_${index}__`;
    const pattern = new RegExp(escapeRegExp(brand), "giu");
    anonymized = anonymized.replace(pattern, () => {
      protectedBrands[index] = brand;
      return placeholder;
    });
  }

  anonymized = anonymized
    .replace(EMAIL_PATTERN, "[EMAIL]")
    .replace(PHONE_PATTERN, "[TÉLÉPHONE]")
    .replace(ADDRESS_PATTERN, "[ADRESSE]")
    .replace(TITLED_PERSON_PATTERN, "[PERSONNE]");

  for (const [index, brand] of protectedBrands.entries()) {
    if (brand) {
      anonymized = anonymized.replaceAll(`__CATALOGUE_BRAND_${index}__`, brand);
    }
  }
  return anonymized;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
