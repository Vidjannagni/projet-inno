import { DemoProfileScreen, ProfileScreen } from "../../components/ProfileScreen";
import { useAuth } from "../../providers/AuthProvider";

export default function ProfileRoute() {
  const { session } = useAuth();
  if (process.env.EXPO_PUBLIC_DEMO_MODE === "true") return <DemoProfileScreen />;
  return session ? <ProfileScreen session={session} /> : null;
}
