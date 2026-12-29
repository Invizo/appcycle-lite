# Release notes

## 0.1.2

- **No usage reports from Prisma**: the database tool inside told its maker its version and your system at every start.
  That is off now. Lite itself never sent anything.
- The install command fetches the newest image even if an older one is still on your machine.

## 0.1.1

- **One command to install**: it downloads a small package, makes the keys and starts the finished image, so nothing is
  built on your machine. Run it again to update.
- **A zip to download** with every release, for people who would rather unpack it themselves.
- `tools/lite.sh update` for downloaded copies.

## 0.1.0

The first public version.

- **Stores**: one record per store with a timeline, from requests that are the same as for AppCycle's cloud.
- **Partners**: up to 10 active partners with links, attribution by click, a commission ledger with refunds, and a record of payouts.
- **Emails**: welcome, trial ending and win-back through your own mail server, with preview, test and unsubscribe.
- **Listing**: a check of your own Shopify App Store page with the source of each rule.
- **API and MCP server** that only read.
- **Your data**: export as JSON and CSV, deletion of one store or everything.
- **Docker and Coolify** files.
