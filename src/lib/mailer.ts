import { Readable } from "node:stream";
import nodemailer, { type TransportOptions, type Transporter } from "nodemailer";
import { env } from "@/lib/env";

/** Which mail settings are missing. Empty when emails can go out. */
export function missingMailSettings() {
  const { SMTP_URL, MAIL_FROM } = env();
  return [...(SMTP_URL ? [] : ["SMTP_URL"]), ...(MAIL_FROM ? [] : ["MAIL_FROM"])];
}

export type Mail = { to: string; subject: string; text: string; html: string; oneClickUrl?: string };

/** The email could not be sent. `handedOver` says that the server had started to receive it, so it may have arrived. */
export class MailError extends Error {
  constructor(message: string, readonly handedOver: boolean, readonly responseCode?: number) {
    super(message);
  }
}

let transport: Transporter | undefined;

function connect(url: string) {
  const created = nodemailer.createTransport({ url, connectionTimeout: 20_000, greetingTimeout: 20_000, socketTimeout: 60_000 } as TransportOptions);
  // After a cut connection nodemailer reports the same error whether or not the text was on its way. The text is
  // read only once the server has asked for it, so this notes the moment.
  created.use("stream", (mail, done) => {
    const data = mail.data as { onHandOver?: () => void };
    mail.message.build((error, raw) => {
      if (error) return done(error);
      mail.message.createReadStream = () =>
        new Readable({
          read() {
            data.onHandOver?.();
            this.push(raw);
            this.push(null);
          },
        }) as ReturnType<typeof mail.message.createReadStream>;
      done();
    });
  });
  return created;
}

export async function sendMail(mail: Mail) {
  const { SMTP_URL, MAIL_FROM, MAIL_REPLY_TO } = env();
  if (!SMTP_URL || !MAIL_FROM) throw new MailError("No mail server is set up.", false);
  transport ??= connect(SMTP_URL);
  let handedOver = false;
  const message = {
    from: MAIL_FROM,
    replyTo: MAIL_REPLY_TO,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    headers: mail.oneClickUrl ? { "List-Unsubscribe": `<${mail.oneClickUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined,
    onHandOver: () => {
      handedOver = true;
    },
  };
  try {
    await transport.sendMail(message);
  } catch (error) {
    const { message: text, responseCode } = error as { message: string; responseCode?: number };
    throw new MailError(text.replace(/\s+/g, " ").slice(0, 300), handedOver, responseCode);
  }
}

/** Whether trying again is safe and useful. */
export function readMailError(error: unknown): { kind: "retry" | "failed" | "uncertain"; message: string } {
  if (!(error instanceof MailError)) return { kind: "failed", message: String(error).slice(0, 300) };
  const { message, responseCode, handedOver } = error;
  if (responseCode) return { kind: responseCode >= 500 ? "failed" : "retry", message };
  return { kind: handedOver ? "uncertain" : "retry", message };
}
