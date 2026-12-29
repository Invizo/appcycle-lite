import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { VARIABLES } from "@/lib/email-text";
import { emailKeyOf, EMAILS, loadTemplates } from "@/lib/emails";
import { sampleValues } from "@/lib/forms";
import { missingMailSettings } from "@/lib/mailer";
import { requireApp } from "@/lib/session";
import { MailMissing } from "../mail-missing";
import { EmailEditor } from "./editor";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const key = emailKeyOf((await params).slug);
  return { title: key ? `${EMAILS[key].name} email` : "Email" };
}

export default async function EmailPage({ params }: Props) {
  const { app, owner } = await requireApp();
  const key = emailKeyOf((await params).slug);
  if (!key) notFound();
  const template = (await loadTemplates()).find((candidate) => candidate.key === key)!;
  const missing = missingMailSettings();
  const { name, when, slug, offsetLabel } = EMAILS[key];

  return (
    <>
      <p className="back"><Link href="/emails">All emails</Link></p>
      <h1>{name}</h1>
      <p className="lead">Goes out {when}.</p>
      {missing.length > 0 && <MailMissing missing={missing} />}
      {!app.postalAddress && <p className="message plain-note">Many countries ask for a postal address in such emails. <Link href="/settings#app">Add yours in Settings</Link> and it is shown at the bottom.</p>}
      <EmailEditor
        slug={slug}
        offsetLabel={offsetLabel}
        initial={{ enabled: template.enabled, offsetHours: template.offsetHours, subject: template.subject, body: template.body }}
        canSend={missing.length === 0}
        ownerEmail={owner.email}
        values={sampleValues(app.name)}
        variables={VARIABLES}
        postalAddress={app.postalAddress}
      />
    </>
  );
}
