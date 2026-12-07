#!/bin/sh
# Copies the mod into Herdr's home and checks it. Run again after a `git pull`.
set -e
cd "$(dirname "$0")"
dest="${HERDR_APP_HOME:-$HOME/.config/herdr-app}/mods/agent-quota"
mkdir -p "$dest"
rsync -a --delete --exclude gpui-kit.d.ts --exclude herdr.d.ts --exclude jsconfig.json mods/agent-quota/ "$dest/"
herdr-app check "$dest"
