<p align="center"><img src="docs/pictures/mark.svg" width="72" height="72" alt=""></p>

<h1 align="center">AppCycle Lite</h1>

<p align="center">
  <strong>A CRM for one Shopify app, on your own server.</strong><br>
  See which partner sent each paying store, and write to a store before its trial ends or after it leaves.
</p>

<p align="center">
  <a href="https://github.com/Invizo/appcycle-lite/actions/workflows/ci.yml"><img src="https://github.com/Invizo/appcycle-lite/actions/workflows/ci.yml/badge.svg" alt="Checks"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/github/v/tag/Invizo/appcycle-lite?label=version" alt="Version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-008060" alt="License AGPL-3.0"></a>
</p>

<p align="center">
  <a href="https://github.com/Invizo/appcycle-lite/releases/latest/download/appcycle-lite.zip"><img src="docs/pictures/download.svg" width="220" height="52" alt="Free download"></a>
</p>

<p align="center">
  <a href="#download">Install with one command</a> ·
  <a href="docs/install.md">Install on a server</a> ·
  <a href="docs/tracking.md">Connect your app</a> ·
  <a href="docs/api-and-mcp.md">API and MCP</a> ·
  <a href="https://github.com/Invizo/appcycle-lite/issues">Report a problem</a>
</p>

![The start page with an example app: what needs a decision today, and the last 30 days](docs/pictures/today.png)

## Download

It is free, and there is no account to make. On a Mac or a Linux server with [Docker](https://docs.docker.com/get-docker/),
paste this:

```bash
curl -fsSL https://github.com/Invizo/appcycle-lite/releases/latest/download/install.sh | bash
```

It makes the folder `appcycle-lite`, creates your keys, starts everything and prints an address and a setup code. Open the
address, enter the code, and the start page shows how to send the first store. You can [read the script](install.sh) before
you run it. It needs Docker Compose v2, `curl` and `openssl`, and no root rights.

Or without the script: **[download the zip](https://github.com/Invizo/appcycle-lite/releases/latest/download/appcycle-lite.zip)**, unpack it, and run
`tools/lite.sh up` in the folder.

| Then                    |                                                          |
| ----------------------- | -------------------------------------------------------- |
| Use it on a domain      | [docs/install.md](docs/install.md), with or without [Coolify](https://coolify.io) |
| Update                  | The same command again, or `tools/lite.sh update`        |
| Stop it, keep the data  | `tools/lite.sh down`                                     |
| Make a backup           | `tools/lite.sh backup`                                   |

## What it does

- **One record per store.** Partner click, install, plan changes, trial, charges, refunds, emails, notes and uninstall
  on one timeline.
- **Partners with a ledger.** Each partner gets a link. Stores that install through it are credited, every charge adds a
  commission line, every refund takes one back, and payouts are written down. You send the money yourself.
- **Three emails through your own mail server.** Welcome, trial ending and win-back. Each is off until you turn it on, and
  each has an unsubscribe link.
- **A check of your App Store listing** against what Shopify publishes for developers, with the source beside each point.
- **A read-only API and MCP server**, so scripts and assistants can ask about your stores.
- **Your data stays yours.** One JSON file has everything, one store or everything can be deleted, and nothing is sent to us.

<table>
  <tr>
    <td width="50%"><img src="docs/pictures/store.png" alt="One store with its timeline from the partner's click to the last charge"></td>
    <td width="50%"><img src="docs/pictures/partner.png" alt="One partner with payable commission, commission on hold and each line"></td>
  </tr>
</table>

The stores in the pictures are invented.

## What it does not do

Lite is a small, complete tool with limits: **one app, 10 active partners, three automatic emails, one user**. There is no
partner portal, no support inbox, and no data about other apps.

[AppCycle's cloud](https://appcycle.app) is the paid product by the same people. It has several apps and team members, a
portal for partners, an inbox with AI answers, email delivery, and keyword and competitor data. Your app talks to both with
the same requests, and the cloud imports the CSV file that Lite writes, so you can start here and move later, or stay.

## Connect your app

One request after each sign-in of a store is enough to start:

```bash
curl http://localhost:3020/api/v1/merchants/install \
  -H "Authorization: Bearer YOUR_TRACKING_KEY" \
  -H "Content-Type: application/json" \
  -d '{"appSlug":"your-app","shop":"example.myshopify.com","merchantName":"Example Store","planName":"Pro"}'
```

[docs/tracking.md](docs/tracking.md) has uninstalls, charges, refunds, trials and partner clicks.

## Where things are

| Path                    | What it holds                                                         |
| ----------------------- | --------------------------------------------------------------------- |
| `src/lib`               | The rules: attribution, ledger, emails, listing check. Start here     |
| `src/app/(app)`         | The pages, and `actions.ts` with everything the owner can change      |
| `src/app/api`           | Tracking, read API and MCP server                                     |
| `prisma/schema.prisma`  | The database, with a comment on each field that needs one             |
| `tests`                 | Rules in `unit`; requests, money and emails against PostgreSQL in `db` |

It is one Next.js process and one PostgreSQL database. Emails are sent by a timer inside that process.

## Contributing and security

To build it yourself, clone this repository and run `tools/lite.sh up`. It builds the image from the source.

[CONTRIBUTING.md](CONTRIBUTING.md) says how to run the checks. Please report security problems privately, as
[SECURITY.md](SECURITY.md) describes.

## License

[AGPL-3.0-only](LICENSE). You may use, change and share it. Whoever lets others use a changed version over a network has to
offer them its source; Settings links to it. Copyright (C) 2026 Invizo and the people who contribute. Parts by others are
listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Shopify is a mark of Shopify Inc., which neither made nor approved this project.
