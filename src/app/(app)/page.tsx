import Link from "next/link";
import { Empty, Timeline } from "@/components/bits";
import { Connect } from "@/components/connect";
import { addMs, DAY, formatDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatMoney, formatTotals } from "@/lib/money";
import { listPartners } from "@/lib/partners";
import { requireApp } from "@/lib/session";
import { overview } from "@/lib/stores";

export const metadata = { title: "Today" };

export default async function TodayPage() {
  const { app } = await requireApp();
  const now = new Date();
  const [numbers, partners, troubled, events, stores] = await Promise.all([
    overview(now),
    listPartners(),
    db.emailJob.findMany({ where: { status: { in: ["FAILED", "UNCERTAIN"] }, sendAt: { gte: addMs(now, -7 * DAY) } }, select: { id: true } }),
    db.storeEvent.findMany({ orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: 12, include: { store: { select: { id: true, name: true } } } }),
    db.store.count(),
  ]);

  if (!stores) {
    return (
      <>
        <h1>Connect {app.name}</h1>
        <p className="lead">Your app tells this copy when a store installs, uninstalls or pays. Send the first install and it shows up here.</p>
        <Connect slug={app.slug} />
      </>
    );
  }

  const held = partners.filter((partner) => partner.held);
  const owed = partners.flatMap((partner) => partner.balances.filter((balance) => balance.payable > 0).map((balance) => ({ partner, balance })));
  const todo = [
    ...held.map((partner) => ({ key: `held-${partner.id}`, href: `/partners/${partner.id}`, title: `${partner.held === 1 ? "A store" : `${partner.held} stores`} came with the code of ${partner.name}, but without a click`, action: "Decide" })),
    ...numbers.trialsEnding.map((store) => ({ key: `trial-${store.id}`, href: `/stores/${store.id}`, title: `${store.name}'s trial ends on ${formatDay(store.trialEndsAt!)}`, action: "Open store" })),
    ...owed.map(({ partner, balance }) => ({ key: `owed-${partner.id}-${balance.currency}`, href: `/partners/${partner.id}`, title: `${formatMoney(balance.payable, balance.currency)} commission is payable to ${partner.name}`, action: "Record payout" })),
    ...(troubled.length ? [{ key: "emails", href: "/emails#log", title: `${troubled.length === 1 ? "One email" : `${troubled.length} emails`} did not go out properly this week`, action: "See why" }] : []),
  ];
  const { last30Days } = numbers;

  return (
    <>
      <h1>Today</h1>
      <p className="lead">
        {app.name} is installed on {numbers.installed} {numbers.installed === 1 ? "store" : "stores"}, {numbers.trials} of them on trial.
      </p>

      <section aria-labelledby="todo">
        <h2 id="todo">Needs you</h2>
        {todo.length ? (
          <ul className="todo">
            {todo.map((item) => (
              <li key={item.key}>
                <span>{item.title}</span>
                <Link href={item.href} className="button small">{item.action}</Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">Nothing. Trials that end within seven days, payable commission and failed emails will be listed here.</p>
        )}
      </section>

      <section aria-labelledby="month">
        <h2 id="month">Last 30 days</h2>
        <dl className="figures">
          <div><dt>New stores</dt><dd>{last30Days.newInstalls}</dd></div>
          <div><dt>Uninstalled</dt><dd>{last30Days.uninstalls}</dd></div>
          <div><dt>Revenue</dt><dd>{formatTotals(last30Days.revenue)}</dd></div>
          <div><dt>Of that through partners</dt><dd>{formatTotals(last30Days.partnerRevenue)}</dd></div>
        </dl>
      </section>

      <section aria-labelledby="latest">
        <h2 id="latest">Latest</h2>
        {events.length ? <Timeline events={events} /> : <Empty title="No events yet"><p>They appear as your app sends them.</p></Empty>}
      </section>
    </>
  );
}
