import type { EmailJob } from "@prisma/client";
import { addMs, DAY, HOUR, MINUTE } from "@/lib/dates";
import { db } from "@/lib/db";
import { renderEmail } from "@/lib/email-text";
import { EMAILS, isUnsubscribed, skipReason, storeValues, unsubscribeOneClick, unsubscribePage, unsubscribeToken } from "@/lib/emails";
import { CLICK_DAYS } from "@/lib/limits";
import { type Mail, readMailError, sendMail } from "@/lib/mailer";
import { addEvent } from "@/lib/timeline";

const RETRY_AFTER_MINUTES = [5, 30, 120];
const STUCK_AFTER_MINUTES = 15;

type Send = (mail: Mail) => Promise<void>;

/** Takes the next due email, so that no other run can take the same one. */
const claim = (now: Date) =>
  db.$queryRaw<{ id: string }[]>`
    UPDATE "EmailJob" SET "status" = 'SENDING', "claimedAt" = ${now}::timestamptz AT TIME ZONE 'UTC', "attempts" = "attempts" + 1
    WHERE "id" IN (
      SELECT "id" FROM "EmailJob" WHERE "status" = 'QUEUED' AND "sendAt" <= ${now}::timestamptz AT TIME ZONE 'UTC'
      ORDER BY "sendAt" LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    RETURNING "id"`;

const finish = (job: EmailJob, data: { status: EmailJob["status"]; note?: string | null; sendAt?: Date; sentAt?: Date }) => db.emailJob.update({ where: { id: job.id }, data });

async function deliver(jobId: string, now: Date, send: Send) {
  const job = await db.emailJob.findUnique({ where: { id: jobId }, include: { store: true } });
  if (!job) return;
  const [template, app] = await Promise.all([db.emailTemplate.findUnique({ where: { key: job.key } }), db.app.findUnique({ where: { id: 1 } })]);
  const unsubscribed = job.store.email ? await isUnsubscribed(job.store.email) : false;
  const reason = skipReason({ template, key: job.key, eventAt: job.eventAt, store: job.store, unsubscribed, now });
  if (reason || !template || !app || !job.store.email) {
    await finish(job, { status: "SKIPPED", note: reason ?? "The app is not set up." });
    return;
  }
  const token = unsubscribeToken(job.store.email);
  const mail = renderEmail({ subject: template.subject, body: template.body, values: storeValues(job.store, app.name), postalAddress: app.postalAddress, unsubscribeUrl: unsubscribePage(token) });
  try {
    await send({ to: job.store.email, ...mail, oneClickUrl: unsubscribeOneClick(token) });
  } catch (error) {
    const problem = readMailError(error);
    const wait = RETRY_AFTER_MINUTES[job.attempts - 1];
    if (problem.kind === "retry" && wait) await finish(job, { status: "QUEUED", note: `Will be tried again: ${problem.message}`, sendAt: addMs(now, wait * MINUTE) });
    else if (problem.kind === "uncertain") await finish(job, { status: "UNCERTAIN", note: `The connection broke while handing it over, so it may have arrived: ${problem.message}` });
    else await finish(job, { status: "FAILED", note: problem.message });
    return;
  }
  await finish(job, { status: "SENT", note: null, sentAt: now });
  await addEvent(db, job.storeId, "email", { name: EMAILS[job.key].name, subject: mail.subject }, now);
}

/** Sends what is due. An email whose hand-over was cut off is never sent again, because it may have arrived. */
export async function sendDueEmails(now = new Date(), send: Send = sendMail) {
  await db.emailJob.updateMany({
    where: { status: "SENDING", claimedAt: { lt: addMs(now, -STUCK_AFTER_MINUTES * MINUTE) } },
    data: { status: "UNCERTAIN", note: "The server stopped while sending it, so it may have arrived. It is not sent again." },
  });
  // One at a time: a stopped server then leaves at most one email in doubt.
  for (let sent = 0; sent < 50; sent++) {
    const [next] = await claim(now);
    if (!next) return;
    await deliver(next.id, now, send);
  }
}

/** Removes what is not needed any more. */
export async function cleanUp(now = new Date()) {
  const old = { createdAt: { lt: addMs(now, -CLICK_DAYS * DAY) } };
  await db.click.deleteMany({ where: { ...old, referral: null } });
  await db.click.updateMany({ where: { ...old, ipHash: { not: null } }, data: { ipHash: null } });
  await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
}

const holder = globalThis as unknown as { appcycleTimer?: NodeJS.Timeout };

/** Runs inside the web process, every 30 seconds. */
export function startBackgroundWork() {
  if (holder.appcycleTimer) return;
  let busy = false;
  let cleanedAt = 0;
  holder.appcycleTimer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await sendDueEmails();
      if (Date.now() - cleanedAt > 6 * HOUR) {
        await cleanUp();
        cleanedAt = Date.now();
      }
    } catch (error) {
      console.error("Background work failed, trying again in 30 seconds:", error instanceof Error ? error.message : error);
    } finally {
      busy = false;
    }
  }, 30_000);
  holder.appcycleTimer.unref();
}
