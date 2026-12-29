import Link from "next/link";
import { Empty, Table } from "@/components/bits";
import { CopyField } from "@/components/form";
import { CLOUD_URL, MAX_PARTNERS } from "@/lib/limits";
import { formatRate, formatTotals } from "@/lib/money";
import { listPartners, partnerLink } from "@/lib/partners";
import { requireOwner } from "@/lib/session";
import { PartnerForm } from "./partner-form";

export const metadata = { title: "Partners" };

export default async function PartnersPage() {
  await requireOwner();
  const partners = await listPartners();
  const active = partners.filter((partner) => !partner.archivedAt);
  const archived = partners.filter((partner) => partner.archivedAt);
  const owed = (kind: "pending" | "payable", { balances }: (typeof partners)[number]) => {
    const totals = balances.filter((balance) => balance[kind]).map((balance) => ({ currency: balance.currency, amountCents: balance[kind] }));
    return totals.length ? formatTotals(totals) : "–";
  };

  return (
    <>
      <div className="head">
        <h1>Partners</h1>
        <p className="hint">{active.length} of {MAX_PARTNERS} active</p>
      </div>
      <p className="lead">Give each partner a link. Stores that install through it are credited to them, and their commission adds up here. You pay it yourself, outside AppCycle Lite.</p>

      {active.length ? (
        <Table label="Active partners" head={["Partner", { text: "Stores", number: true }, { text: "On hold", number: true }, { text: "Payable", number: true }, "Link"]}>
          {active.map((partner) => (
            <tr key={partner.id}>
              <th scope="row">
                <Link href={`/partners/${partner.id}`}>{partner.name}</Link>
                <span className="under">{formatRate(partner.rateBps)}{partner.held ? `, ${partner.held} to decide` : ""}</span>
              </th>
              <td className="number">{partner.stores}</td>
              <td className="number">{owed("pending", partner)}</td>
              <td className="number">{owed("payable", partner)}</td>
              <td><CopyField value={partnerLink(partner.code)} label={`${partner.name}'s link`} /></td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty title="No partners yet"><p>Agencies, creators and other apps can send you stores. Add the first one below.</p></Empty>
      )}

      <section aria-labelledby="add">
        <h2 id="add">Add a partner</h2>
        {active.length < MAX_PARTNERS ? (
          <PartnerForm />
        ) : (
          <p>
            You have {MAX_PARTNERS} active partners, which is the limit of AppCycle Lite. Archive one to make room, or <a href={CLOUD_URL}>move to the cloud</a>, which also has a portal where partners see their own numbers.
          </p>
        )}
      </section>

      {archived.length > 0 && (
        <section aria-labelledby="archived">
          <h2 id="archived">Archived</h2>
          <ul className="plain">
            {archived.map((partner) => <li key={partner.id}><Link href={`/partners/${partner.id}`}>{partner.name}</Link></li>)}
          </ul>
        </section>
      )}
    </>
  );
}
