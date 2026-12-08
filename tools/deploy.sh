#!/bin/bash
# Packages, signs and installs the "Ekran" app on a Samsung TV in Developer Mode.
# usage: tools/deploy.sh [TV_IP]     (default: TV_IP from tools/tv.env)
set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
[ -f "$DIR/tools/tv.env" ] && source "$DIR/tools/tv.env"
TV_IP="${1:-${TV_IP:-}}"
[ -n "$TV_IP" ] || { echo "Give the TV's IP: tools/deploy.sh 192.168.1.50 (or TV_IP=... in tools/tv.env)"; exit 1; }
[ -f "$DIR/app/config.js" ] || { echo "Missing app/config.js - copy app/config.example.js and edit it"; exit 1; }

TIZEN="${TIZEN_STUDIO:-$HOME/tizen-studio}/tools/ide/bin/tizen"
PROFILE="${PROFILE:-Ekran}"                       # signing profile made with tizen security-profiles add
export PATH="${JAVA_BIN:-/opt/homebrew/opt/openjdk@17/bin}:$PATH"

BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT
cp -R "$DIR/app/." "$BUILD/"
rm -f "$BUILD/config.example.js"

echo "== Signing (profile $PROFILE)"
(cd "$BUILD" && "$TIZEN" package -t wgt -s "$PROFILE" -- "$BUILD" | grep -E "Package File|ERROR|rror" || true)
[ -f "$BUILD/Ekran.wgt" ] || { echo "No Ekran.wgt - signing failed"; exit 1; }

echo "== Installing on $TV_IP"
python3 -I "$DIR/tools/install_wgt.py" "$DIR/tools/vendor/freemytv_install.py" "$TV_IP" \
  "$BUILD/Ekran.wgt" KPekranTV1 KPekranTV1.Ekran | grep -vE "installing\["
