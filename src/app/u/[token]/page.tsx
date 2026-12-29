import { ActionForm, FormMessage, Submit } from "@/components/form";
import { Entry } from "@/components/entry";
import { db } from "@/lib/db";
import { readUnsubscribeToken } from "@/lib/emails";
import { confirmUnsubscribe } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Unsubscribe" };

export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const hash = readUnsubscribeToken(token);
  if (!hash) return <Entry title="This link does not work" lead="Copy the whole address from the email, or reply to the email and ask to be taken off." />;
  const [app, done] = await Promise.all([db.app.findUnique({ where: { id: 1 }, select: { name: true } }), db.suppression.findUnique({ where: { emailHash: hash } })]);
  const name = app?.name ?? "this app";
  if (done) return <Entry title="You are unsubscribed" lead={`${name} sends no more automatic emails to this address.`} />;
  return (
    <Entry title={`Stop emails from ${name}?`} lead="This ends the automatic emails to the address this link was sent to.">
      <ActionForm action={confirmUnsubscribe} className="stack">
        <input type="hidden" name="token" value={token} />
        <FormMessage />
        <Submit busy="One moment…">Unsubscribe</Submit>
      </ActionForm>
    </Entry>
  );
}
