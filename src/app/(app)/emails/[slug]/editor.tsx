"use client";

import { useState } from "react";
import { ActionForm, Field, FormMessage, Submit } from "@/components/form";
import { renderEmail, type Values } from "@/lib/email-text";
import { saveEmail } from "../../actions";

type Props = {
  slug: string;
  offsetLabel: string;
  initial: { enabled: boolean; offsetHours: number; subject: string; body: string };
  canSend: boolean;
  ownerEmail: string;
  values: Values;
  variables: Record<string, string>;
  postalAddress: string;
};

export function EmailEditor({ slug, offsetLabel, initial, canSend, ownerEmail, values, variables, postalAddress }: Props) {
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const preview = renderEmail({ subject, body, values, postalAddress, unsubscribeUrl: "#" });

  return (
    <div className="split even">
      <ActionForm action={saveEmail} className="stack">
        <input type="hidden" name="email" value={slug} />
        <label className="switch">
          <input type="checkbox" name="enabled" defaultChecked={initial.enabled} disabled={!canSend} />
          <span>Send this email{!canSend && <span className="under">Needs a mail server first</span>}</span>
        </label>
        <Field label={offsetLabel} name="offsetHours" inputMode="numeric" defaultValue={initial.offsetHours} hint="Counts for events from now on. Emails that are planned already keep their time." />
        <Field label="Subject" name="subject" value={subject} onChange={(event) => setSubject(event.target.value)} autoComplete="off" />
        <Field label="Text" name="body" multiline rows={12} value={body} onChange={(event) => setBody(event.target.value)} hint="Plain text. An empty line starts a new paragraph, and web addresses become links." />
        <dl className="variables">
          {Object.entries(variables).map(([name, meaning]) => (
            <div key={name}><dt><code>{`{{${name}}}`}</code></dt><dd>{meaning}</dd></div>
          ))}
        </dl>
        <FormMessage />
        <div className="row">
          <Submit name="intent" value="save">Save</Submit>
          <Submit name="intent" value="test" className="button" busy="Sending…" disabled={!canSend}>Send a test to me</Submit>
        </div>
        <p className="hint">A test goes to {ownerEmail}.</p>
      </ActionForm>
      <section aria-labelledby="preview" className="preview">
        <h2 id="preview">Preview</h2>
        <p className="subject">{preview.subject}</p>
        <iframe title="The email with example values" srcDoc={preview.html} sandbox="" />
        <p className="hint">Filled with an example store.</p>
      </section>
    </div>
  );
}
