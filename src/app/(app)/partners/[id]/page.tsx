import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Table } from "@/components/bits";
import { ActionForm, ConfirmSubmit, CopyField, Field, FormMessage, Submit } from "@/components/form";
import { addMs, DAY, formatDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { balances } from "@/lib/ledger";
import { formatMoney, formatRate } from "@/lib/money";
import { partnerLink } from "@/lib/partners";
import { CLICK_DAYS } from "@/lib/limits";
import { requireOwner } from "@/lib/session";
import { archivePartner, decide, payPartner } from "../../actions";
import { PartnerForm } from "../partner-form";

type Props = { params: Promise<{ id: string }> };

const load = cache(async (id: string) => {
  await requireOwner();
  return db.partner.findUnique({
    where: { id },
    include: {
      _count: { select: { clicks: { where: { createdAt: { gte: addMs(new Date(), -CLICK_DAYS * DAY) } } } } },
      referrals: { orderBy: { createdAt: "desc" }, include: { store: { select: { id: true, name: true } } } },
      ledger: { orderBy: { createdAt: "desc" }, include: { payout: { select: { paidAt: true } }, revenueEvent: { select: { occurredAt: true, amountCents: true, store: { select: { id: true, name: true } } } } } },
      payouts: { orderBy: { paidAt: "desc" } },
    },
  });
});

export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: (await load((await params).id))?.name ?? "Partner" });

const LINES = 100;

export default async function PartnerPage({ params }: Props) {
  const partner = await load((await params).id);
  if (!partner) notFound();
  const now = new Date();
  const held = partner.referrals.filter((referral) => referral.status === "HELD");
  const credited = partner.referrals.filter((referral) => referral.status === "CREDITED").length;
  const totals = balances(partner.ledger, now);

  return (
    <>
      <p className="back"><Link href="/partners">All partners</Link></p>
      <div className="head">
        <h1>{partner.name}</h1>
        {partner.archivedAt && <span className="state uninstalled">Archived</span>}
      </div>
      <p className="lead">
        {partner._count.clicks} {partner._count.clicks === 1 ? "click" : "clicks"} in the last {CLICK_DAYS} days, {credited} {credited === 1 ? "store" : "stores"} credited, {formatRate(partner.rateBps)} commission.
      </p>
      <div className="narrow"><CopyField value={partnerLink(partner.code)} label={`${partner.name}'s link`} /></div>
      {partner.archivedAt && <p className="hint">The link still leads to your listing, but it credits nobody.</p>}

      {held.length > 0 && (
        <section aria-labelledby="held">
          <h2 id="held">Waiting for your decision</h2>
          <p>Your app sent this partner&apos;s code with these installs, but nobody clicked the link before. Approve one if you know the partner sent the store.</p>
          <ul className="todo">
            {held.map((referral) => (
              <li key={referral.id}>
                <span>{referral.store ? <Link href={`/stores/${referral.store.id}`}>{referral.store.name}</Link> : "A deleted store"}, {formatDay(referral.createdAt)}</span>
                <ActionForm action={decide} className="row">
                  <input type="hidden" name="id" value={referral.id} />
                  <Submit name="decision" value="approve" className="button small primary" busy="One moment…">Approve</Submit>
                  <Submit name="decision" value="reject" className="button small" busy="One moment…">Reject</Submit>
                  <FormMessage />
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="commission">
        <h2 id="commission">Commission</h2>
        {totals.length ? (
          totals.map((balance) => (
            <div key={balance.currency} className="balance">
              <dl className="figures">
                <div><dt>Payable now</dt><dd>{formatMoney(balance.payable, balance.currency)}</dd></div>
                <div><dt>On hold</dt><dd>{formatMoney(balance.pending, balance.currency)}</dd></div>
                <div><dt>Paid so far</dt><dd>{formatMoney(balance.paid, balance.currency)}</dd></div>
              </dl>
              {balance.payable < 0 && <p className="hint">Refunds of stores that were paid out already. The next commission makes up for them.</p>}
              {balance.payable > 0 && (
                <ActionForm action={payPartner} className="stack narrow">
                  <input type="hidden" name="id" value={partner.id} />
                  <input type="hidden" name="currency" value={balance.currency} />
                  <Field label="Reference" name="reference" autoComplete="off" hint="For example the number of your bank transfer." />
                  <ConfirmSubmit question={`Have you sent ${formatMoney(balance.payable, balance.currency)} to ${partner.name}? This only writes it down. No money moves.`} confirm="Yes, I paid it">
                    Mark {formatMoney(balance.payable, balance.currency)} as paid
                  </ConfirmSubmit>
                  <FormMessage />
                </ActionForm>
              )}
            </div>
          ))
        ) : (
          <p className="hint">None yet. Each charge of a credited store adds a line here.</p>
        )}
        {partner.ledger.length > 0 && (
          <Table label="Commission lines" head={["Date", "Store", { text: "Store paid", number: true }, { text: "Commission", number: true }, "Status"]}>
            {partner.ledger.slice(0, LINES).map((line) => (
              <tr key={line.id}>
                <td className="date">{formatDay(line.revenueEvent.occurredAt)}</td>
                <td>{line.revenueEvent.store ? <Link href={`/stores/${line.revenueEvent.store.id}`}>{line.revenueEvent.store.name}</Link> : "Deleted store"}</td>
                <td className="number">{formatMoney(line.revenueEvent.amountCents, line.currency)}</td>
                <td className="number">{formatMoney(line.amountCents, line.currency)}</td>
                <td>{line.payout ? `Paid ${formatDay(line.payout.paidAt)}` : line.payableAt <= now ? "Payable" : `On hold until ${formatDay(line.payableAt)}`}</td>
              </tr>
            ))}
          </Table>
        )}
        {partner.ledger.length > LINES && <p className="hint">These are the latest {LINES}. The JSON export in Settings has all of them.</p>}
      </section>

      {partner.payouts.length > 0 && (
        <section aria-labelledby="payouts">
          <h2 id="payouts">Payouts</h2>
          <Table label="Payouts" head={["Date", { text: "Amount", number: true }, "Reference"]}>
            {partner.payouts.map((payout) => (
              <tr key={payout.id}>
                <td className="date">{formatDay(payout.paidAt)}</td>
                <td className="number">{formatMoney(payout.amountCents, payout.currency)}</td>
                <td>{payout.reference ?? "–"}</td>
              </tr>
            ))}
          </Table>
        </section>
      )}

      <section aria-labelledby="terms">
        <h2 id="terms">Terms</h2>
        <p>Stores already credited keep the terms they started with.</p>
        <PartnerForm partner={partner} />
      </section>

      <section aria-labelledby="archive">
        <h2 id="archive">{partner.archivedAt ? "Bring back" : "Archive"}</h2>
        <p>{partner.archivedAt ? "The link starts to credit stores again." : "The link stops crediting new stores. Stores sent so far keep earning, and nothing is deleted."}</p>
        <ActionForm action={archivePartner} className="stack">
          <input type="hidden" name="id" value={partner.id} />
          <input type="hidden" name="archived" value={String(!partner.archivedAt)} />
          <div><Submit className="button" busy="One moment…">{partner.archivedAt ? "Bring back" : "Archive"} {partner.name}</Submit></div>
          <FormMessage />
        </ActionForm>
      </section>
    </>
  );
}
