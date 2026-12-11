#!/bin/bash
# Kings CRM – WhatsApp bridge installer for the office Mac (macOS 11+, no admin rights, no Docker).
#   curl -fsSL https://raw.githubusercontent.com/randayan22-beep/Kings-Website/main/tools/wa-bridge/install.sh | bash -s -- <TOKEN>
# Running it again updates the bridge and restarts it (the token can be left out after the first time).
set -euo pipefail
DIR="$HOME/kings-wa"
BASE="https://raw.githubusercontent.com/randayan22-beep/Kings-Website/main/tools/wa-bridge"
LABEL="com.kings.wa"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
TOKEN="${1:-}"

mkdir -p "$DIR/wasm" "$HOME/Library/LaunchAgents"
cd "$DIR"
if [ -n "$TOKEN" ]; then printf %s "$TOKEN" > token.txt; chmod 600 token.txt; fi
[ -s token.txt ] || { echo "❌ חסר קוד ההתקנה. הריצו את הפקודה המלאה שקיבלתם."; exit 1; }

# 1) Node.js inside ~/kings-wa (nothing installed system-wide)
ARCH=$(uname -m); [ "$ARCH" = "arm64" ] && NA=arm64 || NA=x64
get_node() {
  local line="$1" name
  name=$(curl -fsSL "https://nodejs.org/dist/latest-$line/SHASUMS256.txt" | grep -o "node-v[0-9.]*-darwin-$NA.tar.gz" | head -1)
  [ -n "$name" ] || return 1
  echo "⬇️  מוריד $name"
  rm -rf node node.tgz && mkdir node
  curl -fsSL "https://nodejs.org/dist/latest-$line/$name" -o node.tgz && tar xzf node.tgz -C node --strip-components 1 && rm -f node.tgz
  ./node/bin/node -v >/dev/null 2>&1
}
if ! ./node/bin/node -v >/dev/null 2>&1; then
  get_node v22.x || get_node v20.x || { echo "❌ לא הצלחתי להתקין Node.js על המחשב הזה"; exit 1; }
fi
echo "✓ Node.js $(./node/bin/node -v)"

# 2) the bridge (one bundled file + two wasm helpers)
echo "⬇️  מוריד את שירות הוואטסאפ"
curl -fsSL "$BASE/kings-wa.mjs" -o kings-wa.mjs.new && mv kings-wa.mjs.new kings-wa.mjs
curl -fsSL "$BASE/wasm/simd.wasm" -o wasm/simd.wasm
curl -fsSL "$BASE/wasm/nosimd.wasm" -o wasm/nosimd.wasm

# 3) run in the background, start at login, restart if it stops; caffeinate keeps the Mac from idle-sleeping
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array>
    <string>/usr/bin/caffeinate</string><string>-is</string>
    <string>$DIR/node/bin/node</string><string>$DIR/kings-wa.mjs</string>
  </array>
  <key>EnvironmentVariables</key><dict><key>KINGS_WA_DIR</key><string>$DIR</string></dict>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>15</integer>
  <key>StandardOutPath</key><string>$DIR/log.txt</string>
  <key>StandardErrorPath</key><string>$DIR/log.txt</string>
</dict></plist>
EOF
launchctl unload "$PLIST" >/dev/null 2>&1 || true
[ -f log.txt ] && [ "$(wc -c < log.txt)" -gt 5000000 ] && mv log.txt log.old.txt
launchctl load -w "$PLIST"

echo "⏳ בודק שהשירות עלה…"
sleep 10
tail -n 5 log.txt || true
if tail -n 20 log.txt 2>/dev/null | grep -q "connected to CRM"; then
  echo "✅ שירות הוואטסאפ של Kings פועל ברקע ויעלה לבד בכל הפעלה של המחשב."
else
  echo "⚠️  השירות עוד לא התחבר ל-CRM – שלחו את השורות שלמעלה."
fi
