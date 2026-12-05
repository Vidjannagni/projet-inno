import { StyleSheet, Text, View } from "react-native";
import type { Observation } from "../lib/api";
import { colors, fonts, radii } from "../theme";

export function ObservationCard({ observation }: { observation: Observation }) {
  const categories = observation.feedback_categories
    .map((edge) => edge.categories?.label_fr)
    .filter((label): label is string => Boolean(label));
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.date}>{new Date(observation.created_at).toLocaleDateString("fr-FR")}</Text>
        <Text style={[styles.status, observation.processing_status === "completed" ? styles.complete : styles.pending]}>
          {observation.processing_status === "completed" ? "Traitée" : "En cours"}
        </Text>
      </View>
      {observation.doctor ? <Text style={styles.doctor}>{observation.doctor.full_name}</Text> : null}
      <Text style={styles.title}>{observation.product_label_ai ?? "Observation terrain"}</Text>
      <Text numberOfLines={3} style={styles.body}>
        {observation.objection_or_need ?? observation.raw_text_anonymized ?? "Traitement en cours…"}
      </Text>
      {categories.length ? (
        <View style={styles.tags}>
          {categories.map((category) => <Text key={category} style={styles.tag}>{category}</Text>)}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 15, marginBottom: 11, borderWidth: 1, borderColor: colors.border, borderRadius: radii.card, backgroundColor: colors.surface },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  date: { color: "#657898", fontSize: 12, fontFamily: fonts.body },
  status: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 20, fontSize: 11, fontWeight: "700", fontFamily: fonts.body },
  complete: { color: colors.opportunity, backgroundColor: "#E6F5EB" },
  pending: { color: colors.high, backgroundColor: "#FFF1D8" },
  doctor: { marginTop: 12, color: colors.night, fontSize: 12, fontWeight: "700", fontFamily: fonts.body },
  title: { marginTop: 9, color: colors.text, fontSize: 16, fontWeight: "700", fontFamily: fonts.heading, fontStyle: "italic" },
  body: { marginTop: 5, color: "#34496D", fontSize: 13, lineHeight: 19, fontFamily: fonts.body },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  tag: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20, color: colors.night, backgroundColor: colors.pale, fontSize: 11, fontWeight: "600", fontFamily: fonts.body },
});
