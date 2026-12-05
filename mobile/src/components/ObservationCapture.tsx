import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from "expo-audio";
import * as ImagePicker from "expo-image-picker";
import type { Doctor } from "../lib/api";
import { sendObservation } from "../lib/api";
import { colors, fonts, radii } from "../theme";

export function ObservationCapture({
  doctor,
  onSent,
}: {
  doctor: Doctor | null;
  onSent: () => void;
}) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function submit(files: { uri: string; name: string; type: string }[] = []) {
    setSending(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("text", text);
      if (doctor) formData.append("doctor_id", doctor.id);
      if (files.some((file) => !file.type.startsWith("audio/"))) {
        formData.append("photo_privacy_confirmed", "true");
      }
      for (const file of files) {
        const fileResponse = await fetch(file.uri);
        if (!fileResponse.ok) throw new Error("Lecture du fichier média impossible.");
        const blob = await fileResponse.blob();
        formData.append(file.type.startsWith("audio/") ? "audio" : "images", blob, file.name);
      }
      await sendObservation(formData);
      setText("");
      onSent();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Envoi de l’observation impossible.");
    } finally {
      setSending(false);
    }
  }

  async function toggleRecording() {
    setError("");
    if (recording) {
      await recorder.stop();
      setRecording(false);
      if (!recorder.uri) {
        setError("L’enregistrement audio est indisponible.");
        return;
      }
      const name = recorder.uri.toLowerCase().endsWith(".webm") ? "observation.webm" : "observation.m4a";
      const type = name.endsWith(".webm") ? "audio/webm" : "audio/mp4";
      await submit([{ uri: recorder.uri, name, type }]);
      return;
    }
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      setError("Autorisez le microphone pour enregistrer une observation.");
      return;
    }
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
    } catch (recordError) {
      setError(recordError instanceof Error ? recordError.message : "Démarrage du microphone impossible.");
    }
  }

  async function takePhoto() {
    setError("");
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError("Autorisez l’appareil photo pour joindre un document.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.8,
      allowsEditing: false,
    });
    if (result.canceled) return;
    const photo = result.assets[0];
    if (!photo) return;
    if (photo.fileSize && photo.fileSize > 950_000) {
      Alert.alert("Photo trop volumineuse", "Choisissez une image de moins de 950 Ko.");
      return;
    }
    const image = {
      uri: photo.uri,
      name: photo.fileName ?? `document-${Date.now()}.jpg`,
      type: photo.mimeType ?? "image/jpeg",
    };
    Alert.alert(
      "Confirmer avant l’envoi",
      "Confirmez que la photo ne montre aucun patient, ordonnance nominative, écran ou autre donnée identifiable. Les médias sont conservés dans un espace privé selon la durée configurée.",
      [
        { text: "Annuler", style: "cancel" },
        { text: "Confirmer et envoyer", onPress: () => void submit([image]) },
      ],
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Nouvelle observation</Text>
      {doctor ? <Text style={styles.doctor}>Pour {doctor.full_name} · {doctor.specialty}</Text> : null}
      <Text style={styles.warning}>Ne photographiez jamais un patient, une ordonnance nominative ou une donnée permettant de l’identifier.</Text>
      <TextInput
        editable={!sending && !recording}
        multiline
        onChangeText={setText}
        placeholder="Saisissez une observation terrain…"
        placeholderTextColor="#7486A4"
        style={styles.input}
        textAlignVertical="top"
        value={text}
      />
      <View style={styles.actions}>
        <Pressable disabled={sending} onPress={() => void takePhoto()} style={styles.secondary}>
          <Text style={styles.secondaryText}>Ajouter une photo</Text>
        </Pressable>
        <Pressable
          disabled={sending}
          onPress={() => void toggleRecording()}
          style={[styles.secondary, recording && styles.recording]}
        >
          <Text style={[styles.secondaryText, recording && styles.recordingText]}>
            {recording ? "Arrêter et envoyer" : "Note vocale"}
          </Text>
        </Pressable>
      </View>
      <Pressable
        disabled={sending || recording || !text.trim()}
        onPress={() => void submit()}
        style={[styles.send, (sending || recording || !text.trim()) && styles.disabled]}
      >
        <Text style={styles.sendText}>{sending ? "Envoi…" : "Envoyer l’observation"}</Text>
      </Pressable>
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 17, borderWidth: 1, borderColor: colors.border, borderRadius: radii.card, backgroundColor: colors.surface },
  heading: { color: colors.text, fontSize: 19, fontWeight: "700", fontFamily: fonts.body },
  doctor: { marginTop: 5, color: colors.night, fontSize: 13, fontWeight: "700", fontFamily: fonts.body },
  warning: { marginTop: 12, padding: 10, borderRadius: 11, backgroundColor: "#FFF5E7", color: "#74501F", fontSize: 12, lineHeight: 17, fontFamily: fonts.body },
  input: { minHeight: 106, marginTop: 12, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: radii.control, color: colors.text, backgroundColor: colors.canvas, fontSize: 14, fontFamily: fonts.body },
  actions: { flexDirection: "row", gap: 8, marginTop: 11 },
  secondary: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, borderWidth: 1, borderColor: colors.border, borderRadius: radii.control, backgroundColor: colors.surface },
  secondaryText: { color: colors.night, fontSize: 12, fontWeight: "700", fontFamily: fonts.body },
  recording: { borderColor: colors.critical, backgroundColor: "#FFF0F0" },
  recordingText: { color: colors.critical },
  send: { minHeight: 48, alignItems: "center", justifyContent: "center", marginTop: 10, borderRadius: radii.control, backgroundColor: colors.night },
  sendText: { color: colors.surface, fontSize: 14, fontWeight: "700", fontFamily: fonts.body },
  disabled: { opacity: 0.45 },
  error: { marginTop: 10, color: colors.critical, fontSize: 12, lineHeight: 18, fontFamily: fonts.body },
});
