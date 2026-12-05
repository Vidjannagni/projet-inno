import { useFonts } from "expo-font";
import { Redirect, Stack, useRouter } from "expo-router";
import { ActivityIndicator, Alert, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { AuthProvider, useAuth } from "../providers/AuthProvider";
import { colors, fontAssets, radii } from "../theme";
import { getSupabaseClient } from "../lib/supabase";

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  return (
    <AuthProvider>
      {fontsLoaded || fontError ? <AuthGate /> : <View style={styles.loading}><ActivityIndicator color={colors.bright} /></View>}
    </AuthProvider>
  );
}

function AuthGate() {
  const router = useRouter();
  const { session, loading, biometricReady, accessChecked, locked, restricted, error, verifyBiometrics } = useAuth();
  if (process.env.EXPO_PUBLIC_DEMO_MODE === "true") return <><StatusBar style="dark" /><Stack screenOptions={{ headerShown: false }} /></>;
  if (loading) return <Loading label="Chargement de la session…" />;
  if (!session) return <Redirect href="/login" />;
  if (!biometricReady) return <Loading label="Vérification de l’appareil…" />;
  if (!accessChecked && !restricted) return <Loading label="Vérification de votre accès…" />;
  if (locked) {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar style="dark" />
        <Text style={styles.brand}>PharmaRadar</Text>
        <Text style={styles.message}>{error || "Vérification biométrique requise."}</Text>
        <Pressable onPress={() => void verifyBiometrics()} style={styles.button}><Text style={styles.buttonText}>Réessayer</Text></Pressable>
        <Pressable onPress={() => {
          void getSupabaseClient().auth.signOut().then(({ error: signOutError }) => {
            if (signOutError) Alert.alert("Déconnexion impossible", signOutError.message);
            else void router.replace("/login");
          });
        }} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Se déconnecter</Text></Pressable>
      </SafeAreaView>
    );
  }
  if (restricted) {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar style="dark" />
        <Text style={styles.brand}>PharmaRadar</Text>
        <Text style={styles.message}>{error}</Text>
        <Pressable onPress={() => {
          void getSupabaseClient().auth.signOut().then(({ error: signOutError }) => {
            if (signOutError) Alert.alert("Déconnexion impossible", signOutError.message);
            else void router.replace("/login");
          });
        }} style={styles.button}><Text style={styles.buttonText}>Se déconnecter</Text></Pressable>
      </SafeAreaView>
    );
  }
  return <><StatusBar style="dark" /><Stack screenOptions={{ headerShown: false }} /></>;
}

function Loading({ label }: { label: string }) {
  return <View style={styles.loading}><ActivityIndicator color={colors.bright} /><Text style={styles.message}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: colors.canvas },
  screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: 26, backgroundColor: colors.canvas },
  brand: { color: colors.night, fontSize: 28, fontWeight: "800" },
  message: { marginTop: 16, color: colors.text, fontSize: 14, lineHeight: 21, textAlign: "center" },
  button: { minWidth: 150, minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 20, borderRadius: radii.control, backgroundColor: colors.night },
  buttonText: { color: colors.surface, fontWeight: "700" },
  secondaryButton: { minWidth: 150, minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: 10 },
  secondaryButtonText: { color: colors.night, fontWeight: "700" },
});
