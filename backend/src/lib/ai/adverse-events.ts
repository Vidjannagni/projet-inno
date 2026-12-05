const ADVERSE_EVENT_PATTERNS = [
  /(?<![\p{L}\p{N}])effets?\s+indésirables?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])allerg(?:ie|ique|ies|iques)(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])naus(?:ée|ées)(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])vomissements?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])vertiges?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])étourdissements?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])éruptions?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])(?:éruption|rash)\s+cutané(?:e|es|s)?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])hospitalis(?:ation|é|ée|és|ées)(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])intolérances?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])démangeaisons?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])(?:œdèmes?|oedèmes?|oedeme)(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])dyspnée(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])difficultés?\s+respiratoires?(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])gêne\s+respiratoire(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])convulsions?(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])malaise(?![\p{L}\p{N}])/iu,
  /(?<![\p{L}\p{N}])effet\s+secondaire(?![\p{L}\p{N}])/iu,
];

export function detectAdverseEvent(text: string) {
  return ADVERSE_EVENT_PATTERNS.some((pattern) => pattern.test(text));
}

export function findAdverseEventExcerpt(text: string): string | null {
  const sentence = text
    .split(/(?<=[.!?])\s+|\n+/u)
    .find((part) => detectAdverseEvent(part));
  return sentence?.trim() || (detectAdverseEvent(text) ? text.trim() : null);
}
