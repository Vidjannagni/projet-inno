import { useEffect, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseClient } from "../lib/supabase";
import { colors, fonts, radii } from "../theme";

const BIOMETRIC_KEY = "pharmaradar.biometric.enabled";

export function ProfileScreen({ session }: { session: Session }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    void SecureStore.getItemAsync(BIOMETRIC_KEY).then((value) => setEnabled(value === "true"));
  }, []);

  async function toggleBiometrics() {
    setMessage("");
    if (enabled) {
      await SecureStore.deleteItemAsync(BIOMETRIC_KEY);
      setEnabled(false);
      return;
    }
    setBusy(true);
    try {
      const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
      if (Platform.OS === "ios" && types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
        setMessage("Dans Expo Go, Face ID iOS ne peut pas être testé. Un development build est nécessaire.");
        return;
      }
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!enrolled) {
        setMessage("Aucune biométrie n’est configurée sur cet appareil.");
        return;
      }
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: "Confirmer votre identité",
        cancelLabel: "Annuler",
        disableDeviceFallback: true,
      });
      if (!result.success) {
        setMessage("Vérification biométrique annulée ou échouée.");
        return;
      }
      await SecureStore.setItemAsync(BIOMETRIC_KEY, "true");
      setEnabled(true);
      setMessage("Vérification biométrique activée sur cet appareil.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Biométrie indisponible.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const { error } = await getSupabaseClient().auth.signOut();
    if (error) Alert.alert("Déconnexion impossible", error.message);
  }

  return (
    <View style={styles.content}>
      <Text style={styles.title}>Profil</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Compte connecté</Text>
        <Text style={styles.email}>{session.user.email ?? "Compte PharmaRadar"}</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.label}>Vérification biométrique</Text>
        <Text style={styles.copy}>Optionnelle, effectuée uniquement par le système de votre appareil. Aucune image du visage n’est envoyée ni stockée par PharmaRadar.</Text>
        <Pressable disabled={busy} onPress={() => void toggleBiometrics()} style={styles.button}>
          <Text style={styles.buttonText}>{busy ? "Vérification…" : enabled ? "Désactiver la biométrie" : "Activer la biométrie"}</Text>
        </Pressable>
        {message ? <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text> : null}
      </View>
      <Pressable onPress={() => void signOut()} style={styles.signOut}>
        <Text style={styles.signOutText}>Se déconnecter</Text>
      </Pressable>
    </View>
  );
}

export function DemoProfileScreen() {
  return (
    <View style={styles.content}>
      <Text style={styles.title}>Profil Démo</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Mode public en lecture seule</Text>
        <Text style={styles.copy}>Aucune session Supabase n’est ouverte. Les exemples affichés sont fictifs et aucune observation ne peut être envoyée.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, padding: 17, paddingTop: 22, gap: 13 },
  title: { paddingLeft: 10, borderLeftWidth: 4, borderLeftColor: colors.bright, color: colors.night, fontSize: 26, fontWeight: "700", fontFamily: fonts.heading, fontStyle: "italic" },
  card: { padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radii.card, backgroundColor: colors.surface },
  label: { color: colors.text, fontSize: 14, fontWeight: "700", fontFamily: fonts.body },
  email: { marginTop: 6, color: "#586C8B", fontSize: 14, fontFamily: fonts.body },
  copy: { marginTop: 7, color: "#586C8B", fontSize: 12, lineHeight: 18, fontFamily: fonts.body },
  button: { alignItems: "center", justifyContent: "center", minHeight: 44, marginTop: 14, borderRadius: radii.control, backgroundColor: colors.pale },
  buttonText: { color: colors.night, fontWeight: "700", fontSize: 13, fontFamily: fonts.body },
  message: { marginTop: 10, color: colors.text, fontSize: 12, lineHeight: 18, fontFamily: fonts.body },
  signOut: { minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 5, borderWidth: 1, borderColor: colors.border, borderRadius: radii.control, backgroundColor: colors.surface },
  signOutText: { color: colors.critical, fontSize: 14, fontWeight: "700", fontFamily: fonts.body },
});
