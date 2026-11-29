"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { fr } from "@/lib/i18n";

const MAX_RECORDING_SECONDS = 90;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const AUDIO_MIME_TYPE = "audio/webm;codecs=opus";

export function FeedbackCapture({
  hasPendingFeedback,
  doctorId,
}: {
  hasPendingFeedback: boolean;
  doctorId?: string;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const audioChunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const starting = useRef(false);
  const recordingTimeout = useRef<number | null>(null);
  const maxDurationReached = useRef(false);
  const recordingStartedAt = useRef<number | null>(null);
  const recordingFailed = useRef(false);

  useEffect(
    () => () => {
      if (recordingTimeout.current !== null) {
        window.clearTimeout(recordingTimeout.current);
      }
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  useEffect(() => {
    if (message !== fr.app.sent) return;
    const timeout = window.setTimeout(() => setMessage(""), 3000);
    return () => window.clearTimeout(timeout);
  }, [message]);

  useEffect(() => {
    if (!hasPendingFeedback) return;
    const interval = window.setInterval(() => router.refresh(), 2500);
    return () => window.clearInterval(interval);
  }, [hasPendingFeedback, router]);

  async function send(
    formData: FormData,
    clearText: boolean,
    initialMessage = "",
  ) {
    if (doctorId) formData.set("doctor_id", doctorId);
    setSubmitting(true);
    setMessage(initialMessage);
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setMessage(result.error ?? fr.errors.generic);
        return;
      }

      if (clearText) setText("");
      setMessage(fr.app.sent);
      router.refresh();
    } catch (error) {
      console.error("Envoi du retour impossible.", error);
      setMessage(fr.errors.generic);
    } finally {
      setSubmitting(false);
    }
  }

  async function sendText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set("text", text);
    await send(formData, true);
  }

  async function startRecording() {
    if (starting.current) return;
    if (!navigator.mediaDevices?.getUserMedia || !("MediaRecorder" in window)) {
      setMessage(fr.errors.microphone);
      return;
    }

    starting.current = true;
    try {
      const currentStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = currentStream;
      if (!MediaRecorder.isTypeSupported(AUDIO_MIME_TYPE)) {
        currentStream.getTracks().forEach((track) => track.stop());
        stream.current = null;
        setMessage(fr.errors.audioUnsupported);
        return;
      }
      maxDurationReached.current = false;
      recordingFailed.current = false;
      const mediaRecorder = new MediaRecorder(currentStream, {
        mimeType: AUDIO_MIME_TYPE,
        audioBitsPerSecond: 32_000,
      });
      audioChunks.current = [];
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunks.current.push(event.data);
      };
      mediaRecorder.onerror = (event) => {
        console.error("Erreur pendant l’enregistrement.", event);
        recordingFailed.current = true;
        setMessage(fr.errors.microphone);
        setRecording(false);
        if (recordingTimeout.current !== null) {
          window.clearTimeout(recordingTimeout.current);
          recordingTimeout.current = null;
        }
        stream.current?.getTracks().forEach((track) => track.stop());
      };
      mediaRecorder.onstop = () => {
        if (recordingTimeout.current !== null) {
          window.clearTimeout(recordingTimeout.current);
          recordingTimeout.current = null;
        }
        stream.current?.getTracks().forEach((track) => track.stop());
        stream.current = null;
        recorder.current = null;
        setRecording(false);
        const duration = recordingStartedAt.current === null
          ? null
          : Math.min(
              MAX_RECORDING_SECONDS,
              Math.round((Date.now() - recordingStartedAt.current) / 1000),
            );
        recordingStartedAt.current = null;
        if (recordingFailed.current) return;
        const audio = new File(audioChunks.current, "retour.webm", {
          type: AUDIO_MIME_TYPE,
        });
        if (audio.size > MAX_AUDIO_BYTES) {
          setMessage(fr.errors.audioTooLarge);
          return;
        }
        const formData = new FormData();
        formData.set("audio", audio);
        if (duration !== null) formData.set("duration_s", String(duration));
        if (doctorId) formData.set("doctor_id", doctorId);
        void send(
          formData,
          false,
          maxDurationReached.current ? fr.app.recordingLimitReached : "",
        );
      };

      recorder.current = mediaRecorder;
      mediaRecorder.start();
      recordingStartedAt.current = Date.now();
      setMessage("");
      setRecording(true);
      recordingTimeout.current = window.setTimeout(() => {
        if (recorder.current?.state === "recording") {
          maxDurationReached.current = true;
          setMessage(fr.app.recordingLimitReached);
          recorder.current.stop();
        }
      }, MAX_RECORDING_SECONDS * 1000);
    } catch (error) {
      stream.current?.getTracks().forEach((track) => track.stop());
      stream.current = null;
      console.error("Démarrage de l’enregistrement impossible.", error);
      setMessage(fr.errors.microphone);
    } finally {
      starting.current = false;
    }
  }

  function toggleRecording() {
    if (recording) {
      const currentRecorder = recorder.current;
      setRecording(false);
      if (currentRecorder?.state === "recording") currentRecorder.stop();
      return;
    }
    void startRecording();
  }

  return (
    <section className="flex flex-col items-center">
      <button
        aria-label={recording ? fr.app.stopAndSend : fr.app.record}
        className={`flex h-40 w-40 touch-manipulation items-center justify-center rounded-full text-base font-semibold text-white shadow-lg transition active:scale-95 disabled:cursor-wait disabled:opacity-60 ${
          recording ? "animate-pulse bg-rose-700" : "bg-teal-800 hover:bg-teal-900"
        }`}
        disabled={submitting}
        onClick={toggleRecording}
        type="button"
      >
        {recording ? fr.app.stopAndSend : fr.app.record}
      </button>
      <form className="mt-7 w-full" onSubmit={sendText}>
        <label className="sr-only" htmlFor="feedback-text">
          {fr.app.textPlaceholder}
        </label>
        <textarea
          className="min-h-32 w-full resize-y rounded-2xl border border-slate-300 bg-white p-4 text-base leading-relaxed outline-none placeholder:text-slate-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20"
          id="feedback-text"
          onChange={(event) => setText(event.target.value)}
          placeholder={fr.app.textPlaceholder}
          value={text}
        />
        <button
          className="mt-3 min-h-14 w-full touch-manipulation rounded-2xl bg-slate-900 px-5 text-base font-semibold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60"
          disabled={submitting || recording}
          type="submit"
        >
          {submitting ? fr.app.sending : fr.app.send}
        </button>
      </form>
      <p aria-live="polite" className="mt-4 min-h-6 text-center text-sm text-slate-600">
        {message}
      </p>
    </section>
  );
}
