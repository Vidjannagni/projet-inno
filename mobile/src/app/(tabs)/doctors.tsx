import { useRouter } from "expo-router";
import { DoctorsScreen } from "../../components/DoctorsScreen";
import { useAuth } from "../../providers/AuthProvider";
import { demoDoctors, demoObservations } from "../../demo-data";

export default function DoctorsRoute() {
  const router = useRouter();
  const { doctors, observations, setSelectedDoctor } = useAuth();
  const demoMode = process.env.EXPO_PUBLIC_DEMO_MODE === "true";
  return <DoctorsScreen doctors={demoMode ? demoDoctors : doctors} observations={demoMode ? demoObservations : observations} readOnly={demoMode} onNewObservation={(doctor) => {
    setSelectedDoctor(doctor);
    router.replace("/(tabs)");
  }} />;
}
