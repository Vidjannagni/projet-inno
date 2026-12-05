import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import type { Session } from "@supabase/supabase-js";
import { apiRequest, loadMsrData, type Doctor, type MsrSummary, type Observation } from "../lib/api";
import { getSupabaseClient, isSupabaseConfigured } from "../lib/supabase";

const BIOMETRIC_KEY = "pharmaradar.biometric.enabled";
const DEMO_MODE = process.env.EXPO_PUBLIC_DEMO_MODE === "true";

type AuthState = {
  session: Session | null;
  loading: boolean;
  biometricReady: boolean;
  accessChecked: boolean;
  locked: boolean;
  restricted: boolean;
  error: string;
  summary: MsrSummary | null;
  doctors: Doctor[];
  observations: Observation[];
  selectedDoctor: Doctor | null;
  setSelectedDoctor: (doctor: Doctor | null) => void;
  refresh: () => Promise<void>;
  verifyBiometrics: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(() => isSupabaseConfigured() && !DEMO_MODE);
  const [biometricReady, setBiometricReady] = useState(() => !isSupabaseConfigured() || DEMO_MODE);
  const [accessChecked, setAccessChecked] = useState(false);
  const [locked, setLocked] = useState(false);
  const [restricted, setRestricted] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<MsrSummary | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<Doctor | null>(null);
  const checkedSession = useRef<string | null>(null);

  useEffect(() => {
    if (DEMO_MODE || !isSupabaseConfigured()) {
      return;
    }
    let active = true;
    const client = getSupabaseClient();
    void client.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) setError("Impossible de restaurer la session. Reconnectez-vous.");
      setSession(data.session);
      if (!data.session) setBiometricReady(true);
      setLoading(false);
    });
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (checkedSession.current !== nextSession?.user.id) {
        checkedSession.current = nextSession ? checkedSession.current : null;
        setAccessChecked(false);
        setRestricted(false);
      }
      setSession(nextSession);
      setError("");
      if (!nextSession) {
        setBiometricReady(true);
        setSummary(null);
        setDoctors([]);
        setObservations([]);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const verifyBiometrics = useCallback(async () => {
    if (!session) return;
    setError("");
    setBiometricReady(false);
    setLocked(true);
    try {
      const enabled = await SecureStore.getItemAsync(BIOMETRIC_KEY);
      if (enabled !== "true") {
        setLocked(false);
        return;
      }
      const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
      if (Platform.OS === "ios" && types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
        await SecureStore.deleteItemAsync(BIOMETRIC_KEY);
        setLocked(false);
        setError("Face ID sur iOS nécessite un development build; la session reste protégée par mot de passe.");
        return;
      }
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: "Déverrouiller PharmaRadar",
        cancelLabel: "Annuler",
        disableDeviceFallback: true,
      });
      setLocked(!result.success);
      if (!result.success) setError("Vérification biométrique requise pour accéder à l’application.");
    } catch (biometricError) {
      setLocked(true);
      setError(biometricError instanceof Error ? biometricError.message : "Vérification biométrique impossible.");
    } finally {
      setBiometricReady(true);
    }
  }, [session]);

  useEffect(() => {
    if (!session || checkedSession.current === session.user.id) return;
    checkedSession.current = session.user.id;
    void verifyBiometrics();
  }, [session, verifyBiometrics]);

  useEffect(() => {
    if (!session || !biometricReady || locked || restricted || accessChecked) return;
    let active = true;
    void apiRequest<{ user: { role: string } }>("/api/me")
      .then(async ({ user }) => {
        if (!active) return;
        if (user.role !== "msr") {
          setRestricted(true);
          setError("Cette application est réservée aux délégués médicaux.");
          return;
        }
        setAccessChecked(true);
        try {
          const data = await loadMsrData();
          if (!active) return;
          setSummary(data.summary);
          setDoctors(data.doctors);
          setObservations(data.observations);
          setError("");
        } catch (loadError) {
          if (active) setError(loadError instanceof Error ? loadError.message : "Chargement impossible.");
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setRestricted(true);
          setError(loadError instanceof Error ? `Vérification du rôle impossible : ${loadError.message}` : "Vérification du rôle impossible.");
        }
      });
    return () => { active = false; };
  }, [session, biometricReady, locked, restricted, accessChecked]);

  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active" && session) void verifyBiometrics();
    });
    return () => listener.remove();
  }, [session, verifyBiometrics]);

  const refresh = useCallback(async () => {
    try {
      const data = await loadMsrData();
      setSummary(data.summary);
      setDoctors(data.doctors);
      setObservations(data.observations);
      setError("");
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "Actualisation impossible.");
    }
  }, []);

  return (
    <AuthContext.Provider value={{
      session, loading, biometricReady, accessChecked, locked, restricted, error,
      summary, doctors, observations, selectedDoctor, setSelectedDoctor,
      refresh, verifyBiometrics,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth doit être utilisé dans AuthProvider.");
  return value;
}
