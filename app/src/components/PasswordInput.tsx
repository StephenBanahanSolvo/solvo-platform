"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A password field with a Show/Hide button, so a typing mistake can be seen
 * before it locks someone out. With `mustMatch` (the id of another password
 * field), the browser refuses to submit until the two are the same; the
 * server checks again, because JavaScript may not have run.
 */
export default function PasswordInput({
  id,
  name,
  autoComplete,
  minLength,
  required = true,
  mustMatch,
}: {
  id: string;
  name: string;
  autoComplete: string;
  minLength?: number;
  required?: boolean;
  mustMatch?: string;
}) {
  const [shown, setShown] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!mustMatch) return;
    const self = ref.current;
    const other = document.getElementById(mustMatch) as HTMLInputElement | null;
    if (!self || !other) return;
    const check = () =>
      self.setCustomValidity(self.value && self.value !== other.value ? "The two passwords do not match." : "");
    self.addEventListener("input", check);
    other.addEventListener("input", check);
    return () => {
      self.removeEventListener("input", check);
      other.removeEventListener("input", check);
    };
  }, [mustMatch]);

  return (
    <div className="password-field">
      <input
        ref={ref}
        id={id}
        name={name}
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        minLength={minLength}
        required={required}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
      />
      <button
        type="button"
        className="password-toggle"
        aria-controls={id}
        aria-pressed={shown}
        onClick={() => setShown((s) => !s)}
      >
        {shown ? "Hide" : "Show"}
        <span className="visually-hidden"> password</span>
      </button>
    </div>
  );
}
