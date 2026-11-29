export type CatalogueProduct = {
  id: string;
  brand: string;
  segment_id: string;
  segment: string;
  form_hint: string;
  presentations?: string[];
};

export type ProductCandidate = CatalogueProduct & { score: number };

const MIN_CANDIDATE_SCORE = 0.62;
const AMBIGUOUS_SCORE_GAP = 0.08;

export function normalizeProductText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export function frenchPhoneticKey(value: string) {
  return normalizeProductText(value)
    .replace(/ph/g, "f")
    .replace(/[cq]/g, "k")
    .replace(/z/g, "s")
    .replace(/y/g, "i")
    .replace(/h/g, "")
    .replace(/(.)\1+/g, "$1")
    .replace(/[aeiou]/g, "");
}

export function matchProductCandidates(text: string, catalogue: CatalogueProduct[]) {
  const words =
    text
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const ranked: ProductCandidate[] = catalogue
    .map((product) => ({
      ...product,
      score: scoreBrand(words, product.brand),
    }))
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.brand.localeCompare(right.brand, "fr") ||
        left.segment.localeCompare(right.segment, "fr"),
    );
  const candidates = ranked.slice(0, 3);
  const topCandidate = candidates[0] ?? null;
  const best =
    topCandidate && topCandidate.score >= MIN_CANDIDATE_SCORE
      ? topCandidate
      : null;
  const sameBrandAmbiguous =
    best !== null &&
    best.score >= MIN_CANDIDATE_SCORE &&
    catalogue.filter(
      (product) => normalizeProductText(product.brand) === normalizeProductText(best.brand),
    ).length > 1;
  const closeCandidates =
    best !== null &&
    best.score >= 0.75 &&
    candidates[1] !== undefined &&
    normalizeProductText(candidates[1].brand) !== normalizeProductText(best.brand) &&
    candidates[1].score >= 0.75 &&
    best.score - candidates[1].score <= AMBIGUOUS_SCORE_GAP;

  return {
    candidates,
    plausibleCandidates: candidates.filter(
      (candidate) => candidate.score >= MIN_CANDIDATE_SCORE,
    ),
    best,
    topCandidate,
    ambiguous: sameBrandAmbiguous || closeCandidates,
  };
}

function scoreBrand(words: string[], brand: string) {
  const brandWords =
    brand
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  if (brandWords.length === 0 || brandWords.join("").length < 4) return 0;
  const target = brandWords.join("");
  let bestScore = 0;
  const minimumWindow = Math.max(1, brandWords.length - 1);
  const maximumWindow = Math.min(words.length, brandWords.length + 1);

  for (let size = minimumWindow; size <= maximumWindow; size += 1) {
    for (let start = 0; start + size <= words.length; start += 1) {
      const sample = words.slice(start, start + size).join("");
      if (sample === target) return 1;
      if (sample.length < 4) continue;

      const phoneticMatch =
        frenchPhoneticKey(sample) === frenchPhoneticKey(target) &&
        frenchPhoneticKey(target).length >= 3;
      const prefixMatch =
        Math.min(sample.length, target.length) >= 5 &&
        Math.abs(sample.length - target.length) <= 2 &&
        (sample.startsWith(target) || target.startsWith(sample));
      const editScore = 1 - levenshteinDistance(sample, target) / Math.max(sample.length, target.length);
      bestScore = Math.max(
        bestScore,
        phoneticMatch ? 0.9 : 0,
        prefixMatch ? 0.86 : 0,
        editScore,
      );
    }
  }
  return bestScore;
}

function levenshteinDistance(left: string, right: string) {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
}
