import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { State, Timeline } from "@/components/bits";
import { ActionForm, ConfirmSubmit, Field, FormMessage, Submit } from "@/components/form";
import { formatDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { EMAILS, isUnsubscribed } from "@/lib/emails";
import { formatRate, formatTotals } from "@/lib/money";
import { revenueOf, storeState } from "@/lib/stores";
import { requireOwner } from "@/lib/session";
import { addNote, removeStore } from "../../actions";

type Props = { params: Promise<{ id: string }> };

const load = cache(async (id: string) => {
  await requireOwner();
  if (!/^\d{1,9}$/.test(id)) return null;
  return db.store.findUnique({
    where: { id: Number(id) },
    include: { referral: { include: { partner: true } }, events: { orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 200 }, emails: { where: { status: "QUEUED" }, orderBy: { sendAt: "asc" } } },
  });
});

export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await load((await params).id))?.name ?? "Store" });

export default async function StorePage({ params }: Props) {
  const store = await load((await params).id);
  if (!store) notFound();
  const [revenue, unsubscribed] = await Promise.all([revenueOf([store.id]), store.email ? isUnsubscribed(store.email) : false]);
  const state = storeState(store);
  const { referral } = store;

  return (
    <>
      <p className="back"><Link href="/stores">All stores</Link></p>
      <div className="head">
        <h1>{store.name}</h1>
        <State of={state} />
      </div>
      <div className="split">
        <section aria-labelledby="timeline">
          <h2 id="timeline">Timeline</h2>
          <ActionForm action={addNote} className="stack note" clearWhenDone>
            <input type="hidden" name="storeId" value={store.id} />
            <Field label="Add a note" name="text" multiline rows={2} />
            <div className="row">
              <Submit className="button">Add note</Submit>
              <FormMessage />
            </div>
          </ActionForm>
          <Timeline events={store.events} />
          {store.events.length === 200 && <p className="hint">These are the latest 200. The JSON export in Settings has all of them.</p>}
        </section>

        <aside aria-label="About this store">
          <dl className="facts">
            <div><dt>Shop</dt><dd><a href={`https://${store.shop}`} rel="noreferrer">{store.shop}</a></dd></div>
            <div><dt>Email</dt><dd>{store.email ? <a href={`mailto:${store.email}`}>{store.email}</a> : "Not sent by your app"}{unsubscribed && <span className="under">Unsubscribed from automatic emails</span>}</dd></div>
            <div><dt>Plan</dt><dd>{store.plan ?? "Not sent by your app"}</dd></div>
            {state === "trial" && <div><dt>Trial ends</dt><dd>{store.trialEndsAt ? formatDay(store.trialEndsAt) : "No date sent by your app"}</dd></div>}
            <div><dt>Revenue</dt><dd>{formatTotals(revenue.get(store.id) ?? [])}</dd></div>
            <div>
              <dt>Sent by</dt>
              <dd>
                {referral ? <Link href={`/partners/${referral.partner.id}`}>{referral.partner.name}</Link> : "No partner"}
                {referral && <span className="under">{referral.status === "CREDITED" ? `Earns ${formatRate(referral.rateBps)}` : referral.status === "HELD" ? "Waiting for your decision" : `Not credited. ${referral.reason ?? ""}`}</span>}
              </dd>
            </div>
            <div><dt>First installed</dt><dd>{formatDay(store.firstInstalledAt)}</dd></div>
            {store.uninstalledAt && <div><dt>Uninstalled</dt><dd>{formatDay(store.uninstalledAt)}</dd></div>}
            {(store.country || store.timezone) && <div><dt>Place</dt><dd>{[store.country, store.timezone].filter(Boolean).join(", ")}</dd></div>}
            {store.emails.map((email) => <div key={email.id}><dt>Next email</dt><dd>{EMAILS[email.key].name}, {formatDay(email.sendAt)}</dd></div>)}
          </dl>
          <ActionForm action={removeStore} className="stack">
            <input type="hidden" name="shop" value={store.shop} />
            <ConfirmSubmit question={`Delete ${store.name} with its timeline and emails? Commission your partner earned stays.`} confirm="Delete store" danger>
              Delete this store
            </ConfirmSubmit>
            <FormMessage />
          </ActionForm>
        </aside>
      </div>
    </>
  );
}
