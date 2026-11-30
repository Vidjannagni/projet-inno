"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { fr } from "@/lib/i18n";

const MAX_RECORDING_SECONDS = 90;
const MAX_AUDIO_BYTES = 4 * 1024 * 1024;
const MAX_COMPRESSED_IMAGE_BYTES = 900_000;
const MAX_PHOTOS = 3;
const AUDIO_MIME_TYPE = "audio/webm;codecs=opus";
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

type PhotoDraft = {
  id: string;
  file: File;
  previewUrl: string;
};

export function FeedbackCapture({
  hasPendingFeedback,
  doctorId,
  doctorLabel,
}: {
  hasPendingFeedback: boolean;
  doctorId?: string;
  doctorLabel?: string;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [images, setImages] = useState<PhotoDraft[]>([]);
  const [audioDraft, setAudioDraft] = useState<File | null>(null);
  const [audioDurationDraft, setAudioDurationDraft] = useState<number | null>(null);
  const captureDraft = useRef({ text, images });
  const imageUrls = useRef<string[]>([]);
  const recorder = useRef<MediaRecorder | null>(null);
  const imageInput = useRef<HTMLInputElement | null>(null);
  const audioChunks = useRef<Blob[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const starting = useRef(false);
  const recordingTimeout = useRef<number | null>(null);
  const maxDurationReached = useRef(false);
  const recordingStartedAt = useRef<number | null>(null);
  const recordingFailed = useRef(false);

  useEffect(() => {
    captureDraft.current = { text, images };
  }, [text, images]);

  useEffect(
    () => () => {
      if (recordingTimeout.current !== null) {
        window.clearTimeout(recordingTimeout.current);
      }
      if (recorder.current?.state === "recording") recorder.current.stop();
      stream.current?.getTracks().forEach((track) => track.stop());
      imageUrls.current.forEach((url) => URL.revokeObjectURL(url));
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

      if (clearText) {
        setText("");
        setAudioDraft(null);
        setAudioDurationDraft(null);
        images.forEach((image) => {
          URL.revokeObjectURL(image.previewUrl);
          imageUrls.current = imageUrls.current.filter((url) => url !== image.previewUrl);
        });
        setImages([]);
      }
      setMessage(fr.app.sent);
      router.refresh();
    } catch (error) {
      console.error("Envoi du retour impossible.", error);
      setMessage(fr.errors.generic);
    } finally {
      setSubmitting(false);
    }
  }

  async function sendCapture(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData();
    formData.set("text", text);
    if (audioDraft) {
      formData.set("audio", audioDraft);
      if (audioDurationDraft !== null) {
        formData.set("duration_s", String(audioDurationDraft));
      }
    }
    images.forEach((image) => formData.append("images", image.file));
    await send(formData, true);
  }

  async function addPhoto(file: File) {
    if (images.length >= MAX_PHOTOS) {
      setMessage(fr.errors.tooManyImages);
      return;
    }
    if (!IMAGE_TYPES.has(file.type.toLowerCase())) {
      setMessage(fr.errors.imageUnsupported);
      return;
    }
    try {
      const compressed = await compressImage(file);
      const previewUrl = URL.createObjectURL(compressed);
      imageUrls.current.push(previewUrl);
      setImages((current) => {
        if (current.length >= MAX_PHOTOS) {
          URL.revokeObjectURL(previewUrl);
          imageUrls.current = imageUrls.current.filter((url) => url !== previewUrl);
          setMessage(fr.errors.tooManyImages);
          return current;
        }
        return [
          ...current,
          { id: crypto.randomUUID(), file: compressed, previewUrl },
        ];
      });
      setMessage("");
    } catch (error) {
      console.error("Compression de la photo impossible.", error);
      setMessage(fr.errors.imageTooLarge);
    }
  }

  function removePhoto(photoId: string) {
    setImages((current) => {
      const photo = current.find((item) => item.id === photoId);
      if (photo) {
        URL.revokeObjectURL(photo.previewUrl);
        imageUrls.current = imageUrls.current.filter((url) => url !== photo.previewUrl);
      }
      return current.filter((item) => item.id !== photoId);
    });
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
        if (captureDraft.current.text.trim() || captureDraft.current.images.length > 0) {
          setAudioDraft(audio);
          setAudioDurationDraft(duration);
          setMessage("");
          return;
        }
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
      <div className="flex w-full items-center justify-center gap-4">
        <button
          aria-label={recording ? fr.app.stopAndSend : fr.app.record}
          className={`flex h-32 w-32 shrink-0 touch-manipulation flex-col items-center justify-center gap-2 rounded-full text-center text-sm font-semibold text-white shadow-[0_12px_28px_-10px_rgba(15,118,110,.65)] ring-8 ring-teal-100/70 transition active:scale-95 disabled:cursor-wait disabled:opacity-60 sm:h-36 sm:w-36 ${
            recording ? "animate-pulse bg-rose-700 ring-rose-100" : "bg-gradient-to-br from-teal-700 to-teal-900 hover:from-teal-800 hover:to-teal-950"
          }`}
          disabled={submitting}
          onClick={toggleRecording}
          type="button"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15">
            {recording ? <StopIcon /> : <MicrophoneIcon />}
          </span>
          {recording ? fr.app.stopAndSend : fr.app.record}
        </button>
        <div className="flex flex-col items-center gap-2">
          <input
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={submitting || images.length >= MAX_PHOTOS}
            multiple
            onChange={(event) => {
              const selected = Array.from(event.target.files ?? []);
              event.target.value = "";
              selected.slice(0, MAX_PHOTOS - images.length).forEach((file) => void addPhoto(file));
            }}
            ref={imageInput}
            type="file"
          />
          <button
            aria-label={fr.app.addPhoto}
            className="flex min-h-16 min-w-20 flex-col items-center justify-center rounded-2xl border border-teal-200 bg-white px-3 text-xs font-semibold text-teal-900 shadow-[0_6px_18px_-12px_rgba(15,118,110,.55)] transition hover:-translate-y-0.5 hover:bg-teal-50 disabled:opacity-50"
            disabled={submitting || images.length >= MAX_PHOTOS}
            onClick={() => imageInput.current?.click()}
            type="button"
          >
            <CameraIcon />
            {fr.app.addPhoto}
          </button>
          <p className="max-w-28 text-center text-[11px] text-slate-500">
            {images.length}/{MAX_PHOTOS}
          </p>
        </div>
      </div>
      {doctorLabel && (
        <p className="mt-3 rounded-full bg-teal-100 px-3 py-1 text-xs font-medium text-teal-900">
          {fr.app.doctorAttached.replace("{doctor}", doctorLabel)}
        </p>
      )}
      {images.length > 0 && (
        <section aria-label={fr.app.documentSection} className="mt-5 w-full">
          <p className="mb-2 text-xs text-slate-600">{fr.app.capturePhotoHint}</p>
          <ul className="flex gap-3 overflow-x-auto pb-2">
            {images.map((image, index) => (
              <li className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white" key={image.id}>
                <Image
                  alt={fr.app.photoOf.replace("{index}", String(index + 1))}
                  className="object-cover"
                  fill
                  src={image.previewUrl}
                  unoptimized
                />
                <button
                  aria-label={fr.app.removePhoto}
                  className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900/80 text-sm font-bold text-white"
                  disabled={submitting}
                  onClick={() => removePhoto(image.id)}
                  type="button"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {audioDraft && (
        <p className="mt-3 w-full rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
          {fr.app.voiceAttached}
        </p>
      )}
      <form className="mt-5 w-full" onSubmit={sendCapture}>
        <label className="sr-only" htmlFor="feedback-text">
          {images.length || audioDraft ? fr.app.noteForDocument : fr.app.textPlaceholder}
        </label>
        <textarea
          className="min-h-32 w-full resize-y rounded-2xl border border-slate-200 bg-white p-4 text-base leading-relaxed shadow-sm outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-4 focus:ring-teal-600/10"
          id="feedback-text"
          onChange={(event) => setText(event.target.value)}
          placeholder={images.length || audioDraft ? fr.app.noteForDocument : fr.app.textPlaceholder}
          value={text}
        />
        <button
          className="mt-3 min-h-14 w-full touch-manipulation rounded-2xl bg-gradient-to-r from-teal-800 to-teal-700 px-5 text-base font-semibold text-white shadow-lg shadow-teal-900/15 transition hover:-translate-y-0.5 hover:from-teal-900 hover:to-teal-800 disabled:translate-y-0 disabled:cursor-wait disabled:opacity-60"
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

async function compressImage(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    let scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Contexte de compression image indisponible.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", Math.max(0.35, 0.7 - attempt * 0.06)),
      );
      if (blob && blob.size <= MAX_COMPRESSED_IMAGE_BYTES) {
        return new File([blob], `document-${Date.now()}.jpg`, { type: "image/jpeg" });
      }
      scale *= 0.8;
    }
  } finally {
    bitmap.close();
  }
  throw new Error("La photo reste trop volumineuse après compression.");
}

function CameraIcon() {
  return (
    <svg aria-hidden="true" className="mb-1 h-5 w-5" fill="none" viewBox="0 0 24 24">
      <path d="M4 7.5h3l1.5-2h7l1.5 2h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="13" r="3.3" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function MicrophoneIcon() {
  return (
    <svg aria-hidden="true" className="h-6 w-6" fill="none" viewBox="0 0 24 24">
      <rect height="12" rx="4" stroke="currentColor" strokeWidth="1.8" width="7" x="8.5" y="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21m-3 0h6" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg aria-hidden="true" className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24">
      <rect height="12" rx="2" width="12" x="6" y="6" />
    </svg>
  );
}
