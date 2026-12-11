# Kings WhatsApp bridge

Runs on the office Mac. Agents link their WhatsApp once (pairing code) from the CRM → Clients → וואטסאפ;
after that one button pulls contact names, numbers and last-chat dates (never message content) into `wa_contacts`,
and the agent approves who becomes a client. DB: `supabase/2026-12-11_whatsapp_sync.sql`.

- Install / update on the Mac (Terminal): `curl -fsSL https://raw.githubusercontent.com/randayan22-beep/Kings-Website/main/tools/wa-bridge/install.sh | bash -s -- <TOKEN>`
  (token: `select token from wa_bridge`). Installs into `~/kings-wa`, runs under launchd (`com.kings.wa`), log in `~/kings-wa/log.txt`.
- Build `kings-wa.mjs` from `src/index.js`: `npm i baileys@7.2.0 esbuild` then
  `npx esbuild src/index.js --bundle --platform=node --format=esm --target=node20 --outfile=kings-wa.mjs --banner:js="import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" --external:sharp --external:jimp --external:link-preview-js --external:qrcode-terminal --external:audio-decode`
  and copy `node_modules/baileys-core/dist/wasm/*.wasm` to `wasm/`.
- Stop: `launchctl unload ~/Library/LaunchAgents/com.kings.wa.plist`
