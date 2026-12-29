import assert from "node:assert/strict";
import { createServer, type Server } from "node:net";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { EmailKey } from "@prisma/client";
import { GET as openLink, POST as oneClick } from "@/app/api/unsubscribe/[token]/route";
import { addMs, DAY, HOUR, MINUTE } from "@/lib/dates";
import { db } from "@/lib/db";
import { EMAILS, queueRunningTrials, readUnsubscribeToken, unsubscribeToken } from "@/lib/emails";
import { cleanUp, sendDueEmails } from "@/lib/sender";
import { deleteStore, installSchema, recordInstall, recordUninstall } from "@/lib/tracking";
import { app, click, freshDatabase, partner, post } from "./helpers";

/** A mail server that keeps what it gets. `behaviour` says how it treats the next emails. */
const inbox: string[] = [];
let behaviour: "accept" | "busy" | "refuse" | "drop" | "hang up" = "accept";
let server: Server;

before(async () => {
  server = createServer((socket) => {
    let mail: string | null = null;
    socket.on("error", () => {});
    socket.write("220 test\r\n");
    socket.on("data", (chunk) => {
      if (mail !== null) {
        mail += chunk;
        if (!mail.endsWith("\r\n.\r\n")) return;
        if (behaviour === "drop") return void socket.destroy();
        inbox.push(mail);
        mail = null;
        return void socket.write("250 stored\r\n");
      }
      for (const line of chunk.toString().split("\r\n").filter(Boolean)) {
        if (/^RCPT/i.test(line) && behaviour === "hang up") socket.destroy();
        else if (/^RCPT/i.test(line) && behaviour === "busy") socket.write("451 busy\r\n");
        else if (/^RCPT/i.test(line) && behaviour === "refuse") socket.write("550 no such user\r\n");
        else if (/^DATA/i.test(line)) {
          mail = "";
          socket.write("354 go\r\n");
        } else if (/^QUIT/i.test(line)) socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.SMTP_URL = `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.MAIL_FROM = "Parcel Notes <hello@example.com>";
});
after(() => server.close());
freshDatabase();

const start = new Date("2027-01-01T12:00:00Z");
const turnOn = (key: EmailKey) => db.emailTemplate.create({ data: { key, enabled: true, offsetHours: EMAILS[key].offsetHours, subject: EMAILS[key].subject, body: EMAILS[key].body } });
const install = async (fields: object = {}, at = start) => recordInstall(await app(), installSchema.parse({ shop: "a", merchantName: "Shop A", email: "a@example.com", ...fields }), at);
const jobs = () => db.emailJob.findMany({ orderBy: { createdAt: "asc" } });
const run = async (at: Date, how: typeof behaviour = "accept") => {
  behaviour = how;
  inbox.length = 0;
  await sendDueEmails(at);
};

test("nothing is planned while the emails are off", async () => {
  await install();
  assert.equal((await jobs()).length, 0);
});

test("the welcome email goes out once, with unsubscribe headers, and shows on the timeline", async () => {
  await turnOn("WELCOME");
  await install();
  await install();
  await run(addMs(start, 59 * MINUTE));
  assert.equal(inbox.length, 0);
  await run(addMs(start, HOUR));
  await Promise.all([sendDueEmails(addMs(start, 2 * HOUR)), sendDueEmails(addMs(start, 2 * HOUR))]);
  assert.equal(inbox.length, 1);
  assert.match(inbox[0], /^Subject: Getting started with Parcel Notes/m);
  assert.match(inbox[0], /^List-Unsubscribe-Post: List-Unsubscribe=One-Click/m);
  assert.match(inbox[0].replace(/\r\n\s+/g, " "), /^List-Unsubscribe: <http:\/\/localhost:3020\/api\/unsubscribe\//m);
  assert.equal((await jobs())[0].status, "SENT");
  assert.equal(await db.storeEvent.count({ where: { kind: "email" } }), 1);
});

test("a store that left before the welcome email gets none, with the reason", async () => {
  await turnOn("WELCOME");
  await install();
  await recordUninstall(await app(), { shop: "a" }, addMs(start, 10 * MINUTE));
  await run(addMs(start, HOUR));
  assert.equal(inbox.length, 0);
  const [job] = await jobs();
  assert.equal(job.status, "SKIPPED");
  assert.match(job.note!, /uninstalled/);
});

test("the trial email comes before the end and not after the store chose a plan", async () => {
  await turnOn("TRIAL_ENDING");
  await install({ trialEndsAt: addMs(start, 14 * DAY) });
  assert.equal((await jobs())[0].sendAt.getTime(), addMs(start, 11 * DAY).getTime());
  await install({ status: "active" }, addMs(start, 5 * DAY));
  await run(addMs(start, 11 * DAY));
  assert.deepEqual([inbox.length, (await jobs())[0].status], [0, "SKIPPED"]);
});

test("turning the trial email on covers trials that are running, once", async () => {
  await install({ trialEndsAt: addMs(start, 14 * DAY) });
  await turnOn("TRIAL_ENDING");
  await queueRunningTrials(db, addMs(start, DAY));
  await queueRunningTrials(db, addMs(start, DAY));
  assert.equal((await jobs()).length, 1);
});

test("the win-back email goes out after an uninstall, but not to a store that came back", async () => {
  await turnOn("WIN_BACK");
  await install();
  await recordUninstall(await app(), { shop: "a" }, addMs(start, DAY));
  await install({}, addMs(start, DAY + HOUR));
  await recordUninstall(await app(), { shop: "a" }, addMs(start, 5 * DAY));
  await run(addMs(start, 7 * DAY));
  assert.equal(inbox.length, 1);
  assert.deepEqual((await jobs()).map((job) => job.status), ["SKIPPED", "SENT"]);
});

test("a busy mail server is tried again three times, then it counts as failed", async () => {
  await turnOn("WELCOME");
  await install();
  let at = addMs(start, HOUR);
  for (const minutes of [5, 30, 120]) {
    await run(at, "busy");
    const [job] = await jobs();
    assert.deepEqual([job.status, job.sendAt.getTime()], ["QUEUED", addMs(at, minutes * MINUTE).getTime()]);
    at = job.sendAt;
  }
  await run(at, "busy");
  assert.equal((await jobs())[0].status, "FAILED");
});

test("a refused address is not tried again", async () => {
  await turnOn("WELCOME");
  await install();
  await run(addMs(start, HOUR), "refuse");
  assert.equal((await jobs())[0].status, "FAILED");
});

test("an email whose hand-over was cut off is uncertain and never repeated", async () => {
  await turnOn("WELCOME");
  await install();
  await run(addMs(start, HOUR), "drop");
  assert.equal((await jobs())[0].status, "UNCERTAIN");
  await run(addMs(start, DAY));
  assert.equal(inbox.length, 0);
});

test("a connection that breaks before the hand-over is tried again", async () => {
  await turnOn("WELCOME");
  await install();
  await run(addMs(start, HOUR), "hang up");
  assert.equal((await jobs())[0].status, "QUEUED");
  await run(addMs(start, 2 * HOUR));
  assert.deepEqual([inbox.length, (await jobs())[0].status], [1, "SENT"]);
});

test("after a server stop in the middle of sending the email is uncertain and never repeated", async () => {
  await turnOn("WELCOME");
  await install();
  await db.emailJob.updateMany({ data: { status: "SENDING", claimedAt: addMs(start, HOUR) } });
  await run(addMs(start, HOUR + 16 * MINUTE));
  assert.deepEqual([inbox.length, (await jobs())[0].status], [0, "UNCERTAIN"]);
});

test("unsubscribing takes a confirmation or a mail program's click, and outlives the store", async () => {
  await turnOn("WELCOME");
  await install();
  const token = unsubscribeToken("A@example.com");
  const context = (value: string) => ({ params: Promise.resolve({ token: value }) });
  // A link scanner that only opens the address changes nothing.
  assert.equal((await openLink(new Request("http://x"), context(token))).status, 302);
  assert.equal(await db.suppression.count(), 0);
  assert.equal((await oneClick(post({}), context(`${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}`))).status, 404);
  assert.equal((await oneClick(post({}), context(token))).status, 200);
  assert.ok(readUnsubscribeToken(token));

  await deleteStore("a");
  await install({}, addMs(start, DAY));
  await run(addMs(start, 2 * DAY));
  assert.equal(inbox.length, 0);
  assert.equal((await jobs())[0].note, "The merchant unsubscribed.");
});

test("the clean-up forgets old clicks that brought no store and addresses of the others", async () => {
  const partnerId = await partner();
  const used = await click(partnerId, start);
  await db.click.update({ where: { id: used.id }, data: { ipHash: "x" } });
  await click(partnerId, start);
  await install({ clickId: used.id });
  await click(partnerId, addMs(start, 20 * DAY));
  await cleanUp(addMs(start, 31 * DAY));
  const clicks = await db.click.findMany({ orderBy: { createdAt: "asc" } });
  assert.deepEqual(clicks.map((item) => [item.id === used.id, item.ipHash]), [[true, null], [false, null]]);
});
