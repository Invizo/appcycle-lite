# Connect your app

Your app's server sends a request when a store installs, uninstalls or pays. The requests are the same as for
[AppCycle's cloud](https://appcycle.app), so moving there later means a new address and a new key.

Make a tracking key under **Settings, Keys** and send it as `Authorization: Bearer YOUR_KEY`. It can also stand in the body as
`api_key`. Call from your server, never from a browser, because whoever has the key can send events.

```ts
const send = (path: string, body: object) =>
  fetch(`${process.env.APPCYCLE_URL}/api/v1/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.APPCYCLE_KEY}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
```

## A store installs or signs in

`POST /api/v1/merchants/install`

Send it after each sign-in of a store. The first one counts as the install; later ones refresh the record. A field you leave out
keeps its value.

```ts
await send("merchants/install", {
  appSlug: "your-app",
  shop: "example.myshopify.com",
  merchantName: "Example Store",
  email: "owner@example.com",
  planName: "Pro",
  country: "US",
  timezone: "America/New_York",
  trialEndsAt: "2027-02-01T00:00:00Z",
  XFF: visitorAddress,
});
```

| Field                            | Meaning                                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------------------------- |
| `shop`                           | The only one that is required. `shopName` works too                                                |
| `appSlug`, `appId`               | If you send them, they have to match Settings. This copy covers one app                            |
| `merchantName`, `email`          | Without an email address, the store gets no emails                                                 |
| `planName`                       | Any text. A change appears on the timeline                                                         |
| `status`                         | `trial` or `active`. You can leave it out if you send `trialEndsAt`                                 |
| `trialEndsAt`                    | When the trial ends. Send `null`, or `status: "active"`, once the store chose a plan. Lite only     |
| `XFF`                            | The merchant's address from `X-Forwarded-For`, for partner links                                   |
| `affiliateClickId`               | The id of a partner click, if you know it                                                          |
| `affiliateCode`                  | A partner's code. Without a click it waits for your decision                                       |

The answer is `{ "ok": true, "merchantId": 12, ... }`.

`POST /api/v1/merchants/ingest/batch` takes up to 500 of these at once as `{ "merchants": [ ... ] }`, for your existing stores. It
never sends the welcome email.

## Partner links

A partner's link looks like `https://apps.example.com/r/CODE`. It records the click, without the visitor's address in readable
form, and leads to your listing. An install is credited to

1. the click with the id you sent, for 30 days, or
2. the latest click from the same address, for two hours.

For the second one, save the merchant's address when they first reach your app, and send it as `XFF`:

```ts
const visitorAddress = request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip") ?? undefined;
```

The first partner keeps a store for life. A store that had the app before the click earns no commission, and neither does a
partner's own store.

## A store uninstalls

`POST /api/v1/merchants/uninstall`, from Shopify's `app/uninstalled` webhook:

```ts
await send("merchants/uninstall", { appSlug: "your-app", shop: "example.myshopify.com", reason: "Too expensive" });
```

`reason` is optional.

## A store pays, or gets a refund

`POST /api/v1/affiliate/revenue`

```ts
await send("affiliate/revenue", {
  appSlug: "your-app",
  shop: "example.myshopify.com",
  eventId: "gid://partners/AppSubscriptionSale/1",
  amount: 29,
  currency: "USD",
  revenueType: "app_subscription",
  occurredAt: "2027-02-01T00:00:00Z",
});
```

Each `eventId` counts once, so it is safe to send one again. A refund is a negative `amount`; put the `eventId` of the charge into
`refundOfEventId`, and the partner's commission goes back at the same rate. Currencies are never added together.

Whether you send what the store paid or what is left after Shopify's share is up to you. Commission is a share of the amount you
send.

## Shopify asks you to delete a store

`POST /api/v1/merchants/delete`, from the `shop/redact` webhook:

```ts
await send("merchants/delete", { shop: "example.myshopify.com" });
```

The store, its timeline and its emails are deleted. Amounts and commission stay without saying whose they were, so your partners'
balances remain right. This request exists in Lite only.

## Answers

| Status | Meaning                                                     |
| ------ | ----------------------------------------------------------- |
| 400    | Something is wrong with the payload; `issues` names the field |
| 401    | No valid tracking key                                       |
| 404    | An uninstall for a store that is not here                   |
| 413    | Too large                                                   |

After a timeout or a 5xx, send the same request again. None of them counts twice.
