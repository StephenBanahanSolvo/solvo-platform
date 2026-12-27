"use client";

import { useEffect, useRef, useState } from "react";

/**
 * C15-05 / C16-05: continuous autosave. Wraps an ordinary POST form: while
 * the client types, the form is posted in the background with
 * `action=autosave`, and the route answers 204 instead of redirecting.
 *
 * Without JavaScript nothing is lost: the form's own buttons (Next, Save and
 * exit) still post and redirect normally. This only adds the background save.
 */
export default function AutosaveForm({
  action,
  children,
  className,
  id,
}: {
  action: string;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [at, setAt] = useState<string>("");

  useEffect(() => {
    const form = ref.current;
    if (!form) return;
    const save = async () => {
      const fd = new FormData(form);
      fd.set("action", "autosave");
      setState("saving");
      try {
        const r = await fetch(action, { method: "POST", body: fd, headers: { "x-autosave": "1" } });
        if (!r.ok) throw new Error(String(r.status));
        setState("saved");
        setAt(
          new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date()),
        );
      } catch {
        setState("error");
      }
    };
    const onInput = (e: Event) => {
      // Files are uploaded by their own component, not by this form.
      if ((e.target as HTMLInputElement)?.type === "file") return;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(save, 1200);
    };
    form.addEventListener("input", onInput);
    form.addEventListener("change", onInput);
    return () => {
      form.removeEventListener("input", onInput);
      form.removeEventListener("change", onInput);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [action]);

  return (
    <form ref={ref} method="post" action={action} className={className} id={id}>
      {children}
      <p className="muted" role="status" aria-live="polite" style={{ marginTop: "0.75rem", marginBottom: 0 }}>
        {state === "saving" && "Saving…"}
        {state === "saved" && `Draft saved at ${at}.`}
        {state === "error" && "Could not save just now. Your changes are still on this page — use Save and exit to keep them."}
      </p>
    </form>
  );
}
