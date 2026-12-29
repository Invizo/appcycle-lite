import assert from "node:assert/strict";
import { test } from "node:test";
import { fill, renderEmail, unknownVariables } from "@/lib/email-text";
import { MailError, readMailError } from "@/lib/mailer";

const values = { store_name: "<b>Store</b>", app_name: "My App", plan: "Pro", trial_end_date: "1 Feb 2027" };

test("placeholders are filled, and unknown ones are reported", () => {
  assert.equal(fill("{{app_name}} ends {{ trial_end_date }}", values), "My App ends 1 Feb 2027");
  assert.deepEqual(unknownVariables("{{app_name}} {{first_name}}"), ["first_name"]);
});

test("a store's name cannot put HTML into an email or a line break into the subject", () => {
  const { html, subject } = renderEmail({ subject: "Hi {{store_name}}\r\nBcc: x@example.com", body: "Hello {{store_name}}", values, postalAddress: "", unsubscribeUrl: "https://example.com/u/1" });
  assert.ok(!html.includes("<b>Store</b>"));
  assert.ok(html.includes("&#60;b&#62;Store"));
  assert.ok(!/[\r\n]/.test(subject));
});

test("every email ends with the reason, the address and the unsubscribe link", () => {
  const { text, html } = renderEmail({ subject: "s", body: "See https://example.com/help.", values, postalAddress: "Main Street 1\nTown", unsubscribeUrl: "https://example.com/u/1" });
  for (const part of ["installed My App", "Main Street 1", "https://example.com/u/1"]) assert.ok(text.includes(part));
  assert.ok(html.includes('<a href="https://example.com/help">https://example.com/help</a>.'));
});

test("only a problem before the hand-over, or a clear answer, is tried again", () => {
  assert.equal(readMailError(new MailError("busy", true, 451)).kind, "retry");
  assert.equal(readMailError(new MailError("no such user", false, 550)).kind, "failed");
  assert.equal(readMailError(new MailError("refused", false)).kind, "retry");
  assert.equal(readMailError(new MailError("closed", true)).kind, "uncertain");
});
