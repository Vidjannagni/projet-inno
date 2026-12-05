type FilterableObservation = {
  raw_text_anonymized: string;
  product_label_ai: string | null;
  competitor_mentioned: string | null;
  doctor: { full_name: string } | null;
  feedback_categories: { categories: { slug: string } | null }[];
};

export function filterObservations<T extends FilterableObservation>(
  observations: T[],
  search: string,
  category: string,
): T[] {
  const query = search.trim().toLocaleLowerCase("fr");
  return observations.filter((item) => {
    const text = `${item.raw_text_anonymized} ${item.product_label_ai ?? ""} ${item.competitor_mentioned ?? ""} ${item.doctor?.full_name ?? ""}`.toLocaleLowerCase("fr");
    const categories = item.feedback_categories.map((edge) => edge.categories?.slug);
    return (!query || text.includes(query)) && (!category || categories.includes(category));
  });
}
