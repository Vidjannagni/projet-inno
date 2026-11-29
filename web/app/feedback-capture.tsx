"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { fr } from "@/lib/i18n";

export function FeedbackCapture() {
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const recorder = useRef<MediaRecorder | null>(null);
  const audioChunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const starting = useRef(false);

  useEffect(
    () => () => {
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

  async function send(formData: FormData, clearText: boolean) {
    setSubmitting(true);
    setMessage("");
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
      const preferredType = [
        "audio/webm;codecs=opus",
        "audio/mp4",
        "audio/webm",
      ].find((type) => MediaRecorder.isTypeSupported(type));
      const mediaRecorder = new MediaRecorder(
        currentStream,
        preferredType ? { mimeType: preferredType } : undefined,
      );
      audioChunks.current = [];
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunks.current.push(event.data);
      };
      mediaRecorder.onerror = (event) => {
        console.error("Erreur pendant l’enregistrement.", event);
        setMessage(fr.errors.microphone);
        setRecording(false);
        stream.current?.getTracks().forEach((track) => track.stop());
      };
      mediaRecorder.onstop = () => {
        stream.current?.getTracks().forEach((track) => track.stop());
        stream.current = null;
        recorder.current = null;
        setRecording(false);
        const audio = new File(
          audioChunks.current,
          preferredType?.includes("mp4") ? "retour.mp4" : "retour.webm",
          { type: mediaRecorder.mimeType || preferredType || "audio/webm" },
        );
        if (audio.size === 0) {
          setMessage(fr.errors.empty);
          return;
        }
        const formData = new FormData();
        formData.set("audio", audio);
        void send(formData, false);
      };

      recorder.current = mediaRecorder;
      mediaRecorder.start();
      setMessage("");
      setRecording(true);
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
