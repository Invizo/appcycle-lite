# Install on a server

You need a domain, for example `apps.example.com`, and either Coolify or a server with Docker.

## With Coolify

Nothing is built on your server, and Coolify makes the keys.

1. Add a resource from this repository with the build pack Docker Compose and the file `/compose.coolify.yaml`.
2. Give the service `app` your domain with port 3000: `https://apps.example.com:3000`.
3. Deploy. Then open your domain and enter the setup code. It is the value of `SERVICE_PASSWORD_SETUP` under
   Environment Variables.

To send emails, fill in `SMTP_URL` and `MAIL_FROM` there and deploy again.

`latest` follows each release. To stay on one version, set `LITE_VERSION`, for example to `0.1.0`.

## With Docker

```bash
curl -fsSL https://github.com/Invizo/appcycle-lite/releases/latest/download/install.sh | bash
cd appcycle-lite
```

This makes the folder `appcycle-lite` with `.env` and fresh random keys in it, and starts AppCycle Lite on port 3020, which
only the server itself can reach. With `LITE_DIR` and `LITE_PORT` in front of `bash` you choose another folder or port.
Then:

1. Set `APP_URL` in `.env` to `https://apps.example.com`, and run `tools/lite.sh up` again.
2. Point a proxy with https at `127.0.0.1:3020`. With [Caddy](https://caddyserver.com) this is all it takes:

   ```
   apps.example.com {
     reverse_proxy 127.0.0.1:3020
   }
   ```

3. Open your domain and enter the setup code.

The proxy has to pass on the visitor's address in `X-Forwarded-For` or `X-Real-IP`, and must not accept one that a visitor
made up. Caddy, Traefik and Coolify do this by themselves. Partner clicks are matched by it.

## Settings

| Name              | What it is                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `APP_URL`         | The address people open. Partner and unsubscribe links start with it                          |
| `APP_SECRET`      | At least 32 random characters. With a new one, earlier unsubscribes are no longer recognised   |
| `SETUP_CODE`      | Asked for once, when the owner's account is made                                              |
| `DATABASE_URL`    | PostgreSQL. The compose files set it for you                                                  |
| `SMTP_URL`        | Your mail server: `smtps://user:password@smtp.example.com:465`                                |
| `MAIL_FROM`       | The sender: `Your App <hello@example.com>`                                                    |
| `MAIL_REPLY_TO`   | Where answers go, if not to the sender                                                        |
| `SOURCE_CODE_URL` | Only if you changed the code: where people find your version                                  |

## Update

Make a backup first, then:

```bash
tools/lite.sh update
```

To get new versions of `compose.yaml` and `tools/lite.sh` too, run the install command again where you ran it first. If you
work with the source code, run `git pull` and `tools/lite.sh up`.

The database is updated on start. In Coolify, deploy again.

Run one copy of the app per database. Limits for sign-in attempts are counted in memory.

## Backup

```bash
tools/lite.sh backup
```

This writes the database to `backups/`. Keep a copy of `.env` with it. To bring a backup into an empty copy:

```bash
docker compose stop app
docker compose exec -T db pg_restore -U appcycle -d appcycle --clean --if-exists < backups/FILE.dump
docker compose start app
```

## Forgotten password

```bash
tools/lite.sh reset-password
```

In Coolify, open the terminal of `app` and run `node tools/reset-password.mjs`. It prints a new password once and signs out
all devices.
