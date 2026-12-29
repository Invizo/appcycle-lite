/**
 * Fills an empty copy with invented stores and partners, to look around or take pictures.
 * It refuses to run when there are stores already. Remove everything under Settings, Delete everything.
 */
import { addMs, DAY, HOUR } from "@/lib/dates";
import { db } from "@/lib/db";
import { recordPayout } from "@/lib/ledger";
import { addPartner } from "@/lib/partners";
import { addEvent } from "@/lib/timeline";
import { installSchema, recordInstall, recordRevenue, recordUninstall, revenueSchema } from "@/lib/tracking";

const now = new Date();
const ago = (days: number, hours = 0) => addMs(now, -days * DAY - hours * HOUR);

const app = await db.app.findUnique({ where: { id: 1 } });
if (!app) throw new Error("Open the app and set it up first.");
if (await db.store.count()) throw new Error("There are stores already. Demo data is only for an empty copy.");

const partner = async (name: string, code: string, rate: number, months: number | null) => {
  const saved = await addPartner({ name, email: `${code}@example.com`, code, rate, holdDays: 30, months });
  if ("problem" in saved) throw new Error(`Partner ${name}: ${saved.problem}`);
  return saved.id;
};
const north = await partner("Northlight Studio", "northlight", 20, 12);
const harbor = await partner("Harbor Themes", "harbor", 15, null);

type Demo = { name: string; shop: string; plan: string; days: number; price?: number; charges?: number; click?: string; code?: string; trialDays?: number; left?: [days: number, reason: string]; country: string };
const STORES: Demo[] = [
  { name: "Fern & Kettle", shop: "fern-kettle", plan: "Pro", days: 96, price: 29, charges: 3, click: north, country: "GB" },
  { name: "Oakline Goods", shop: "oakline-goods", plan: "Basic", days: 71, price: 12, charges: 2, country: "US" },
  { name: "Mora Ceramics", shop: "mora-ceramics", plan: "Pro", days: 64, price: 29, charges: 2, click: harbor, country: "SE" },
  { name: "Bluebird Prints", shop: "bluebird-prints", plan: "Basic", days: 40, price: 12, charges: 1, left: [6, "Moving to another platform"], country: "CA" },
  { name: "Tinker Supply", shop: "tinker-supply", plan: "Pro", days: 33, price: 29, charges: 1, click: north, country: "US" },
  { name: "Salt Road Coffee", shop: "salt-road-coffee", plan: "Pro", days: 9, trialDays: 12, click: north, country: "AU" },
  { name: "Little Compass", shop: "little-compass", plan: "Basic", days: 8, trialDays: 13, country: "IE" },
  { name: "Halfmoon Bikes", shop: "halfmoon-bikes", plan: "Basic", days: 3, trialDays: 14, code: "harbor", country: "NL" },
];

for (const demo of STORES) {
  const shop = `${demo.shop}-example.myshopify.com`;
  const installed = ago(demo.days);
  const click = demo.click ? await db.click.create({ data: { partnerId: demo.click, createdAt: addMs(installed, -20 * 60_000) } }) : null;
  const install = { shop, merchantName: demo.name, email: `hello@${demo.shop}.example.com`, plan: demo.plan, country: demo.country };
  await recordInstall(app, installSchema.parse({ ...install, clickId: click?.id, ref: demo.code, trialEndsAt: addMs(installed, (demo.trialDays ?? 14) * DAY) }), installed);
  if (!demo.trialDays) await recordInstall(app, installSchema.parse({ ...install, status: "active" }), addMs(installed, 13 * DAY));
  for (let month = 0; month < (demo.charges ?? 0); month++) {
    const occurredAt = addMs(installed, (14 + month * 30) * DAY);
    await recordRevenue(app, revenueSchema.parse({ shop, eventId: `demo-${demo.shop}-${month}`, amount: demo.price, currency: "USD", revenueType: "app_subscription", occurredAt }));
  }
  if (demo.left) await recordUninstall(app, { shop, reason: demo.left[1] }, ago(demo.left[0]));
}

const fern = await db.store.findUniqueOrThrow({ where: { shop: "fern-kettle-example.myshopify.com" } });
await addEvent(db, fern.id, "note", { text: "Asked for a second language on the order page. Told them it is planned." }, ago(12));
await recordPayout({ partnerId: north, currency: "USD", reference: "Transfer 0001", now: ago(45) });

console.log(`Added ${STORES.length} invented stores and 2 partners.`);
await db.$disconnect();
