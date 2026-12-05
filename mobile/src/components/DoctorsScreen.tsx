import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { Doctor, Observation } from "../lib/api";
import { ObservationCard } from "./ObservationCard";
import { colors, fonts, radii } from "../theme";

export function DoctorsScreen({
  doctors,
  observations,
  readOnly = false,
  onNewObservation,
}: {
  doctors: Doctor[];
  observations: Observation[];
  readOnly?: boolean;
  onNewObservation: (doctor: Doctor) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Doctor | null>(null);
  const filtered = useMemo(() => doctors.filter((doctor) =>
    `${doctor.full_name} ${doctor.specialty} ${doctor.city ?? ""}`.toLocaleLowerCase("fr").includes(query.toLocaleLowerCase("fr")),
  ), [doctors, query]);
  const history = observations.filter((item) => item.doctor_id === selected?.id);

  if (selected) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => setSelected(null)}><Text style={styles.back}>‹ Mes médecins</Text></Pressable>
        <Text style={styles.title}>{selected.full_name}</Text>
        <Text style={styles.subtitle}>{selected.specialty}{selected.city ? ` · ${selected.city}` : ""}</Text>
        {!readOnly ? <Pressable onPress={() => onNewObservation(selected)} style={styles.button}>
          <Text style={styles.buttonText}>Nouvelle observation pour ce médecin</Text>
        </Pressable> : null}
        <Text style={styles.section}>Historique</Text>
        {history.length
          ? history.map((observation) => <ObservationCard key={observation.id} observation={observation} />)
          : <Text style={styles.empty}>Aucune observation associée à ce médecin.</Text>}
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.title}>Mes médecins</Text>
      <Text style={styles.subtitle}>Votre portefeuille et les observations associées.</Text>
      <TextInput onChangeText={setQuery} placeholder="Rechercher un médecin" placeholderTextColor="#7486A4" style={styles.search} value={query} />
      {filtered.length === 0
        ? <Text style={styles.empty}>Aucun médecin dans votre portefeuille.</Text>
        : filtered.map((doctor) => (
          <Pressable key={doctor.id} onPress={() => setSelected(doctor)} style={styles.doctorCard}>
            <View style={styles.initial}><Text style={styles.initialText}>{doctor.full_name.slice(0, 1).toLocaleUpperCase("fr")}</Text></View>
            <View style={styles.doctorInfo}>
              <Text style={styles.doctorName}>{doctor.full_name}</Text>
              <Text style={styles.subtitle}>{doctor.specialty}{doctor.city ? ` · ${doctor.city}` : ""}</Text>
              <Text style={styles.count}>{observations.filter((item) => item.doctor_id === doctor.id).length} observation(s)</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 17, paddingTop: 22, paddingBottom: 30, gap: 12 },
  title: { paddingLeft: 10, borderLeftWidth: 4, borderLeftColor: colors.bright, color: colors.night, fontSize: 26, fontWeight: "700", fontFamily: fonts.heading, fontStyle: "italic" },
  subtitle: { color: "#586C8B", fontSize: 13, lineHeight: 19, fontFamily: fonts.body },
  search: { height: 48, marginVertical: 5, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.border, borderRadius: radii.control, color: colors.text, backgroundColor: colors.surface, fontFamily: fonts.body },
  doctorCard: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderWidth: 1, borderColor: colors.border, borderRadius: radii.card, backgroundColor: colors.surface },
  initial: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: colors.pale },
  initialText: { color: colors.night, fontSize: 16, fontWeight: "800", fontFamily: fonts.body },
  doctorInfo: { flex: 1 },
  doctorName: { color: colors.text, fontSize: 15, fontWeight: "700", fontFamily: fonts.body },
  count: { marginTop: 5, color: colors.bright, fontSize: 11, fontWeight: "700", fontFamily: fonts.body },
  chevron: { color: colors.bright, fontSize: 25 },
  back: { color: colors.bright, fontSize: 14, fontWeight: "700", fontFamily: fonts.body },
  button: { minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: radii.control, backgroundColor: colors.night },
  buttonText: { color: colors.surface, fontWeight: "700", fontSize: 13, textAlign: "center", fontFamily: fonts.body },
  section: { marginTop: 12, color: colors.text, fontSize: 17, fontWeight: "700", fontFamily: fonts.body },
  empty: { padding: 22, borderWidth: 1, borderStyle: "dashed", borderColor: colors.border, borderRadius: radii.card, color: "#5D6E8B", backgroundColor: colors.surface, textAlign: "center", fontSize: 13, fontFamily: fonts.body },
});
