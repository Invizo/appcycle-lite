import type { EmailStatus } from "@prisma/client";
import Link from "next/link";
import { Table } from "@/components/bits";
import { formatTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { EMAILS, loadTemplates } from "@/lib/emails";
import { missingMailSettings } from "@/lib/mailer";
import { requireOwner } from "@/lib/session";
import { MailMissing } from "./mail-missing";

export const metadata = { title: "Emails" };

const STATUS: Record<EmailStatus, string> = { QUEUED: "Waiting", SENDING: "Sending", SENT: "Sent", SKIPPED: "Skipped", FAILED: "Failed", UNCERTAIN: "Uncertain" };

const span = (hours: number) => (!hours ? "Right" : hours % 24 === 0 ? `${hours / 24} ${hours === 24 ? "day" : "days"}` : `${hours} ${hours === 1 ? "hour" : "hours"}`);

export default async function EmailsPage() {
  await requireOwner();
  const [templates, log] = await Promise.all([
    loadTemplates(),
    db.emailJob.findMany({ orderBy: { sendAt: "desc" }, take: 50, include: { store: { select: { id: true, name: true } } } }),
  ]);
  const missing = missingMailSettings();

  return (
    <>
      <h1>Emails</h1>
      <p className="lead">Three emails that go out by themselves, through your own mail server. Each is off until you turn it on.</p>
      {missing.length > 0 && <MailMissing missing={missing} />}
      <ul className="emails">
        {templates.map((template) => {
          const email = EMAILS[template.key];
          return (
            <li key={template.key}>
              <div>
                <h2><Link href={`/emails/${email.slug}`}>{email.name}</Link></h2>
                <p>{span(template.offsetHours)} {email.when}</p>
              </div>
              <p className="subject">{template.subject}</p>
              <span className={`state ${template.enabled ? "active" : "uninstalled"}`}>{template.enabled ? "On" : "Off"}</span>
            </li>
          );
        })}
      </ul>

      <section aria-labelledby="log">
        <h2 id="log">Sent and planned</h2>
        {log.length ? (
          <Table label="Emails" head={["Email", "Store", "Status", "Time"]}>
            {log.map((job) => (
              <tr key={job.id}>
                <td>{EMAILS[job.key].name}</td>
                <td><Link href={`/stores/${job.store.id}`}>{job.store.name}</Link></td>
                <td className="wide">{STATUS[job.status]}{job.note && <span className="under">{job.note}</span>}</td>
                <td className="date">{formatTime(job.sentAt ?? job.sendAt)}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="hint">Nothing yet. Every email is listed here with the reason if it did not go out.</p>
        )}
      </section>
    </>
  );
}
