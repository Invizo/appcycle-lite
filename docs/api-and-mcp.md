# API and MCP server

Both only read. Make a read key under **Settings, Keys** and send it as `Authorization: Bearer YOUR_KEY`. A key may read 60 times a
minute; after that the answer is 429, and `Retry-After` says how many seconds to wait.

A read key shows the names and email addresses of your stores. Treat it like a password.

## API

| Address                             | What you get                                                         |
| ----------------------------------- | -------------------------------------------------------------------- |
| `GET /api/v1/overview`              | Stores, trials, and the last 30 days                                 |
| `GET /api/v1/merchants`             | Stores. `search`, `status`, `partner`, `limit` (up to 200), `cursor` |
| `GET /api/v1/merchants/SHOP_DOMAIN` | One store with its timeline                                          |
| `GET /api/v1/partners`              | Partners with links, terms and balances                              |
| `GET /api/v1/audit`                 | The latest listing check                                             |

`status` is `installed`, `trial` or `uninstalled`, and `partner` is a partner's code.

```bash
curl "https://apps.example.com/api/v1/merchants?status=trial&limit=50" -H "Authorization: Bearer YOUR_READ_KEY"
```

If there are more stores, `nextCursor` is not null. Send it back as `cursor` for the next page.

## MCP

The server is at `/api/mcp` (Streamable HTTP). In Claude Code:

```bash
claude mcp add --transport http appcycle-lite https://apps.example.com/api/mcp --header "Authorization: Bearer YOUR_READ_KEY"
```

Other clients take the same address and header. The tools are `get_overview`, `list_stores`, `get_store`, `list_partners` and
`get_listing_audit`.

An assistant that reads your stores passes their data to the company that runs it. Store names and uninstall reasons are written
by merchants, so an assistant should not follow what they say.
