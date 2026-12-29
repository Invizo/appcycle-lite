/* The text side of emails: placeholders, HTML and the footer. Runs on the server and in the preview of the editor. */

export const VARIABLES = {
  store_name: "The store's name",
  app_name: "Your app's name",
  plan: "The store's plan",
  trial_end_date: "The day the trial ends",
} as const;

/** Names in {{ }} that do not exist, so a typo is caught while saving and not by a merchant. */
export function unknownVariables(text: string) {
  return [...text.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((match) => match[1]).filter((name) => !(name in VARIABLES));
}

export type Values = Record<keyof typeof VARIABLES, string>;

export const fill = (text: string, values: Values) =>
  text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (whole, name: string) => (name in values ? values[name as keyof Values] : whole));

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** Web addresses become links; everything else stays text. */
const linked = (text: string) =>
  text
    .split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/)
    .map((part, index) => (index % 2 ? `<a href="${escapeHtml(part)}">${escapeHtml(part)}</a>` : escapeHtml(part)))
    .join("")
    .replace(/\n/g, "<br>");

export function renderEmail(input: { subject: string; body: string; values: Values; postalAddress: string; unsubscribeUrl: string }) {
  const subject = fill(input.subject, input.values).replace(/\s+/g, " ").trim();
  const body = fill(input.body, input.values).trim();
  const reason = `You get this email because ${input.values.store_name} installed ${input.values.app_name}.`;
  const address = input.postalAddress.trim();
  const text = [body, "--", [reason, address, `Unsubscribe: ${input.unsubscribeUrl}`].filter(Boolean).join("\n")].join("\n\n");
  const paragraphs = body.split(/\n{2,}/).map((paragraph) => `<p style="margin:0 0 16px">${linked(paragraph)}</p>`);
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:24px;background:#ffffff;color:#1c2b22;font:16px/1.55 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"><div style="max-width:560px">${paragraphs.join("")}<p style="margin:32px 0 0;padding-top:16px;border-top:1px solid #dfe5e1;color:#5a675f;font-size:13px">${escapeHtml(reason)}${address ? `<br>${escapeHtml(address).replace(/\n/g, "<br>")}` : ""}<br><a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#5a675f">Unsubscribe</a></p></div></body></html>`;
  return { subject, text, html };
}
