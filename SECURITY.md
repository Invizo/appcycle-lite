# Security

## Report a problem

Please do not open a public issue. Use **Report a vulnerability** on the **Security** tab of this repository on GitHub. Only
the maintainers can read it there.

Say which version or commit you looked at, how to repeat the problem, and what somebody could do with it. Please leave out
real secrets and the data of other people.

## Which version is supported

Only the newest release gets fixes.

## If you run a copy

- Use https, and set `APP_URL` to the https address. The session cookie is then never sent without it.
- Let only a proxy that you control reach the app, one that sets the visitor's address itself. The limit of sign-in attempts per
  visitor and the matching of partner clicks use that address. The limit per account does not depend on it.
- Keep `.env` out of repositories and in a password manager.
- Leave the database reachable only from the app.
- Backups, the JSON export and read keys all give access to personal data of your stores.
