import Link from "next/link";
import { Empty, Table } from "@/components/bits";
import { ActionForm, FormMessage, Submit } from "@/components/form";
import { fixes, SOURCES, type Audit, type Source } from "@/lib/audit/rules";
import { formatTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { CLOUD_URL } from "@/lib/limits";
import { requireApp } from "@/lib/session";
import { audit as runAudit } from "../actions";

export const metadata = { title: "Listing" };

function SourceNote({ source }: { source: Source }) {
  const { label, url } = SOURCES[source];
  return url ? <a href={url} rel="noreferrer">{label}</a> : <>{label}</>;
}

type Search = Promise<{ run?: string | string[] }>;

export default async function ListingPage({ searchParams }: { searchParams: Search }) {
  const { app } = await requireApp();
  const wanted = (await searchParams).run;
  const runs = await db.auditRun.findMany({ orderBy: { createdAt: "desc" }, take: 20 });
  const run = runs.find((candidate) => candidate.id === wanted) ?? runs[0];
  const result = run?.result as unknown as Audit | undefined;
  const listing = `https://apps.shopify.com/${app.listingHandle}`;
  const open = result ? fixes(result.checks) : [];
  const met = result?.checks.filter((check) => !check.fix) ?? [];

  return (
    <>
      <h1>Listing</h1>
      <p className="lead">
        Reads <a href={listing} rel="noreferrer">your public listing</a> once and checks it against what Shopify publishes for developers, plus some advice of our own.
      </p>
      <ActionForm action={runAudit} className="row">
        <Submit busy="Reading the page…">{run ? "Check again" : "Check my listing"}</Submit>
        <FormMessage />
      </ActionForm>

      {run && result ? (
        <>
          <p className="score">
            <strong>{run.score}</strong> of 100
            <span className="under">{result.name}, {formatTime(run.createdAt)}</span>
          </p>
          <section aria-labelledby="fix">
            <h2 id="fix">{open.length ? "To change, most points first" : "Nothing to change"}</h2>
            {open.length > 0 && (
              <ol className="checks">
                {open.map((check) => (
                  <li key={check.id}>
                    <div className="check-head">
                      <h3>{check.title}</h3>
                      <span className="points">+{check.points - check.earned}</span>
                    </div>
                    <p>{check.fix}</p>
                    <p className="hint">{check.found}. <SourceNote source={check.source} /></p>
                  </li>
                ))}
              </ol>
            )}
          </section>
          {met.length > 0 && (
            <details>
              <summary>{met.length} {met.length === 1 ? "check is" : "checks are"} fine</summary>
              <ul className="met">
                {met.map((check) => <li key={check.id}><strong>{check.title}</strong><span className="hint">{check.found}. <SourceNote source={check.source} /></span></li>)}
              </ul>
            </details>
          )}
          <p className="hint">The score only looks at your own page. How you compare with other apps needs data about them, which is part of <a href={CLOUD_URL}>AppCycle&apos;s cloud</a>.</p>
          {runs.length > 1 && (
            <section aria-labelledby="earlier">
              <h2 id="earlier">Earlier results</h2>
              <Table label="Earlier results" head={["Time", { text: "Score", number: true }]}>
                {runs.map((item) => (
                  <tr key={item.id} aria-current={item.id === run.id ? "true" : undefined}>
                    <td><Link href={`/listing?run=${item.id}`}>{formatTime(item.createdAt)}</Link></td>
                    <td className="number">{item.score}</td>
                  </tr>
                ))}
              </Table>
            </section>
          )}
        </>
      ) : (
        <Empty title="Not checked yet"><p>One page is read from apps.shopify.com, and only when you press the button.</p></Empty>
      )}
    </>
  );
}
