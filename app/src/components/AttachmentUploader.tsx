"use client";

import { useEffect, useRef, useState } from "react";
import { ATTACH_ACCEPT } from "@/lib/attachment-types";

/**
 * Attachment upload for product threads (images, video, PDFs). Takes a file picker, a drop target
 * and — the one that matters for screenshots — Ctrl/Cmd+V paste, because a
 * screenshot is almost always on the clipboard rather than on disk.
 */
export default function AttachmentUploader({ threadId }: { threadId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );

  async function upload(file: File) {
    setMsg(null);
    setBusy(true);
    setPct(0);
    try {
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/product/upload");
        xhr.setRequestHeader("x-thread-id", threadId);
        xhr.setRequestHeader(
          "x-file-name",
          encodeURIComponent(file.name || "screenshot.png"),
        );
        // The server falls back to the name for a PDF sent with no type.
        xhr.setRequestHeader(
          "content-type",
          file.type || "application/octet-stream",
        );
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
        xhr.onerror = () => reject(new Error("The connection dropped."));
        xhr.send(file);
      });
      setMsg({ kind: "ok", text: "Attached." });
      window.location.reload();
    } catch (e) {
      setMsg({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
      setPct(0);
    }
  }

  // Paste anywhere on this page, as long as focus is not in a text field.
  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "TEXTAREA" ||
          target.tagName === "INPUT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const item = Array.from(e.clipboardData?.items ?? []).find((i) =>
        i.type.startsWith("image/"),
      );
      if (!item) return;
      const file = item.getAsFile();
      if (file) {
        e.preventDefault();
        void upload(file);
      }
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadId]);

  return (
    <div>
      <div
        ref={zoneRef}
        className={`dropzone${dragging ? " dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void upload(f);
        }}
      >
        <p style={{ margin: 0 }}>
          <strong>Paste a screenshot</strong> with Ctrl+V (or ⌘V), drop an
          image, video or PDF here, or
        </p>
        <div className="field" style={{ marginTop: "0.75rem", marginBottom: 0 }}>
          <label htmlFor="attach-file" className="visually-hidden">
            Choose a file to attach
          </label>
          <input
            ref={inputRef}
            id="attach-file"
            type="file"
            accept={ATTACH_ACCEPT}
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
        </div>
      </div>

      {busy && (
        <div role="status" aria-live="polite" style={{ marginTop: "1rem" }}>
          <p className="muted">Uploading… {pct}%</p>
          <div className="progress">
            <div className="progress-bar" style={{ width: `${pct}%` }} />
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
