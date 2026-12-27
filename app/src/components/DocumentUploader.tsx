"use client";

import { useRef, useState } from "react";
import { DOC_ACCEPT, UPLOAD_TYPES } from "@/lib/doc-types";

/**
 * C10-07, A4-12, A2-14, A12-01: upload a document, a new version of one, or
 * a library file. Streams to /api/documents/upload with its fields as
 * headers, like MediaUploader, so a 50 MB PDF is never buffered in the
 * Worker. On success the page reloads with a message.
 */
export default function DocumentUploader({
  target = "document",
  forUser,
  jobId,
  documentId,
  resourceId,
  defaultType = "other",
  hiddenOption = false,
  defaultHidden = false,
  label = "Add a document",
  fixedType = false,
  accept = DOC_ACCEPT,
  acceptText = "PDF, image, Word, Excel or DXF/DWG drawing",
  maxMb,
}: {
  target?: "document" | "resource";
  /** Staff adding to a client's record. */
  forUser?: string;
  jobId?: string;
  /** Adds a new version of this document; no type or title asked. */
  documentId?: string;
  /** Replaces this library item's file. */
  resourceId?: string;
  defaultType?: string;
  /** Staff: offer "Visible to client" (A4-12). */
  hiddenOption?: boolean;
  defaultHidden?: boolean;
  label?: string;
  /** C22-07: file under defaultType without asking. */
  fixedType?: boolean;
  accept?: string;
  acceptText?: string;
  maxMb: number;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [type, setType] = useState(defaultType);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [visible, setVisible] = useState(!defaultHidden);
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const uid = `doc-${documentId ?? resourceId ?? jobId ?? forUser ?? target}`;
  const isNewDoc = target === "document" && !documentId;
  const isNewRes = target === "resource" && !resourceId;

  async function send(file: File) {
    setError(null);
    if (file.size > maxMb * 1024 * 1024) return setError(`That file is too large (${maxMb} MB limit).`);
    if (isNewRes && !title.trim()) return setError("Give the item a title first.");
    if (file.type.startsWith("application/vnd.google-apps"))
      return setError("That is a Google Docs file. In Google Drive, download it as a PDF or Word file first, then upload that.");
    setBusy(true);
    setPct(0);
    // Read the file before sending: a file still in the cloud (Google Drive,
    // iCloud, OneDrive) that this device has not downloaded cannot be read, and
    // the browser would otherwise report only a connection failure.
    let data: ArrayBuffer;
    try {
      data = await file.arrayBuffer();
    } catch {
      setBusy(false);
      return setError(
        "This device could not read that file. If it is in Google Drive or another cloud folder, download it to this device first (or make it available offline), then upload it.",
      );
    }
    if (data.byteLength === 0) {
      setBusy(false);
      return setError("That file is empty. If it is in Google Drive, download it to this device first, then upload it.");
    }
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/documents/upload");
    const set = (k: string, v: string | undefined) => v && xhr.setRequestHeader(k, encodeURIComponent(v));
    xhr.setRequestHeader("content-type", file.type || "application/octet-stream");
    set("x-file-name", file.name);
    set("x-target", target);
    set("x-for-user", forUser);
    set("x-job-id", jobId);
    set("x-document-id", documentId);
    set("x-resource-id", resourceId);
    if (isNewDoc) {
      set("x-type", type);
      set("x-title", title.trim());
      if (hiddenOption && !visible) xhr.setRequestHeader("x-visible", "0");
    }
    if (isNewRes) {
      set("x-title", title.trim());
      set("x-description", description.trim());
      set("x-category", category.trim());
    }
    xhr.upload.onprogress = (e) => e.lengthComputable && setPct(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let body: { error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300) {
        const url = new URL(window.location.href);
        url.searchParams.delete("error");
        url.searchParams.set("ok", documentId || resourceId ? "New version added." : "Document added.");
        window.location.href = url.toString();
      } else {
        setBusy(false);
        setError(body.error ?? "Upload failed. Try again.");
      }
    };
    xhr.onerror = () => {
      setBusy(false);
      setError("Upload failed. Check your connection and try again.");
    };
    xhr.send(new Blob([data], { type: file.type }));
  }

  return (
    <div className="stack" style={{ gap: "0.5rem" }}>
      {isNewDoc && !fixedType && (
        <div className="inline-fields">
          <div className="field">
            <label htmlFor={`${uid}-type`}>Type</label>
            <select id={`${uid}-type`} value={type} onChange={(e) => setType(e.target.value)}>
              {UPLOAD_TYPES.map((t) => (
                <option key={t.key} value={t.key}>{t.label}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ flex: "2 1 12rem" }}>
            <label htmlFor={`${uid}-title`}>Title (optional)</label>
            <input id={`${uid}-title`} type="text" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="The file name if left empty" />
          </div>
          {hiddenOption && (
            <label className="checkbox" style={{ marginBottom: 0 }}>
              <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
              <span>Visible to client</span>
            </label>
          )}
        </div>
      )}
      {isNewRes && (
        <div className="stack" style={{ gap: "0.5rem" }}>
          <div className="field">
            <label htmlFor={`${uid}-title`}>Title</label>
            <input id={`${uid}-title`} type="text" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor={`${uid}-desc`}>Description</label>
            <textarea id={`${uid}-desc`} rows={2} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor={`${uid}-cat`}>Category</label>
            <input id={`${uid}-cat`} type="text" maxLength={60} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="For example Seasonal checklists" />
          </div>
        </div>
      )}
      <div>
        <label htmlFor={`${uid}-file`} className="btn btn-secondary" aria-disabled={busy}>
          {busy ? `Uploading… ${pct}%` : label}
        </label>
        <input
          ref={fileRef}
          id={`${uid}-file`}
          type="file"
          accept={accept}
          className="visually-hidden"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) send(f);
            if (fileRef.current) fileRef.current.value = "";
          }}
        />
        <span className="muted" style={{ marginLeft: 8, fontSize: "0.85rem" }}>{acceptText}, up to {maxMb} MB</span>
      </div>
      {error && <div className="msg msg-error" role="alert">{error}</div>}
    </div>
  );
}
