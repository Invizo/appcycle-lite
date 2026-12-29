"use client";

import { createContext, startTransition, useActionState, useContext, useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";

export type FormState = {
  /** Shown when it worked. */
  done?: string;
  /** Shown when it did not. */
  error?: string;
  /** A message per field name. */
  fields?: Record<string, string>;
  /** A value that can be read only now, such as a new key. */
  secret?: string;
} | null;

export type FormAction = (state: FormState, data: FormData) => Promise<FormState>;

const Context = createContext<{ state: FormState; pending: boolean }>({ state: null, pending: false });

export function ActionForm({ action, children, className, clearWhenDone }: { action: FormAction; children: ReactNode; className?: string; clearWhenDone?: boolean }) {
  const form = useRef<HTMLFormElement>(null);
  const [state, dispatch, pending] = useActionState<FormState, FormData>(async (previous, data) => {
    const next = await action(previous, data);
    if (clearWhenDone && next?.done) form.current?.reset();
    return next;
  }, null);

  // Sent by hand, because React empties a form after its action and people would lose what they typed.
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { submitter } = event.nativeEvent as SubmitEvent;
    const data = new FormData(event.currentTarget, submitter);
    if (!pending) startTransition(() => dispatch(data));
  };

  return (
    <form ref={form} action={dispatch} onSubmit={send} className={className} noValidate>
      <Context value={{ state, pending }}>{children}</Context>
    </form>
  );
}

/** What came of the last attempt. Sits next to the button that caused it. */
export function FormMessage() {
  const { state } = useContext(Context);
  return (
    <div role="status" className="form-message">
      {state?.error && <p className="message bad">{state.error}</p>}
      {state?.done && <p className="message good">{state.done}</p>}
      {state?.secret && <CopyField value={state.secret} label="New key" />}
    </div>
  );
}

export function Submit({ children, busy = "Saving…", ...rest }: { children: ReactNode; busy?: string } & ComponentProps<"button">) {
  const { pending } = useContext(Context);
  return (
    <button className="button primary" {...rest} type="submit" disabled={pending || rest.disabled}>
      {pending ? busy : children}
    </button>
  );
}

type FieldProps = { label: string; name: string; hint?: ReactNode } & ({ multiline?: false } & ComponentProps<"input"> | ({ multiline: true } & ComponentProps<"textarea">));

export function Field({ label, name, hint, multiline, ...rest }: FieldProps) {
  const id = useId();
  const error = useContext(Context).state?.fields?.[name];
  const shared = { id, name, "aria-invalid": error ? true : undefined, "aria-describedby": [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {multiline ? <textarea {...(rest as ComponentProps<"textarea">)} {...shared} /> : <input {...(rest as ComponentProps<"input">)} {...shared} />}
      {hint && <p id={`${id}-hint`} className="hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="field-error">{error}</p>}
    </div>
  );
}

/** A button that asks once before it sends its form. */
export function ConfirmSubmit({ children, question, confirm, danger }: { children: ReactNode; question: string; confirm: string; danger?: boolean }) {
  const [asking, setAsking] = useState(false);
  const { pending } = useContext(Context);
  if (!asking) {
    return (
      <button type="button" className="button" onClick={() => setAsking(true)}>
        {children}
      </button>
    );
  }
  return (
    <div className="confirm" role="group" aria-label={question}>
      <p>{question}</p>
      <div className="row">
        <button type="submit" className={`button ${danger ? "danger" : "primary"}`} disabled={pending} autoFocus>
          {pending ? "One moment…" : confirm}
        </button>
        <button type="button" className="button" onClick={() => setAsking(false)} disabled={pending}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const copy = async () => {
    input.current?.select();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Without https the clipboard is closed to pages; the text is selected, so Ctrl+C works.
    }
  };
  return (
    <div className="copy">
      <input ref={input} readOnly value={value} aria-label={label} onFocus={(event) => event.currentTarget.select()} />
      <button type="button" className="button" onClick={copy}>
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
