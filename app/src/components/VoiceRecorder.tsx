"use client";

import { useRef, useState } from "react";

/**
 * C16-01: describe the job by voice. Records with the browser's MediaRecorder
 * and uploads the result as an `audio` media item on the job, through the same
 * route as photos. Where recording is not available (older browsers, no
 * microphone permission) it says so plainly; typing still works.
 */
export default function VoiceRecorder({ jobId, taskId, maxSeconds = 120, label }: { jobId: string; taskId?: string | null; maxSeconds?: number; label?: string }) {
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef<number>(0);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<"idle" | "recording" | "uploading" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function start() {
    setMsg("");
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setState("error");
      setMsg("This browser cannot record audio. Please type the description instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : MediaRecorder.isTypeSupported("audio/mp4") ? "audio/mp4" : "";
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = r.mimeType || "audio/webm";
        const blob = new Blob(chunks.current, { type });
        const seconds = Math.round((Date.now() - started.current) / 1000);
        setState("uploading");
        try {
          const res = await fetch("/api/media/upload", {
            method: "POST",
            headers: {
              "x-job-id": jobId,
              ...(taskId ? { "x-task-id": taskId } : {}),
              "x-file-name": encodeURIComponent(`voice-note.${type.includes("mp4") ? "m4a" : "webm"}`),
              "content-type": type.split(";")[0],
              "x-duration": String(seconds),
            },
            body: blob,
          });
          if (!res.ok) {
            const j = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(j.error || `Upload failed (${res.status}).`);
          }
          setState("done");
          window.location.reload();
        } catch (e) {
          setState("error");
          setMsg((e as Error).message);
        }
      };
      rec.current = r;
      started.current = Date.now();
      r.start();
      setState("recording");
      stopTimer.current = setTimeout(() => r.state === "recording" && r.stop(), maxSeconds * 1000);
    } catch {
      setState("error");
      setMsg("We could not use the microphone. Check the browser's permission, or type instead.");
    }
  }

  function stop() {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    if (rec.current?.state === "recording") rec.current.stop();
  }

  return (
    <div className="card">
      <p style={{ fontWeight: 600, color: "var(--ink)", marginBottom: "0.5rem" }}>Voice note</p>
      {!taskId && <p className="hint muted">Easier than typing? Record up to {Math.round(maxSeconds / 60)} minutes.</p>}
      {state === "recording" ? (
        <button type="button" className="btn btn-danger" onClick={stop}>
          <span aria-hidden="true">■</span> Stop and save
        </button>
      ) : (
        <button type="button" className="btn btn-secondary" onClick={start} disabled={state === "uploading"}>
          <span aria-hidden="true">●</span> {state === "uploading" ? "Saving…" : (label ?? "Record a voice note")}
        </button>
      )}
      <p className="muted" role="status" aria-live="polite" style={{ marginTop: "0.5rem", marginBottom: 0 }}>
        {state === "recording" && "Recording… speak normally, then press Stop."}
        {state === "error" && msg}
      </p>
    </div>
  );
}
