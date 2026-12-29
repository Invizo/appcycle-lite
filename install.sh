#!/usr/bin/env bash
# Downloads AppCycle Lite into the folder "appcycle-lite" here and starts it with Docker:
#
#   curl -fsSL https://github.com/Invizo/appcycle-lite/releases/latest/download/install.sh | bash
#
# Run it again in the same place to update. Your settings (.env), backups and data stay.
# It needs no root rights and installs nothing else. LITE_DIR changes the folder, LITE_PORT the port.
set -euo pipefail

# Everything is in one function, so a download that breaks off halfway runs nothing.
main() {
  local url=${LITE_DOWNLOAD:-https://github.com/Invizo/appcycle-lite/releases/latest/download/appcycle-lite.tar.gz}
  local dir=${LITE_DIR:-appcycle-lite} missing=() tool

  for tool in curl tar openssl docker; do command -v "$tool" > /dev/null || missing+=("$tool"); done
  if ((${#missing[@]})); then stop "Please install first: ${missing[*]}. Docker is at https://docs.docker.com/get-docker/"; fi
  docker compose version > /dev/null 2>&1 || stop "Docker Compose v2 is missing: https://docs.docker.com/compose/install/"
  docker info > /dev/null 2>&1 || stop "Docker does not answer. Start it, or add your user to the group docker, and try again."

  if [[ -e "$dir" && ! -f "$dir/tools/lite.sh" ]]; then stop "The folder $dir exists and is not AppCycle Lite. Set LITE_DIR to another name."; fi
  if [[ -d "$dir/.git" ]]; then stop "The folder $dir is a copy of the source code. Update it with: git pull && tools/lite.sh up"; fi

  local update=
  if [[ -d "$dir" ]]; then update=1; fi
  temporary=$(mktemp -d)
  trap 'rm -rf "$temporary"' EXIT
  echo "Downloading AppCycle Lite ..."
  curl -fsSL "$url" | tar -xz -C "$temporary"
  mkdir -p "$dir"
  cp -R "$temporary/appcycle-lite/." "$dir/"

  # The script itself came in through standard input, so what follows must not read from it.
  if [[ -n $update ]]; then "$dir/tools/lite.sh" update < /dev/null; else "$dir/tools/lite.sh" up < /dev/null; fi
  echo "It is in the folder $dir. There, tools/lite.sh down stops it and tools/lite.sh backup makes a backup."
}

stop() {
  echo "$1" >&2
  exit 1
}

main "$@"
