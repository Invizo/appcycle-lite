import Link from "next/link";
import { Empty, State, Table } from "@/components/bits";
import { formatDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatTotals } from "@/lib/money";
import { revenueOf, STORE_VIEWS, storeState, storeWhere, type StoreView } from "@/lib/stores";
import { requireOwner } from "@/lib/session";

export const metadata = { title: "Stores" };

const PER_PAGE = 50;
const LABELS: Record<StoreView, string> = { installed: "Installed", trial: "On trial", uninstalled: "Uninstalled" };

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function StoresPage({ searchParams }: { searchParams: Search }) {
  await requireOwner();
  const query = await searchParams;
  const read = (name: string) => (typeof query[name] === "string" ? query[name].trim() : "");
  const search = read("q").slice(0, 200);
  const view = STORE_VIEWS.find((name) => name === read("view"));
  const partnerId = read("partner") || undefined;
  const page = Math.max(1, Math.floor(Number(read("page"))) || 1);

  const where = storeWhere({ search, view, partnerId });
  const [stores, total, partners] = await Promise.all([
    db.store.findMany({ where, orderBy: [{ installedAt: "desc" }, { id: "desc" }], skip: (page - 1) * PER_PAGE, take: PER_PAGE, include: { referral: { include: { partner: { select: { id: true, name: true } } } } } }),
    db.store.count({ where }),
    db.partner.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const revenue = await revenueOf(stores.map((store) => store.id));
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const filtered = Boolean(search || view || partnerId);
  const link = (target: number) => `/stores?${new URLSearchParams(Object.entries({ q: search, view: view ?? "", partner: partnerId ?? "", page: String(target) }).filter(([, value]) => value))}`;

  return (
    <>
      <div className="head">
        <h1>Stores</h1>
        <p className="hint">{total} {total === 1 ? "store" : "stores"}{filtered ? " match" : ""}</p>
      </div>
      <form className="filters" role="search">
        <div className="field">
          <label htmlFor="q">Name, domain or email</label>
          <input id="q" name="q" type="search" defaultValue={search} />
        </div>
        <div className="field">
          <label htmlFor="view">Status</label>
          <select id="view" name="view" defaultValue={view ?? ""}>
            <option value="">All</option>
            {STORE_VIEWS.map((name) => <option key={name} value={name}>{LABELS[name]}</option>)}
          </select>
        </div>
        {partners.length > 0 && (
          <div className="field">
            <label htmlFor="partner">Sent by</label>
            <select id="partner" name="partner" defaultValue={partnerId ?? ""}>
              <option value="">Anyone</option>
              {partners.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}
            </select>
          </div>
        )}
        <button type="submit" className="button">Show</button>
        {filtered && <Link href="/stores" className="clear">Clear</Link>}
      </form>

      {stores.length ? (
        <Table label="Stores" head={["Store", "Status", "Plan", "Sent by", { text: "Revenue", number: true }, "Installed"]}>
          {stores.map((store) => (
            <tr key={store.id}>
              <th scope="row">
                <Link href={`/stores/${store.id}`}>{store.name}</Link>
                {store.name !== store.shop && <span className="under">{store.shop}</span>}
              </th>
              <td>
                <State of={storeState(store)} />
                {storeState(store) === "trial" && store.trialEndsAt && <span className="under">until {formatDay(store.trialEndsAt)}</span>}
              </td>
              <td>{store.plan ?? "–"}</td>
              <td>
                {store.referral && store.referral.status !== "REJECTED" ? <Link href={`/partners/${store.referral.partner.id}`}>{store.referral.partner.name}</Link> : "–"}
                {store.referral?.status === "HELD" && <span className="under">not decided</span>}
              </td>
              <td className="number">{revenue.has(store.id) ? formatTotals(revenue.get(store.id)!) : "–"}</td>
              <td className="date">{formatDay(store.installedAt)}</td>
            </tr>
          ))}
        </Table>
      ) : filtered ? (
        <Empty title="No store matches"><p>Try fewer letters, or <Link href="/stores">show all stores</Link>.</p></Empty>
      ) : (
        <Empty title="No stores yet"><p>They appear when your app sends its first install. <Link href="/">See how to connect it</Link>.</p></Empty>
      )}

      {pages > 1 && (
        <nav className="pages" aria-label="Pages">
          {page > 1 ? <Link href={link(page - 1)} className="button">Newer</Link> : <span />}
          <span>Page {page} of {pages}</span>
          {page < pages ? <Link href={link(page + 1)} className="button">Older</Link> : <span />}
        </nav>
      )}
    </>
  );
}
