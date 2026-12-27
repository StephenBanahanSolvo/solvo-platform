"use client";

import { useEffect, useRef, useState } from "react";
import LineIcon from "./LineIcon";

/**
 * Uploads go THROUGH the Worker (POST /api/media/upload), not to a presigned
 * R2 URL as app-mvp.md section 6 planned.
 *
 * Presigning needs R2 S3 access keys held as Worker secrets and request
 * signing; proxying needs neither, and the only thing it costs is the
 * Cloudflare request body ceiling of 100 MB. We cap at 95 MB for margin.
 * A 60-second phone video is comfortably inside that. If Steve later wants
 * long video, that is the moment to add presigning + multipart, not now.
 */
const MAX_BYTES = 95 * 1024 * 1024;

export default function MediaUploader({
  propertyId,
  sectionId,
  jobId,
  taskId,
  maxSeconds,
  label = "Add photos or videos",
  staffOptions = false,
}: {
  propertyId: string;
  sectionId?: string | null;
  /** Files the item under a job (C16-02, A6-05) instead of a house section. */
  jobId?: string | null;
  /** C16-07, A6-15: files the item against one task of the job. */
  taskId?: string | null;
  maxSeconds: number;
  label?: string;
  /** Staff on a job: tag before/during/after and choose client visibility (A6-05, BR-37). */
  staffOptions?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Several uploaders share a page (one per area), so the id must be unique
  // or every label would point at the first input.
  const inputId = `media-file-${taskId ?? jobId ?? sectionId ?? "unsorted"}`;
  const [tag, setTag] = useState<"" | "before" | "during" | "after">("");
  const [visible, setVisible] = useState(true);
  // A6-16: staff can flag a photo Important as they add it (A6-11).
  const [important, setImportant] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  // A6-05: the tag mode is remembered per job on this device, so a technician
  // photographing "During" work does not have to re-pick it for every shot.
  const tagKey = jobId ? `solvo-tag-${jobId}` : null;
  useEffect(() => {
    if (!staffOptions || !tagKey) return;
    try {
      const saved = localStorage.getItem(tagKey);
      if (saved === "before" || saved === "during" || saved === "after") setTag(saved);
    } catch {}
  }, [staffOptions, tagKey]);
  function chooseTag(t: typeof tag) {
    setTag(t);
    if (!tagKey) return;
    try {
      if (t) localStorage.setItem(tagKey, t);
      else localStorage.removeItem(tagKey);
    } catch {}
  }
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );

  async function videoDuration(file: File): Promise<number | null> {
    if (!file.type.startsWith("video/")) return null;
    return new Promise((resolve) => {
      const el = document.createElement("video");
      el.preload = "metadata";
      el.onloadedmetadata = () => {
        URL.revokeObjectURL(el.src);
        resolve(Number.isFinite(el.duration) ? el.duration : null);
      };
      el.onerror = () => resolve(null);
      el.src = URL.createObjectURL(file);
    });
  }

  // C16-02: several files can be picked at once; they go up one after another.
  const [count, setCount] = useState<{ at: number; of: number }>({ at: 0, of: 0 });

  /** Upload one file. Returns an error message, or null when it worked. */
  async function upload(file: File): Promise<string | null> {
    if (file.size > MAX_BYTES) {
      return `${file.name} is ${(file.size / 1e6).toFixed(0)} MB. The limit is 95 MB — please send a shorter video, or a few photos instead.`;
    }
    const dur = await videoDuration(file);
    if (dur !== null && dur > maxSeconds + 1) {
      return `${file.name} is ${Math.round(dur)} seconds. The limit is ${maxSeconds} seconds — please trim it and try again.`;
    }
    // A file the phone cannot read (a video kept only in Google Photos, Drive or
    // iCloud) makes the browser report a dropped connection. Read a little of it
    // first, so the message says what is really wrong.
    try {
      await file.slice(0, 256 * 1024).arrayBuffer();
    } catch {
      return `${file.name} could not be read from this phone. It may be stored online only (Google Photos, Drive or iCloud): open it in your gallery and download it to the phone first, or use Record video.`;
    }
    setPct(0);
    // One retry: a mobile signal that drops for a moment should not lose the file.
    const first = await send(file, dur);
    if (first !== "dropped") return first;
    setPct(0);
    const second = await send(file, dur);
    return second === "dropped"
      ? `${file.name}: the connection dropped during upload, twice. Keep the screen on and this page open until it finishes, or try again where the signal is better.`
      : second;
  }

  /** One attempt. Returns null when it worked, "dropped" for a network failure, or an error message. */
  async function send(file: File, dur: number | null): Promise<string | null> {
    try {
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/media/upload");
        xhr.setRequestHeader("x-property-id", propertyId);
        if (sectionId) xhr.setRequestHeader("x-section-id", sectionId);
        if (jobId) xhr.setRequestHeader("x-job-id", jobId);
        if (taskId) xhr.setRequestHeader("x-task-id", taskId);
        if (staffOptions && tag) xhr.setRequestHeader("x-tag", tag);
        if (staffOptions) xhr.setRequestHeader("x-visible", visible ? "1" : "0");
        if (staffOptions && important) xhr.setRequestHeader("x-important", "1");
        xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name));
        xhr.setRequestHeader("content-type", file.type || "application/octet-stream");
        if (dur !== null) xhr.setRequestHeader("x-duration", String(Math.round(dur)));
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) setPct(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else {
            let detail = "";
            try {
              detail = JSON.parse(xhr.responseText)?.error ?? "";
            } catch {}
            reject(new Error(detail || `Upload failed (${xhr.status}).`));
          }
        };
        xhr.onerror = () => reject(new Error("dropped"));
        xhr.send(file);
      });
      return null;
    } catch (e) {
      const m = (e as Error).message;
      return m === "dropped" ? "dropped" : `${file.name}: ${m}`;
    }
  }

  async function uploadAll(files: File[]) {
    if (!files.length) return;
    setMsg(null);
    setBusy(true);
    const errors: string[] = [];
    let done = 0;
    for (let i = 0; i < files.length; i++) {
      setCount({ at: i + 1, of: files.length });
      const err = await upload(files[i]);
      if (err) errors.push(err);
      else done++;
    }
    setBusy(false);
    setPct(0);
    for (const r of [inputRef, cameraRef, videoRef]) if (r.current) r.current.value = "";
    // Show the new files in the list.
    if (!errors.length) {
      window.location.reload();
      return;
    }
    setMsg({
      kind: "error",
      text: `${done ? `${done} of ${files.length} uploaded (reload the page to see them). ` : ""}Not uploaded: ${errors.join(" ")}`,
    });
  }

  return (
    <div className="card">
      {staffOptions && (
        <div className="inline-fields" style={{ marginBottom: "0.75rem" }}>
          <div className="field">
            <label htmlFor={`${inputId}-tag`}>Tag</label>
            <select
              id={`${inputId}-tag`}
              value={tag}
              onChange={(e) => chooseTag(e.target.value as typeof tag)}
            >
              <option value="">No tag</option>
              <option value="before">Before</option>
              <option value="during">During</option>
              <option value="after">After</option>
            </select>
          </div>
          <label className="checkbox" style={{ marginBottom: 0 }}>
            <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
            <span>Visible to client</span>
          </label>
          <label className="checkbox" style={{ marginBottom: 0 }}>
            <input type="checkbox" checked={important} onChange={(e) => setImportant(e.target.checked)} />
            <span>Important</span>
          </label>
        </div>
      )}
      {/* X-17: the camera has its own buttons. A picker that allows several
          files drops the camera option on many Android phones and tablets. */}
      <p className="field-label" style={{ fontWeight: 600, marginBottom: "0.5rem" }}>{label}</p>
      <div className="btn-row upload-buttons">
        <label className={`btn btn-secondary${busy ? " is-disabled" : ""}`} htmlFor={`${inputId}-camera`}>
          <LineIcon name="camera" /> Take photo
        </label>
        <label className={`btn btn-secondary${busy ? " is-disabled" : ""}`} htmlFor={`${inputId}-video`}>
          <LineIcon name="video" /> Record video
        </label>
        <label className={`btn btn-secondary${busy ? " is-disabled" : ""}`} htmlFor={inputId}>
          <LineIcon name="image" /> Choose from gallery
        </label>
      </div>
      <input
        ref={cameraRef}
        id={`${inputId}-camera`}
        className="visually-hidden"
        type="file"
        accept="image/*"
        capture="environment"
        disabled={busy}
        onChange={(e) => void uploadAll(Array.from(e.target.files ?? []))}
      />
      <input
        ref={videoRef}
        id={`${inputId}-video`}
        className="visually-hidden"
        type="file"
        accept="video/*"
        capture="environment"
        disabled={busy}
        onChange={(e) => void uploadAll(Array.from(e.target.files ?? []))}
      />
      <input
        ref={inputRef}
        id={inputId}
        className="visually-hidden"
        type="file"
        accept="image/*,video/*"
        multiple
        disabled={busy}
        onChange={(e) => {
          void uploadAll(Array.from(e.target.files ?? []));
        }}
      />

      {busy && (
        <div role="status" aria-live="polite">
          <p className="muted">Uploading{count.of > 1 ? ` ${count.at} of ${count.of}` : ""}… {pct}%</p>
          <div
            style={{
              height: 8,
              background: "var(--border)",
              borderRadius: 999,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${pct}%`,
                height: "100%",
                background: "var(--ink)",
                transition: "width 200ms ease-out",
              }}
            />
          </div>
        </div>
      )}

      {msg && (
        <div
          className={`msg ${msg.kind === "ok" ? "msg-ok" : "msg-error"}`}
          role={msg.kind === "ok" ? "status" : "alert"}
          style={{ marginTop: "1rem", marginBottom: 0 }}
        >
          {msg.text}
        </div>
      )}
    </div>
  );
}
