import { Table } from "@/components/bits";
import { ActionForm, ConfirmSubmit, Field, FormMessage, Submit } from "@/components/form";
import { formatDay, formatTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { CLOUD_URL, MAX_PARTNERS, REPOSITORY_URL } from "@/lib/limits";
import { missingMailSettings } from "@/lib/mailer";
import { requireApp } from "@/lib/session";
import { sourceUrl, VERSION } from "@/lib/version";
import { addKey, eraseEverything, revokeKey, saveApp, savePassword } from "../actions";
import { MailMissing } from "../emails/mail-missing";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { app, owner } = await requireApp();
  const keys = await db.apiKey.findMany({ where: { revokedAt: null }, orderBy: { createdAt: "asc" } });
  const missing = missingMailSettings();
  const guide = (name: string) => `${REPOSITORY_URL}/blob/main/docs/${name}.md`;

  return (
    <div className="settings">
      <h1>Settings</h1>

      <section aria-labelledby="app">
        <h2 id="app">App</h2>
        <ActionForm action={saveApp} className="stack">
          <div className="grid">
            <Field label="Name" name="name" defaultValue={app.name} autoComplete="off" />
            <Field label="Shopify App Store listing" name="listing" defaultValue={`https://apps.shopify.com/${app.listingHandle}`} hint="Partner links lead here, and the listing check reads this page." />
            <Field label="Slug" name="slug" defaultValue={app.slug} autoComplete="off" spellCheck={false} hint="What your app sends as appSlug. Requests with another one are refused." />
            <Field label="Shopify app ID" name="shopifyAppId" defaultValue={app.shopifyAppId ?? ""} inputMode="numeric" autoComplete="off" hint="Optional. If it is set, requests with another appId are refused." />
          </div>
          <Field label="Postal address" name="postalAddress" multiline rows={3} defaultValue={app.postalAddress} hint="Shown at the bottom of each email." />
          <FormMessage />
          <div><Submit>Save</Submit></div>
        </ActionForm>
      </section>

      <section aria-labelledby="keys">
        <h2 id="keys">Keys</h2>
        <p>
          A tracking key lets your app send events (<a href={guide("tracking")}>guide</a>). A read key lets a script or an assistant read your data through the API or MCP (<a href={guide("api-and-mcp")}>guide</a>).
        </p>
        {keys.length > 0 && (
          <Table label="Keys" head={["Name", "For", "Starts with", "Last used", ""]}>
            {keys.map((key) => (
              <tr key={key.id}>
                <th scope="row">{key.label}<span className="under">Made {formatDay(key.createdAt)}</span></th>
                <td>{key.kind === "TRACKING" ? "Tracking" : "Reading"}</td>
                <td><code>{key.prefix}…</code></td>
                <td className="date">{key.lastUsedAt ? formatTime(key.lastUsedAt) : "Never"}</td>
                <td>
                  <ActionForm action={revokeKey}>
                    <input type="hidden" name="id" value={key.id} />
                    <ConfirmSubmit question={`Whatever uses ${key.label} stops working at once.`} confirm="Revoke" danger>Revoke</ConfirmSubmit>
                  </ActionForm>
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ActionForm action={addKey} className="stack narrow">
          <fieldset className="choice">
            <legend>New key</legend>
            <label><input type="radio" name="kind" value="TRACKING" defaultChecked /> For tracking</label>
            <label><input type="radio" name="kind" value="READ" /> For reading</label>
          </fieldset>
          <Field label="Name" name="label" autoComplete="off" hint="Where it is used, so you know what stops when you revoke it." />
          <FormMessage />
          <div><Submit className="button" busy="Making it…">Make key</Submit></div>
        </ActionForm>
      </section>

      <section aria-labelledby="mail">
        <h2 id="mail">Mail server</h2>
        {missing.length ? <MailMissing missing={missing} /> : <p>Emails go out as {env().MAIL_FROM}. The mail server is part of your server&apos;s settings, so its password is not in the database or an export.</p>}
      </section>

      <section aria-labelledby="password">
        <h2 id="password">Password</h2>
        <ActionForm action={savePassword} className="stack narrow" clearWhenDone>
          <input type="hidden" name="username" autoComplete="username" value={owner.email} />
          <Field label="Current password" name="current" type="password" autoComplete="current-password" />
          <Field label="New password" name="next" type="password" autoComplete="new-password" hint="At least 10 characters." />
          <FormMessage />
          <div><Submit className="button">Change password</Submit></div>
        </ActionForm>
      </section>

      <section aria-labelledby="data">
        <h2 id="data">Your data</h2>
        <p>The JSON file holds everything, except passwords and keys. The CSV file holds your stores in the columns that the import of <a href={CLOUD_URL}>AppCycle&apos;s cloud</a> reads; its revenue column counts US dollars only.</p>
        <p className="row">
          <a className="button" href="/export/data.json" download>Download everything (JSON)</a>
          <a className="button" href="/export/stores.csv" download>Download stores (CSV)</a>
        </p>
        <h3>Delete everything</h3>
        <p>Stores, partners, commission, emails, keys and your account are gone at once, and this copy starts again at setup. There is no way back.</p>
        <ActionForm action={eraseEverything} className="stack narrow">
          <Field label={`Type ${app.name} to confirm`} name="name" autoComplete="off" />
          <FormMessage />
          <div><Submit className="button danger" busy="Deleting…">Delete everything</Submit></div>
        </ActionForm>
      </section>

      <section aria-labelledby="about">
        <h2 id="about">About</h2>
        <p>
          AppCycle Lite {VERSION}, free software under the <a href={`${REPOSITORY_URL}/blob/main/LICENSE`}>GNU AGPL 3.0</a>. <a href={sourceUrl()}>Source code of this copy</a>.
        </p>
        <p className="hint">Lite covers one app, {MAX_PARTNERS} active partners and three emails. It sends nothing about you or your stores to us.</p>
      </section>
    </div>
  );
}
