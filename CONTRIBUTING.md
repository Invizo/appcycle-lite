# Contributing

Thank you for helping. For anything larger than a small fix, please open an issue first, so nobody works on something that
will not be merged.

Lite stays small on purpose: one app, one user, one process. Support, several apps, partner accounts and data about other apps are
part of [AppCycle's cloud](https://appcycle.app) and will not be added here.

## Set up

You need Node 22.12 or newer, pnpm (the version in `package.json`) and Docker.

```bash
pnpm install
docker run -d --name appcycle-lite-db -p 127.0.0.1:5532:5432 \
  -e POSTGRES_USER=appcycle -e POSTGRES_PASSWORD=appcycle -e POSTGRES_DB=appcycle postgres:17
cp .env.example .env     # then fill in APP_SECRET and SETUP_CODE
pnpm db:migrate
pnpm dev                 # http://localhost:3020
```

`pnpm demo` fills an empty copy with invented stores and partners, after you set it up.

## Check a change

```bash
pnpm check
```

It runs lint, types, the text check, and all tests. The database tests start their own PostgreSQL in Docker and remove it.

## Rules

- **Every page and action asks for the owner** with `requireOwner` or `requireApp`. Hiding a button is not a check.
- **Ledger lines are only added**, never changed. A correction is a line of its own.
- **Tests never reach a real service.**
- **No secrets, real addresses or names of people** in files. Use `you@example.com`.
- **Nothing calls home.** Outgoing connections are the owner's mail server and the owner's own listing page.
- Write a test that fails without your change.
- No em dashes in texts, code or documents. `pnpm check:text` looks for them.

## License of your work

What you contribute is under the same license as the project, [AGPL-3.0-only](LICENSE). Only send work that you may license this way.
