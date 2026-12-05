import { Tabs } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useAuth } from "../../providers/AuthProvider";
import { colors } from "../../theme";

export default function TabLayout() {
  const { error } = useAuth();
  return (
    <View style={styles.container}>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.night,
          tabBarInactiveTintColor: "#657898",
          tabBarStyle: {
            height: 67,
            paddingTop: 7,
            paddingBottom: 8,
            borderTopColor: colors.border,
            backgroundColor: colors.surface,
          },
          tabBarLabelStyle: { fontSize: 12, fontWeight: "600" },
        }}
      >
        <Tabs.Screen name="index" options={{ title: "Observations", tabBarLabel: "Observations" }} />
        <Tabs.Screen name="doctors" options={{ title: "Médecins", tabBarLabel: "Médecins" }} />
        <Tabs.Screen name="profile" options={{ title: "Profil", tabBarLabel: "Profil" }} />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  error: { paddingHorizontal: 15, paddingVertical: 9, backgroundColor: "#FFF0F0", color: colors.critical, fontSize: 12, lineHeight: 17 },
});
