import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "../providers/AuthProvider";
import { colors } from "../theme";

export default function IndexRoute() {
  const { session, loading, biometricReady, accessChecked, locked, restricted } = useAuth();
  if (process.env.EXPO_PUBLIC_DEMO_MODE === "true") return <Redirect href="/(tabs)" />;
  if (loading || !biometricReady || (session && !accessChecked && !restricted)) {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.canvas }}><ActivityIndicator color={colors.bright} /></View>;
  }
  if (locked || restricted) return <View style={{ flex: 1, backgroundColor: colors.canvas }} />;
  return <Redirect href={session ? "/(tabs)" : "/login"} />;
}
