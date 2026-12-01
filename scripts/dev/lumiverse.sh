#!/usr/bin/env bash
# Local Lumiverse instance for developing and testing this extension.
#
#   scripts/dev/lumiverse.sh setup    # once per session: Bun 1.4, clone + install Lumiverse, build its web app if needed (~3 min)
#   scripts/dev/lumiverse.sh start    # start the server in the background, wait until it answers
#   scripts/dev/lumiverse.sh deploy   # build this extension, install/update it, enable it
#   scripts/dev/lumiverse.sh seed     # create a "VN Test" character + chat with a few long messages
#   scripts/dev/lumiverse.sh e2e      # headless browser: check both layouts, the window controls and the glass
#        [--live2d]                   #   also check it with a Live2D model (deploy that extension and run its e2e first)
#        [--slow]                     #   go through a 3 MB/s proxy, like a remote browser
#        [--stream]                   #   also stream a reply from a fake model into a new chat
#   scripts/dev/lumiverse.sh stop | status | logs
#
# Everything lives under $LUMI_WORK (default: ${TMPDIR:-/tmp}/lumiverse-dev). In a
# Claude Code session, point it at the session scratchpad. See CLAUDE.md for the
# reasons behind each workaround.

set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="${LUMI_WORK:-${TMPDIR:-/tmp}/lumiverse-dev}"
PORT="${LUMI_PORT:-7860}"
SLOW_PORT=$((PORT + 1))
FAKE_LLM_PORT=$((PORT + 10))
USER_NAME="${LUMI_USER:-owner}"
USER_PASS="${LUMI_PASS:-vntest123}"
EXT_ID="vn_mode"

LUMI="$WORK/Lumiverse"
DATA="$WORK/data"
BUN_DIR="$WORK/bun"
BUN="$BUN_DIR/bun"
PID_FILE="$WORK/server.pid"
LOG="$WORK/server.log"
COOKIES="$WORK/cookies.txt"
BASE="http://127.0.0.1:$PORT"

log() { printf '\033[1;35m[lumi]\033[0m %s\n' "$*"; }
die() { printf '\033[1;31m[lumi] %s\033[0m\n' "$*" >&2; exit 1; }

is_running() { [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; }
http_code() { curl -s -o /dev/null -w '%{http_code}' "$@" || true; }

# ── setup ───────────────────────────────────────────────────────────────────

ensure_bun() {
  if [[ -x "$BUN" ]]; then return; fi
  # Lumiverse refuses to start on Bun < 1.4. bun.sh is blocked by the egress
  # proxy, so take the release zip from GitHub.
  local arch
  case "$(uname -m)" in
    aarch64 | arm64) arch=aarch64 ;;
    *) arch=x64 ;;
  esac
  log "Downloading Bun (linux-$arch) from GitHub releases…"
  mkdir -p "$BUN_DIR"
  curl -fsSL -o "$WORK/bun.zip" "https://github.com/oven-sh/bun/releases/latest/download/bun-linux-$arch.zip"
  unzip -qo "$WORK/bun.zip" -d "$WORK"
  mv "$WORK/bun-linux-$arch/bun" "$BUN"
  rm -rf "$WORK/bun.zip" "$WORK/bun-linux-$arch"
  log "Bun $("$BUN" --version)"
}

cmd_setup() {
  mkdir -p "$WORK"
  ensure_bun

  if [[ ! -d "$LUMI/.git" ]]; then
    log "Cloning Lumiverse…"
    git clone -q --depth 1 https://github.com/prolix-oc/Lumiverse.git "$LUMI"
  fi

  # The container has no IPv6, so binding "::" fails with EAFNOSUPPORT. Newer
  # Lumiverse reads the address from LUMIVERSE_HOST, which `start` sets.
  if grep -q 'hostname: "::"' "$LUMI/src/main.ts"; then
    sed -i 's/hostname: "::"/hostname: "0.0.0.0"/' "$LUMI/src/main.ts"
    log "Patched src/main.ts to listen on 0.0.0.0"
  elif ! grep -q 'hostname: "0.0.0.0"\|LUMIVERSE_HOST' "$LUMI/src/main.ts"; then
    log "WARNING: couldn't find the Bun.serve hostname in src/main.ts; if start fails with EAFNOSUPPORT, set it to \"0.0.0.0\" by hand."
  fi

  if [[ ! -d "$LUMI/node_modules" ]]; then
    log "Installing server dependencies (~1-2 min)…"
    (cd "$LUMI" && "$BUN" install --silent)
  fi
  # Lumiverse commits a prebuilt web app, but it can lag behind the source.
  # The VN window draws pages with the message_preview host surface, so build
  # the web app from source when the prebuilt one doesn't have it.
  if [[ ! -f "$LUMI/frontend/dist/index.html" ]] || ! grep -rqE "id:[\`\"']message_preview" "$LUMI/frontend/dist/assets"; then
    log "Building the Lumiverse web app (the prebuilt one has no message_preview surface; ~2-3 min)…"
    (cd "$LUMI/frontend" && "$BUN" install --silent && PATH="$BUN_DIR:$PATH" "$BUN" run build >"$WORK/frontend-build.log" 2>&1) ||
      die "Frontend build failed; see $WORK/frontend-build.log"
  fi
  log "Setup complete in $WORK"
}

# ── start / stop ────────────────────────────────────────────────────────────

cmd_start() {
  [[ -f "$LUMI/frontend/dist/index.html" ]] || die "Run setup first."
  if is_running; then log "Already running (pid $(cat "$PID_FILE")) at $BASE"; return; fi
  [[ "$(http_code "$BASE/")" == "000" ]] || die "Something else is already listening on port $PORT."

  mkdir -p "$DATA"
  # LUMIVERSE_BUN_METHOD/PATH make extension backends run on the same Bun as the
  # server. Without them they use the older `bun` on PATH, the IPC handshake fails
  # ("TypeError: Unable to deserialize data") and the extension backend exits.
  # OWNER_PASSWORD creates the owner account on first boot (otherwise the server
  # exits asking for the setup wizard). TRUSTED_ORIGINS adds the `e2e --slow`
  # proxy port, or logins through it are rejected. LUMIVERSE_HOST avoids binding
  # "::" (no IPv6 here).
  (
    cd "$LUMI"
    DATA_DIR="$DATA" FRONTEND_DIR="$LUMI/frontend/dist" PORT="$PORT" LUMIVERSE_HOST=0.0.0.0 \
      TRUSTED_ORIGINS="http://localhost:$PORT,http://127.0.0.1:$PORT,http://127.0.0.1:$SLOW_PORT" \
      OWNER_USERNAME="$USER_NAME" OWNER_PASSWORD="$USER_PASS" \
      LUMIVERSE_BUN_METHOD=direct LUMIVERSE_BUN_PATH="$BUN" PATH="$BUN_DIR:$PATH" \
      nohup bash -c 'echo $$ >"$0"; exec "$1" run src/index.ts' "$PID_FILE" "$BUN" >"$LOG" 2>&1 </dev/null &
  )

  log "Starting Lumiverse on $BASE…"
  for _ in $(seq 1 90); do
    if [[ "$(http_code "$BASE/")" == "200" ]]; then
      log "Up (pid $(cat "$PID_FILE")). Login: $USER_NAME / $USER_PASS"
      if grep -q "Unable to deserialize data" "$LOG"; then
        log "WARNING: an extension backend crashed with a Bun IPC mismatch; see $LOG"
      fi
      return
    fi
    if ! is_running; then
      tail -20 "$LOG" >&2
      die "Server exited during startup (full log: $LOG)"
    fi
    sleep 1
  done
  die "Server didn't answer within 90s; see $LOG"
}

cmd_stop() {
  if ! is_running; then log "Not running."; rm -f "$PID_FILE"; return; fi
  local pid; pid="$(cat "$PID_FILE")"
  kill "$pid"
  for _ in $(seq 1 15); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null || true
  rm -f "$PID_FILE"
  log "Stopped."
}

cmd_status() {
  if is_running; then
    log "Running (pid $(cat "$PID_FILE")) at $BASE — HTTP $(http_code "$BASE/")"
    grep -E "\[Spindle(:$EXT_ID)?\]" "$LOG" | tail -5 || true
  else
    log "Not running."
  fi
}

# ── REST helpers (cookie session via better-auth) ──────────────────────────

login() {
  is_running || die "Server isn't running; run start first."
  local code
  code="$(http_code -c "$COOKIES" -H 'Content-Type: application/json' -H "Origin: $BASE" \
    -d "{\"username\":\"$USER_NAME\",\"password\":\"$USER_PASS\"}" "$BASE/api/auth/sign-in/username")"
  [[ "$code" == "200" ]] || die "Login failed (HTTP $code)."
}

api() { # api METHOD PATH [JSON]
  local args=(-s -b "$COOKIES" -H "Origin: $BASE" -X "$1")
  [[ $# -ge 3 ]] && args+=(-H 'Content-Type: application/json' -d "$3")
  curl "${args[@]}" "$BASE$2"
}

json() { "$BUN" -e "const d=JSON.parse(await Bun.stdin.text()); $1"; }

# ── deploy / seed / e2e ─────────────────────────────────────────────────────

cmd_deploy() {
  [[ -d "$LUMI" ]] || die "Run setup first."
  ensure_bun
  log "Building the extension…"
  (cd "$REPO" && { [[ -d node_modules ]] || "$BUN" install --silent; } && "$BUN" run --silent build >/dev/null)

  local dest="$DATA/extensions/$EXT_ID/repo"
  mkdir -p "$dest"
  rm -rf "$dest/dist" "$dest/src"
  cp -r "$REPO/spindle.json" "$REPO/package.json" "$REPO/tsconfig.json" "$REPO/dist" "$REPO/src" "$dest/"
  log "Copied extension into $dest"

  is_running || { log "Server not running; it will load the extension on next start."; return; }
  login
  api POST /api/v1/spindle/import-local >/dev/null
  # Note: /api/v1/spindle with a trailing slash returns the web app's HTML.
  local ext
  ext="$(api GET /api/v1/spindle | json "const e=(d.extensions??d).find(x=>x.identifier==='$EXT_ID'); console.log(e ? e.id+' '+e.enabled : '')")"
  [[ -n "$ext" ]] || die "Extension wasn't registered by import-local; see $LOG"
  local id="${ext% *}" enabled="${ext#* }"
  if [[ "$enabled" == "true" ]]; then
    api POST "/api/v1/spindle/$id/restart" >/dev/null
    log "Extension restarted with the new build. Reload the browser tab to pick up frontend changes."
  else
    api POST "/api/v1/spindle/$id/enable" >/dev/null
    log "Extension installed and enabled."
  fi
}

# A character whose chat has a few long, multi-paragraph messages from both sides.
cmd_seed() {
  login
  local char_id chat_id
  char_id="$(api GET '/api/v1/characters?limit=200' | json "const c=(d.data??d).find(x=>x.name==='VN Test'); console.log(c?c.id:'')")"
  if [[ -z "$char_id" ]]; then
    local body
    body="$("$BUN" -e 'console.log(JSON.stringify({
      name: "VN Test",
      description: "VN mode test character",
      first_mes: "The rain had stopped by the time you reached the station. *She was already there, leaning against the railing, a paper cup of coffee steaming in each hand.*\n\n\"You took your time,\" she said, holding one out to you. \"I was starting to think you got lost again.\"\n\nThe platform lights flickered on one by one as the evening settled in. Somewhere far down the line, a train horn sounded, low and long.\n\n*She tilted her head, studying you.* \"So. Are you going to tell me what the letter said, or do I have to guess?\"",
    }))')"
    char_id="$(api POST /api/v1/characters "$body" | json 'console.log(d.id)')"
    log "Created character VN Test ($char_id)"
  fi
  chat_id="$(api GET '/api/v1/chats?limit=200' | json "const c=(d.data??d).find(x=>x.character_id==='$char_id'); console.log(c?c.id:'')")"
  if [[ -z "$chat_id" ]]; then
    chat_id="$(api POST /api/v1/chats "{\"character_id\":\"$char_id\"}" | json 'console.log(d.id)')"
    log "Created chat ($chat_id)"
    api POST "/api/v1/chats/$chat_id/messages" "$("$BUN" -e 'console.log(JSON.stringify({ name: "User", is_user: true, content: "I take the coffee and hand her the envelope. \"Read it yourself. I still don’t believe it.\"" }))')" >/dev/null
    api POST "/api/v1/chats/$chat_id/messages" "$("$BUN" -e 'console.log(JSON.stringify({ name: "VN Test", is_user: false, content: "*She sets her cup down on the railing and unfolds the letter carefully, as if it might fall apart.*\n\nHer eyes move across the page once, then again, slower. The wind picks up a little and she pins the corner down with her thumb.\n\n\"This is your grandmother’s handwriting,\" she says quietly. \"I’d know it anywhere. She used to leave notes like this in the library books.\"\n\nShe looks up at you.\nThen back at the letter.\nThen up again.\n\n\"A house by the sea. Left to you. And a key that opens *something* she never told anyone about.\" *A slow smile spreads across her face.* \"You realize what this means, right?\"\n\n\"It means we’re taking the last train tonight.\"" }))')" >/dev/null
    api POST "/api/v1/chats/$chat_id/messages" "$("$BUN" -e 'console.log(JSON.stringify({ name: "User", is_user: true, content: "\"Tonight? We don’t even have tickets.\"\n\nI check my watch. Twenty minutes until the last departure." }))')" >/dev/null
    api POST "/api/v1/chats/$chat_id/messages" "$("$BUN" -e 'console.log(JSON.stringify({ name: "VN Test", is_user: false, content: "*She is already walking toward the ticket machine, coat flaring behind her.*\n\n\"Then we’d better hurry!\"\n\nThe machine whirs and spits out two tickets. She holds them up triumphantly, like a magician revealing a card.\n\n\"Platform four. Come on, before I change my mind about sharing the window seat.\"\n\nThe train pulls in with a sigh of brakes, its windows glowing warm yellow against the dark. Inside, the carriage is almost empty: an old man asleep over a newspaper, a girl with headphones, and two seats by the window, waiting.\n\n*She drops into the seat by the window, of course, and pats the one beside her.* \"Wake me up when we see the sea.\"" }))')" >/dev/null
    log "Added four messages"
  fi
  echo "$chat_id" >"$WORK/chat-id"
  log "Chat: $BASE/chat/$chat_id"
}

cmd_e2e() {
  is_running || die "Server isn't running; run start first."
  local slow=false stream=false extra=()
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --slow) slow=true; shift ;;
      --stream) stream=true; shift ;;
      *) extra+=("$1"); shift ;;
    esac
  done
  [[ -f "$WORK/chat-id" ]] || cmd_seed

  # --stream: a fake OpenAI-compatible model as the default connection, and a
  # new chat with the test character each run (so the seeded chat stays as it is).
  local llm_pid="" stream_chat=""
  if $stream; then
    node "$REPO/scripts/dev/fake-llm.mjs" "$FAKE_LLM_PORT" >"$WORK/fake-llm.log" 2>&1 &
    llm_pid=$!
    login
    local conn_id
    conn_id="$(api GET '/api/v1/connections?limit=200' | json "const c=(d.data??d).find(x=>x.name==='VN Mode fake model'); console.log(c?c.id:'')")"
    local conn="{\"name\":\"VN Mode fake model\",\"provider\":\"custom\",\"api_url\":\"http://127.0.0.1:$FAKE_LLM_PORT/v1\",\"model\":\"fake-storyteller\",\"is_default\":true}"
    if [[ -z "$conn_id" ]]; then
      api POST /api/v1/connections "$conn" >/dev/null
      log "Added the fake model as the default connection"
    else
      api PUT "/api/v1/connections/$conn_id" "$conn" >/dev/null
    fi
    local char_id
    char_id="$(api GET '/api/v1/characters?limit=200' | json "const c=(d.data??d).find(x=>x.name==='VN Test'); console.log(c?c.id:'')")"
    stream_chat="$(api POST /api/v1/chats "{\"character_id\":\"$char_id\"}" | json 'console.log(d.id)')"
    log "Streaming check in a new chat: $BASE/chat/$stream_chat"
  fi
  if [[ ! -d "$WORK/pw/node_modules/playwright" ]]; then
    log "Installing Playwright (uses the preinstalled Chromium)…"
    mkdir -p "$WORK/pw" && (cd "$WORK/pw" && npm init -y >/dev/null && npm install --silent playwright >/dev/null)
  fi

  local base="$BASE" proxy_pid=""
  if $slow; then
    node "$REPO/scripts/dev/throttle-proxy.mjs" "$SLOW_PORT" "$PORT" 3000000 >"$WORK/proxy.log" 2>&1 &
    proxy_pid=$!
    sleep 0.5
    base="http://127.0.0.1:$SLOW_PORT"
    log "Browser traffic goes through a 3 MB/s proxy on $base"
  fi
  local status=0
  PW_DIR="$WORK/pw" LUMI_BASE="$base" LUMI_USER="$USER_NAME" LUMI_PASS="$USER_PASS" \
    LUMI_CHAT_ID="$(cat "$WORK/chat-id")" LUMI_STREAM_CHAT_ID="$stream_chat" LUMI_OUT="$WORK/shots" \
    node "$REPO/scripts/dev/e2e.mjs" "${extra[@]}" || status=$?
  [[ -n "$proxy_pid" ]] && kill "$proxy_pid" 2>/dev/null
  [[ -n "$llm_pid" ]] && kill "$llm_pid" 2>/dev/null
  return "$status"
}

case "${1:-}" in
  setup) cmd_setup ;;
  start) cmd_start ;;
  stop) cmd_stop ;;
  restart) cmd_stop; cmd_start ;;
  status) cmd_status ;;
  logs) tail -n "${2:-50}" "$LOG" ;;
  deploy) cmd_deploy ;;
  seed) cmd_seed ;;
  e2e) shift; cmd_e2e "$@" ;;
  *) sed -n '2,16p' "$0"; exit 1 ;;
esac
