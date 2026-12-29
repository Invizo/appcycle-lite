#!/usr/bin/env bash
# AppCycle Lite with Docker. Needs Docker with Compose v2 and openssl.
#
#   tools/lite.sh up               make .env if there is none, build, start, and print the address
#   tools/lite.sh down             stop it; the data stays
#   tools/lite.sh logs             follow what it writes
#   tools/lite.sh backup           write the database to backups/
#   tools/lite.sh reset-password   print a new password for the owner
set -euo pipefail
cd "$(dirname "$0")/.."

value() { sed -n "s/^$1=//p" .env | tail -n 1; }

make_settings() {
  [[ -f .env ]] && return
  local secret code password port=${LITE_PORT:-3020}
  secret=$(openssl rand -hex 32)
  code=$(openssl rand -hex 6)
  password=$(openssl rand -hex 24)
  # Readable for you only, because it holds every key.
  (umask 077; : > .env.new)
  {
    sed -e "s/^APP_URL=.*/APP_URL=http:\/\/localhost:$port/" -e "s/^APP_SECRET=.*/APP_SECRET=$secret/" -e "s/^SETUP_CODE=.*/SETUP_CODE=$code/" .env.example
    printf '\n# The password of the database that compose.yaml starts.\nPOSTGRES_PASSWORD=%s\n# The port on this machine.\nLITE_PORT=%s\n' "$password" "$port"
  } > .env.new
  mv .env.new .env
  echo "Made .env with new random keys. Keep a copy of it in a safe place."
}

case "${1:-}" in
  up)
    make_settings
    docker compose up -d --build --wait || {
      docker compose logs --tail 30 app
      exit 1
    }
    echo
    echo "AppCycle Lite runs at $(value APP_URL)"
    echo "Setup code, needed once: $(value SETUP_CODE)"
    ;;
  down) docker compose down ;;
  logs) docker compose logs -f app ;;
  backup)
    mkdir -p backups
    file="backups/appcycle-lite-$(date +%Y-%m-%d-%H%M%S).dump"
    (umask 077; : > "$file.part")
    docker compose exec -T db pg_dump -U appcycle -Fc appcycle > "$file.part"
    mv "$file.part" "$file"
    echo "Wrote $file. It holds personal data of your stores."
    ;;
  reset-password) docker compose exec -T app node tools/reset-password.mjs ;;
  *)
    sed -n '4,8s/^# *//p' "$0"
    exit 1
    ;;
esac
