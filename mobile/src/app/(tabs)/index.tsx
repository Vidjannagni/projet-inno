import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { ObservationsScreen } from "../../components/ObservationsScreen";
import { useAuth } from "../../providers/AuthProvider";
import { colors } from "../../theme";

export default function ObservationsRoute() {
  const { session, summary, observations, selectedDoctor, refresh, setSelectedDoctor, error } = useAuth();
  useFocusEffect(useCallback(() => {
    void refresh();
  }, [refresh]));
  if (!summary) {
    return <View style={styles.loading}><ActivityIndicator color={colors.bright} /><Text style={styles.error}>{error || "Chargement des observations…"}</Text></View>;
  }
  const fullName = session?.user.user_metadata.full_name;
  const firstName = typeof fullName === "string" ? fullName.trim().split(/\s+/u)[0] : session?.user.email?.split("@")[0] ?? "délégué";
  return <ObservationsScreen firstName={firstName} summary={summary} observations={observations} doctor={selectedDoctor} onSent={() => {
    setSelectedDoctor(null);
    void refresh();
  }} />;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: colors.canvas },
  error: { color: colors.text, fontSize: 13 },
});
