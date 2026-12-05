import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { isSupabaseConfigured, getSupabaseClient } from "../lib/supabase";
import { colors, fonts, radii } from "../theme";

export function SignInScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn() {
    setBusy(true);
    setError("");
    try {
      const { error: signInError } = await getSupabaseClient().auth.signInWithPassword({ email, password });
      if (signInError) throw signInError;
      router.replace("/(tabs)");
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : "Connexion impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.page}>
      <View style={styles.brand}>
        <Text style={styles.brandName}>PharmaRadar</Text>
        <Text style={styles.brandSub}>Sothema · Observations terrain</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.title}>Connexion délégué</Text>
        <Text style={styles.hint}>Utilisez vos identifiants professionnels.</Text>
        {!isSupabaseConfigured() && (
          <Text style={styles.error}>Configuration manquante : renseignez les variables Supabase EXPO_PUBLIC dans mobile/.env.</Text>
        )}
        <Text style={styles.label}>Adresse e-mail</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          onChangeText={setEmail}
          placeholder="nom@exemple.ma"
          placeholderTextColor="#7083A8"
          style={styles.input}
          value={email}
        />
        <Text style={styles.label}>Mot de passe</Text>
        <TextInput
          autoComplete="password"
          onChangeText={setPassword}
          onSubmitEditing={() => void signIn()}
          placeholder="Mot de passe"
          placeholderTextColor="#7083A8"
          secureTextEntry
          style={styles.input}
          value={password}
        />
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={busy || !isSupabaseConfigured() || !email || !password}
          onPress={() => void signIn()}
          style={({ pressed }) => [styles.button, pressed && styles.pressed, (busy || !email || !password) && styles.disabled]}
        >
          {busy ? <ActivityIndicator color={colors.surface} /> : <Text style={styles.buttonText}>Se connecter</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: "center", padding: 22, backgroundColor: colors.canvas },
  brand: { marginBottom: 24, alignItems: "center" },
  brandName: { color: colors.night, fontSize: 28, fontWeight: "800", letterSpacing: 0.2, fontFamily: fonts.body },
  brandSub: { color: colors.text, marginTop: 5, fontSize: 13, fontFamily: fonts.body },
  card: { padding: 22, borderRadius: radii.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 22, fontWeight: "700", fontFamily: fonts.heading, fontStyle: "italic" },
  hint: { marginTop: 6, marginBottom: 22, color: "#526786", fontSize: 14, fontFamily: fonts.body },
  label: { marginBottom: 7, color: colors.text, fontSize: 13, fontWeight: "700", fontFamily: fonts.body },
  input: { height: 50, marginBottom: 16, paddingHorizontal: 14, borderRadius: radii.control, borderWidth: 1, borderColor: colors.border, color: colors.text, backgroundColor: colors.canvas, fontSize: 16, fontFamily: fonts.body },
  button: { minHeight: 52, alignItems: "center", justifyContent: "center", borderRadius: radii.control, backgroundColor: colors.night },
  buttonText: { color: colors.surface, fontSize: 15, fontWeight: "700", fontFamily: fonts.body },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.48 },
  error: { marginBottom: 12, color: colors.critical, fontSize: 13, lineHeight: 19, fontFamily: fonts.body },
});
