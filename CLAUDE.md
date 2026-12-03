# Lumiverse VN Mode extension

A Spindle extension for Lumiverse with chat layouts that keep the middle of the screen free for a Live2D or Spine model: a visual novel window and left/right bubbles, with clear, blur or frosted glass. It follows the structure and settings tab look of the sibling extensions [Lumiverse-Live2d](https://github.com/isiggy/Lumiverse-Live2d-Public), [Lumiverse-Spine](https://github.com/isiggy/Lumiverse-Spine-Public) and [Lumiverse-CustomFont](https://github.com/isiggy/Lumiverse-CustomFont). See README.md for features.

## Layout

- `spindle.json`: extension manifest. No permissions: storage, `ctx.dom` styles, UI mounts, host surfaces and the drawer tab are all free.
- `src/backend.ts`: settings in user storage (`settings.json`) and the command palette entries.
- `src/frontend.ts`: browser entry. Wires the layout, the VN window, the chat bar button, the settings tab and backend messages together, and keeps a snapshot of the settings in localStorage so a page load puts the layout back before the backend answers.
- `src/frontend/layout.ts`: `LayoutApplier` (classes and CSS variables on `<html>`, orientation) and `LAYOUT_CSS`, which restyles Lumiverse's own chat for both layouts and the glass.
- `src/frontend/vn.ts`: the visual novel window (`VNWindow`). `pages.ts` splits a message into pages (unit tests in `pages.test.ts`). `ui.ts` is the settings tab.
- `src/shared/`: the settings schema, defaults and limits (`settings.ts`) and the frontend/backend message types (`protocol.ts`).
- Settings tab building blocks (`ui.ts`) are the same as in the sibling repos with a `vnm-` prefix (`section()` remembers open/closed, `slider()` with a typed value and ↺, `checkbox()` with a hint, `help()` hidden by Global → *Show help text*), plus `segmented()` for choices. Order: Global, Layout, Visual novel window, Left and right bubbles, Glass.
- `dist/` is committed, because Lumiverse installs straight from the repo. Rebuild before committing source changes.

## How the layouts work

Everything hangs off Lumiverse's stable data attributes, never its hashed CSS module class names (the only exceptions are `[class*="_prose_"]`, `_bubble_`, `_actionsWrap_` and `_longMessage…` substrings, which are guarded so a miss just looks plainer):

- `[data-component="ChatView"]` > `[data-lumiverse-surface="chat-column"]` > `chat-column-inner`, which holds `[data-component="MessageList"]`, the `chat_bottom_dock` mount and `[data-component="InputArea"]`. Message cards are `[data-component="MinimalMessage"|"BubbleMessage"][data-part="user"|"character"|"streaming"][data-message-id]`.
- `LayoutApplier` puts `vnm-vn` or `vnm-bubbles` (plus glass and side classes) on `<html>` and sets `--vnm-w`, `--vnm-h`, `--vnm-bw`, `--vnm-iw`, `--vnm-alpha`, `--vnm-blur`, picking the portrait values when `(orientation: portrait)` matches. The chat column becomes a size container, so widths are `cqw` of the chat area, like Lumiverse's own chat width; the window height is `dvh`.
- **Visual novel**: the message list stays mounted but `visibility: hidden` (the log button shows it again), and the window lives in the `chat_bottom_dock` mount, which Lumiverse positions just above the input. The input gets the window's width.
- **Bubbles**: only CSS on the list's cards (width, `margin-left: auto` for the right side). Lumiverse lays out its cards (Minimal and Bubble styles alike) by the *screen's* width: below 769px the actions get their own strip above a stacked header, above that they share the header's row. A bubble is narrow on a wide screen too, so each card is a size container (`container: vnm-card / inline-size`) and a card up to 640px wide gets that small-screen layout on wide screens as well (a container query can't style the card itself, so the strip is padding on its header or margins on its children). Check both styles when changing card CSS: the e2e switches `chatDisplayMode` through the settings API.
- Minimum widths keep percentages from squeezing things on phones: bubbles at least 260px, the bubbles input 480px, the VN window and its input 360px (each capped at the chat area's width).
- Glass is the same rules for the window, the log list, bubble cards and (optionally) the input: a `color-mix` tint of `--lumiverse-bg-elevated` at the opacity, plus `backdrop-filter` for Blur, plus an SVG noise grain, sheen and bright border for Frosted.

The VN window:

- Messages come from `ctx.messages.getRecent()` (Lumiverse's message store; not in the typed API yet), falling back to `ctx.chats.getMessages()` and then the REST API. It refreshes on message events, debounced.
- Pages are source ranges of a message (`pages.ts`): paragraphs or lines, keeping fenced code, tables and multi-line HTML in one piece. Each page is drawn by the `message_preview` host surface with `{ chatId, messageId, start, end }`, so Lumiverse’s renderer and theme apply. Without that surface (older hosts) a small plain renderer is used.
- Swipe arrows mirror the hidden list's `[data-component="SwipeControls"]` for the latest reply and click its buttons.
- A reply being written is shown by cloning the hidden list's `[data-part="streaming"]` card's `MessageContent` (a MutationObserver on the list) and keeping the last *perPage* blocks. When the card goes away, the next refresh that sees the new message opens it on its first page.
- ← and → are caught on `window` in the capture phase, so they turn pages instead of triggering Lumiverse's swipe shortcut (not in text fields, dialogs or while text is selected).

## Build

`node_modules` doesn't survive between cloud sessions, so run `bun install` first.

```bash
bun install && bun run typecheck && bun test && bun run build
```

## Testing in a real Lumiverse instance

Use `scripts/dev/lumiverse.sh`; don't set Lumiverse up by hand. In a Claude Code session, put its work directory in the session scratchpad:

```bash
export LUMI_WORK=<scratchpad>/lumi
scripts/dev/lumiverse.sh setup    # Bun 1.4, clone Lumiverse, install deps, build its web app if needed (~3 min)
scripts/dev/lumiverse.sh start    # background server on http://127.0.0.1:7860 (owner / vntest123)
scripts/dev/lumiverse.sh deploy   # build this repo, install or update the extension, enable it
scripts/dev/lumiverse.sh e2e      # headless: seed a "VN Test" chat, check both layouts, the glass and phones
```

`e2e` prints `OK: both layouts work` and writes numbered screenshots to `$LUMI_WORK/shots/`. It checks the window's size and place, paging (buttons, arrow keys, tap, swipe, across messages, per page and split settings), scrolling of long pages, the log, every glass style, bubbles and their sides and width, nothing squeezed in a bubble's header in either of Lumiverse's message styles, every settings choice fitting its button (desktop and phone), persistence across a reload, the chat bar button, and tablet and phone screens in both orientations. After changing code, run `deploy` then `e2e` again.

- `e2e --stream` starts a fake OpenAI-compatible model (`scripts/dev/fake-llm.mjs`, port 7870), makes it the default connection, opens a new chat with the test character, sends a message and checks the reply in the window while it streams and after.
- `e2e --live2d` also checks that a Live2D model in background mode isn't covered in the middle, in both layouts, and takes front-mode screenshots. Set it up first with the Live2D repo's script on the same work directory and password, so its e2e binds haru_ja to the VN Test character (it reads `$LUMI_WORK/chat-id`):

  ```bash
  export LUMI_PASS=vntest123
  ~/Lumiverse-Live2d/scripts/dev/lumiverse.sh deploy
  ~/Lumiverse-Live2d/scripts/dev/lumiverse.sh e2e --model "/mnt/project-files/test models/l2d/haru_ja.zip"
  unset LUMI_PASS
  ```
- `e2e --slow` sends the browser's traffic through a 3 MB/s proxy (`scripts/dev/throttle-proxy.mjs`), like a remote user.

Other commands: `stop`, `status`, `logs [n]`, `seed`. `export` the variable rather than prefixing one command, since every command reads it.

### Pitfalls the script handles (don't rediscover them)

- **Prebuilt web app without `message_preview`.** Lumiverse commits `frontend/dist`, but it can be older than the source, and then the window silently uses the plain renderer. `setup` builds the web app from source when the prebuilt one has no `message_preview` surface.
- **Old Bun.** The preinstalled Bun may be older than the 1.4 Lumiverse needs, and `bun.sh` is blocked by the network proxy, so the script downloads Bun from GitHub releases.
- **Extension backend crashes with `TypeError: Unable to deserialize data`.** Lumiverse runs extension backends with `bun` from PATH, and the IPC handshake between Bun versions fails. The script sets `LUMIVERSE_BUN_METHOD=direct` and `LUMIVERSE_BUN_PATH` so they use the same Bun as the server.
- **`EAFNOSUPPORT` on listen.** The container has no IPv6. The script sets `LUMIVERSE_HOST=0.0.0.0`, and patches `src/main.ts` on versions that hard-code `::`.
- **Server exits asking for the setup wizard.** It needs `OWNER_PASSWORD` (and `OWNER_USERNAME`) on first boot to create the owner account.
- **Stopping the server.** Use `lumiverse.sh stop`, which kills the saved PID. `pkill -f "src/index.ts"` also matches the Bash tool's own shell command and kills it.
- **REST quirks.** Log in with `POST /api/auth/sign-in/username` and keep the cookie. `GET /api/v1/spindle/` with a trailing slash returns the web app's HTML.
- **Locally installed extensions** go in `$DATA_DIR/extensions/<identifier>/repo/` and are registered with `POST /api/v1/spindle/import-local`.

### Browser testing notes

- Playwright uses the preinstalled Chromium at `/opt/pw-browsers/chromium`. Pass `--enable-unsafe-swiftshader` or WebGL (and a Live2D model) won't render.
- The VN drawer tab can be scrolled out of the sidebar, so click it from the DOM. A closed drawer keeps its content attached off screen, so "is the tab open" means its root is inside the viewport. Close it with the drawer's `button[aria-label="Close"]` before clicking the window, or the drawer takes the click.
- A Live2D model in front mode sits above the chat (z-index 9990) and takes clicks over itself, so window clicks fail where the model is. Test with the model in background mode, as users should run it.
- In the visual novel layout the message list is `visibility: hidden`, so wait for its rows with `state: 'attached'`; Playwright's default (visible) times out.
- Sign-in is rate limited and the login form can re-render (and empty itself) while the app boots; `login()` in `e2e.mjs` checks it left `/login` and tries again.
- The message list is virtual: only rows near the scroll position are mounted. The window keeps the hidden list scrolled to its end, so the streaming card and the latest reply's swipe controls exist.

## Reference

docs.lumiverse.chat is blocked by the network proxy. The same docs are in the Lumiverse repo under `developer-docs/docs/`, at `$LUMI_WORK/Lumiverse` after `setup`. Host internals worth knowing:

- `frontend/src/components/chat/ChatView.module.css`: where the `chat_bottom_dock` mount sits (`bottom: calc(var(--lcs-input-safe-zone) - 8px)`).
- `frontend/src/components/chat/MessageList.tsx`: the virtual list; its end padding follows `--lcs-input-safe-zone`, which `InputArea.tsx` sets on `chat-column-inner`.
- The `message_preview` host surface's props schema is in the Spindle host surface registry (search the web app source for `HOST_SURFACE_PROPS_INVALID:message_preview`).
