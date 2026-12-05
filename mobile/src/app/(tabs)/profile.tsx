import { ProfileScreen } from "../../components/ProfileScreen";
import { useAuth } from "../../providers/AuthProvider";

export default function ProfileRoute() {
  const { session } = useAuth();
  return session ? <ProfileScreen session={session} /> : null;
}
