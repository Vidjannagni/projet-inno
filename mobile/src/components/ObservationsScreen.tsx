import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { Doctor, MsrSummary, Observation } from "../lib/api";
import { ObservationCard } from "./ObservationCard";
import { ObservationCapture } from "./ObservationCapture";
import { colors, fonts, radii } from "../theme";

export function ObservationsScreen({
  firstName,
  summary,
  observations,
  doctor,
  demo,
  readOnly = false,
  onSent,
}: {
  firstName: string;
  summary: MsrSummary | null;
  observations: Observation[];
  doctor: Doctor | null;
  demo: boolean;
  readOnly?: boolean;
  onSent: () => void;
}) {
  const counts = summary?.categories;
  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <View style={styles.kickerRow}>
          <Text style={styles.kicker}>PHARMARADAR · SOTHEMA</Text>
          {demo ? <Text style={styles.demoBadge}>Démo</Text> : null}
        </View>
        <Text style={styles.title}>Bonjour {firstName}</Text>
        <Text style={styles.subtitle}>Votre veille terrain, simplement.</Text>
      </View>
      <View style={styles.stat}>
        <Text style={styles.statValue}>{summary?.observation_count_30d ?? "—"}</Text>
        <Text style={styles.statLabel}>observations sur 30 jours</Text>
      </View>
      <View style={styles.categories}>
        <CategoryCard label="Concurrence" value={counts?.concurrence} />
        <CategoryCard label="Visites médicales" value={counts?.visites_medicales} />
        <CategoryCard label="Produits Sothema" value={counts?.produits_sothema} />
      </View>
      {readOnly
        ? <Text style={styles.readOnly}>Mode Démo : la saisie et l’envoi sont désactivés.</Text>
        : <ObservationCapture doctor={doctor} onSent={onSent} />}
      <View style={styles.historyHeader}>
        <Text style={styles.sectionTitle}>Mes observations</Text>
        <Text style={styles.muted}>Récentes</Text>
      </View>
      {observations.length === 0
        ? <Text style={styles.empty}>Aucune observation pour le moment.</Text>
        : observations.slice(0, 30).map((observation) => <ObservationCard key={observation.id} observation={observation} />)}
    </ScrollView>
  );
}

function CategoryCard({ label, value }: { label: string; value?: number }) {
  return (
    <View style={styles.categoryCard}>
      <Text style={styles.categoryValue}>{value ?? "—"}</Text>
      <Text style={styles.categoryLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 17, paddingTop: 20, paddingBottom: 28, gap: 15 },
  header: { paddingBottom: 3 },
  kickerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  kicker: { color: colors.bright, fontSize: 10, fontWeight: "800", letterSpacing: 1.2, fontFamily: fonts.body },
  demoBadge: { overflow: "hidden", paddingHorizontal: 7, paddingVertical: 3, borderRadius: 9, color: colors.surface, backgroundColor: colors.night, fontSize: 10, fontWeight: "700", fontFamily: fonts.body },
  title: { marginTop: 6, paddingLeft: 10, borderLeftWidth: 4, borderLeftColor: colors.bright, color: colors.night, fontSize: 28, fontWeight: "700", fontFamily: fonts.heading, fontStyle: "italic" },
  subtitle: { marginTop: 4, color: "#526786", fontSize: 13, fontFamily: fonts.body },
  stat: { flexDirection: "row", alignItems: "baseline", gap: 8, padding: 16, borderRadius: radii.card, backgroundColor: colors.night },
  statValue: { color: colors.surface, fontSize: 32, fontWeight: "800", fontFamily: fonts.body },
  statLabel: { color: "#DBEAFD", fontSize: 13, fontFamily: fonts.body },
  categories: { flexDirection: "row", gap: 8 },
  categoryCard: { flex: 1, minHeight: 77, justifyContent: "center", padding: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 15, backgroundColor: colors.surface },
  categoryValue: { color: colors.night, fontSize: 20, fontWeight: "800", fontFamily: fonts.body },
  categoryLabel: { marginTop: 3, color: "#536987", fontSize: 10, lineHeight: 14, fontFamily: fonts.body },
  historyHeader: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: 3 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: "700", fontFamily: fonts.body },
  muted: { color: "#6E7F99", fontSize: 12, fontFamily: fonts.body },
  empty: { padding: 23, borderWidth: 1, borderStyle: "dashed", borderColor: colors.border, borderRadius: radii.card, color: "#5D6E8B", backgroundColor: colors.surface, textAlign: "center", fontSize: 13, fontFamily: fonts.body },
  readOnly: { padding: 14, borderRadius: radii.card, color: colors.night, backgroundColor: colors.pale, textAlign: "center", fontSize: 13, fontFamily: fonts.body },
});
