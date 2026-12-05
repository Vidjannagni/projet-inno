import { useRouter } from "expo-router";
import { DoctorsScreen } from "../../components/DoctorsScreen";
import { useAuth } from "../../providers/AuthProvider";

export default function DoctorsRoute() {
  const router = useRouter();
  const { doctors, observations, setSelectedDoctor } = useAuth();
  return <DoctorsScreen doctors={doctors} observations={observations} onNewObservation={(doctor) => {
    setSelectedDoctor(doctor);
    router.replace("/(tabs)");
  }} />;
}
