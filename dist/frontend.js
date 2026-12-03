// src/shared/settings.ts
var LIMITS = {
  vnWidth: { min: 30, max: 100, step: 1 },
  vnHeight: { min: 10, max: 70, step: 1 },
  perPage: { min: 1, max: 12, step: 1 },
  textSize: { min: 70, max: 180, step: 5 },
  bubbleWidth: { min: 15, max: 100, step: 1 },
  inputWidth: { min: 25, max: 100, step: 1 },
  opacity: { min: 0, max: 100, step: 1 },
  blur: { min: 0, max: 40, step: 1 }
};
function defaultSettings() {
  return {
    version: 1,
    enabled: true,
    showHelp: true,
    layout: "vn",
    portraitLayout: "vn",
    showLayoutButton: true,
    vn: {
      width: 64,
      height: 22,
      portraitWidth: 100,
      portraitHeight: 24,
      perPage: 2,
      splitAt: "paragraph",
      textSize: 100,
      showUser: true,
      tapToAdvance: true
    },
    bubbles: {
      width: 30,
      portraitWidth: 82,
      characterSide: "left",
      inputWidth: 44
    },
    glass: {
      style: "frosted",
      opacity: 55,
      blur: 16,
      inputBar: true
    }
  };
}
function num(value, limits, fallback) {
  const number = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(limits.max, Math.max(limits.min, number));
}
function bool(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}
function oneOf(value, options, fallback) {
  return options.includes(value) ? value : fallback;
}
function obj(value) {
  return value && typeof value === "object" ? value : {};
}
function normalizeSettings(raw) {
  const d = defaultSettings();
  const input = obj(raw);
  const vn = obj(input.vn);
  const bubbles = obj(input.bubbles);
  const glass = obj(input.glass);
  return {
    version: 1,
    enabled: bool(input.enabled, d.enabled),
    showHelp: bool(input.showHelp, d.showHelp),
    layout: oneOf(input.layout, ["vn", "bubbles", "off"], d.layout),
    portraitLayout: oneOf(input.portraitLayout, ["same", "vn", "bubbles", "off"], d.portraitLayout),
    showLayoutButton: bool(input.showLayoutButton, d.showLayoutButton),
    vn: {
      width: num(vn.width, LIMITS.vnWidth, d.vn.width),
      height: num(vn.height, LIMITS.vnHeight, d.vn.height),
      portraitWidth: num(vn.portraitWidth, LIMITS.vnWidth, d.vn.portraitWidth),
      portraitHeight: num(vn.portraitHeight, LIMITS.vnHeight, d.vn.portraitHeight),
      perPage: Math.round(num(vn.perPage, LIMITS.perPage, d.vn.perPage)),
      splitAt: oneOf(vn.splitAt, ["paragraph", "line"], d.vn.splitAt),
      textSize: num(vn.textSize, LIMITS.textSize, d.vn.textSize),
      showUser: bool(vn.showUser, d.vn.showUser),
      tapToAdvance: bool(vn.tapToAdvance, d.vn.tapToAdvance)
    },
    bubbles: {
      width: num(bubbles.width, LIMITS.bubbleWidth, d.bubbles.width),
      portraitWidth: num(bubbles.portraitWidth, LIMITS.bubbleWidth, d.bubbles.portraitWidth),
      characterSide: oneOf(bubbles.characterSide, ["left", "right"], d.bubbles.characterSide),
      inputWidth: num(bubbles.inputWidth, LIMITS.inputWidth, d.bubbles.inputWidth)
    },
    glass: {
      style: oneOf(glass.style, ["solid", "blur", "frosted"], d.glass.style),
      opacity: num(glass.opacity, LIMITS.opacity, d.glass.opacity),
      blur: num(glass.blur, LIMITS.blur, d.glass.blur),
      inputBar: bool(glass.inputBar, d.glass.inputBar)
    }
  };
}
function activeLayout(settings, portrait) {
  if (!settings.enabled)
    return "off";
  if (portrait && settings.portraitLayout !== "same")
    return settings.portraitLayout;
  return settings.layout;
}

// src/frontend/layout.ts
var PORTRAIT = "(orientation: portrait)";

class LayoutApplier {
  getSettings;
  onLayout;
  media = window.matchMedia(PORTRAIT);
  current = "off";
  logOpen = false;
  onMedia = () => this.onOrientation();
  constructor(getSettings, onLayout) {
    this.getSettings = getSettings;
    this.onLayout = onLayout;
    this.media.addEventListener("change", this.onMedia);
  }
  get portrait() {
    return this.media.matches;
  }
  get layout() {
    return this.current;
  }
  setLogOpen(open) {
    this.logOpen = open;
    document.documentElement.classList.toggle("vnm-log", open && this.current === "vn");
  }
  apply() {
    const settings = this.getSettings();
    const portrait = this.portrait;
    const layout = activeLayout(settings, portrait);
    const root = document.documentElement;
    root.classList.toggle("vnm-vn", layout === "vn");
    root.classList.toggle("vnm-bubbles", layout === "bubbles");
    root.classList.toggle("vnm-log", this.logOpen && layout === "vn");
    root.classList.toggle("vnm-char-right", settings.bubbles.characterSide === "right");
    for (const style of ["solid", "blur", "frosted"]) {
      root.classList.toggle(`vnm-glass-${style}`, layout !== "off" && settings.glass.style === style);
    }
    root.classList.toggle("vnm-glass-input", layout !== "off" && settings.glass.inputBar);
    const { vn, bubbles, glass } = settings;
    const vars = {
      "--vnm-w": String(portrait ? vn.portraitWidth : vn.width),
      "--vnm-h": String(portrait ? vn.portraitHeight : vn.height),
      "--vnm-bw": String(portrait ? bubbles.portraitWidth : bubbles.width),
      "--vnm-iw": String(portrait ? Math.max(bubbles.inputWidth, bubbles.portraitWidth) : bubbles.inputWidth),
      "--vnm-alpha": String(glass.opacity / 100),
      "--vnm-blur": `${glass.blur}px`
    };
    for (const [name, value] of Object.entries(vars)) {
      if (layout === "off")
        root.style.removeProperty(name);
      else
        root.style.setProperty(name, value);
    }
    if (layout !== this.current) {
      this.current = layout;
      this.onLayout(layout);
    }
  }
  onOrientation() {
    this.apply();
  }
  destroy() {
    this.media.removeEventListener("change", this.onMedia);
    const root = document.documentElement;
    for (const name of ["vnm-vn", "vnm-bubbles", "vnm-log", "vnm-char-right", "vnm-glass-solid", "vnm-glass-blur", "vnm-glass-frosted", "vnm-glass-input"]) {
      root.classList.remove(name);
    }
    for (const name of ["--vnm-w", "--vnm-h", "--vnm-bw", "--vnm-iw", "--vnm-alpha", "--vnm-blur"])
      root.style.removeProperty(name);
  }
}
var VIEW = '[data-component="ChatView"]';
var COLUMN = `${VIEW} [data-lumiverse-surface="chat-column"]`;
var INNER = `${VIEW} [data-lumiverse-surface="chat-column-inner"]`;
var LIST = `${VIEW} [data-component="MessageList"]`;
var INPUT = `${VIEW} [data-component="InputArea"]`;
var CARD = `${LIST} :is([data-component="MinimalMessage"], [data-component="BubbleMessage"])`;
var MINIMAL = `${LIST} [data-component="MinimalMessage"]`;
var BUBBLE = `${LIST} [data-component="BubbleMessage"]`;
var VN_WIDTH = "min(max(calc(var(--vnm-w) * 1cqw), 360px), calc(100cqw - 24px))";
var GLASS = [
  "html.vnm-vn .vnm-panel",
  "html.vnm-vn .vnm-logbar-btn",
  `html.vnm-vn.vnm-log ${LIST}`,
  `html.vnm-bubbles ${CARD}`,
  `html.vnm-glass-input ${INPUT}`
].join(", ");
var GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .5 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.35'/%3E%3C/svg%3E")`;
var LAYOUT_CSS = `
/* ── Shared ── */
html.vnm-vn ${COLUMN}, html.vnm-bubbles ${COLUMN} { container-type: inline-size; }
html.vnm-vn ${INNER}, html.vnm-bubbles ${INNER} { max-width: none !important; }

/* ── Glass ── */
html { --vnm-tint: var(--lumiverse-bg-elevated, rgb(28, 24, 38)); }
:is(${GLASS}) {
  background: color-mix(in srgb, var(--vnm-tint) calc(var(--vnm-alpha, 0.55) * 100%), transparent) !important;
}
html.vnm-glass-blur :is(${GLASS}) {
  -webkit-backdrop-filter: blur(var(--vnm-blur, 16px)) saturate(1.15) !important;
  backdrop-filter: blur(var(--vnm-blur, 16px)) saturate(1.15) !important;
}
html.vnm-glass-frosted :is(${GLASS}) {
  background:
    ${GRAIN},
    linear-gradient(160deg, color-mix(in srgb, #fff 14%, transparent), color-mix(in srgb, #fff 3%, transparent) 45%, color-mix(in srgb, #fff 7%, transparent)),
    color-mix(in srgb, var(--vnm-tint) calc(var(--vnm-alpha, 0.55) * 100%), transparent) !important;
  -webkit-backdrop-filter: blur(var(--vnm-blur, 16px)) saturate(1.6) brightness(1.04) !important;
  backdrop-filter: blur(var(--vnm-blur, 16px)) saturate(1.6) brightness(1.04) !important;
  border: 1px solid color-mix(in srgb, #fff 22%, transparent) !important;
  box-shadow: inset 0 1px 0 color-mix(in srgb, #fff 28%, transparent), 0 10px 36px rgba(0, 0, 0, 0.22) !important;
}
html.vnm-glass-solid :is(${GLASS}), html.vnm-glass-blur :is(${GLASS}) {
  border: 1px solid var(--lumiverse-border) !important;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.2) !important;
}
html.vnm-glass-solid :is(${GLASS}) { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }

/* ── Visual novel ── */
html.vnm-vn:not(.vnm-log) ${LIST} { visibility: hidden !important; }
html.vnm-vn:not(.vnm-log) ${VIEW} :is([data-component="ScrollToBottom"], [data-component="CouncilPill"]) { display: none !important; }
html.vnm-vn ${INPUT} { left: 0 !important; right: 0 !important; margin: 0 auto !important; width: ${VN_WIDTH} !important; box-sizing: border-box; }
html.vnm-vn.vnm-log ${LIST} {
  width: ${VN_WIDTH};
  align-self: center;
  border-radius: var(--lcs-radius, 14px);
  /* Room for the "Back to the story" button under it. */
  margin-bottom: 46px;
}
html:not(.vnm-vn) .vnm-window { display: none; }

.vnm-window { flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; pointer-events: none; margin-bottom: 14px; min-width: 0; }
.vnm-panel {
  pointer-events: auto;
  position: relative;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: min(max(calc(var(--vnm-w) * 1cqw), 360px), 100%);
  height: max(calc(var(--vnm-h) * 1dvh), 8.5em);
  max-height: calc(100dvh - var(--lcs-input-safe-zone, 120px) - 72px);
  padding: 16px 18px 6px;
  border-radius: calc(var(--lcs-radius, 14px) + 4px);
  color: var(--lumiverse-text);
  overflow: visible;
}
.vnm-window-log .vnm-panel { display: none; }
.vnm-head { display: flex; align-items: center; justify-content: flex-end; min-height: 0; }
.vnm-nameplate {
  position: absolute;
  top: 0;
  left: 18px;
  transform: translateY(-55%);
  max-width: calc(100% - 36px);
  padding: 4px 14px;
  border-radius: 999px;
  font-weight: 600;
  font-size: calc(13px * var(--lumiverse-font-scale, 1));
  letter-spacing: 0.02em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--lumiverse-text);
  background: color-mix(in srgb, var(--lumiverse-primary, #8c78f0) 34%, var(--vnm-tint));
  border: 1px solid color-mix(in srgb, var(--lumiverse-primary, #8c78f0) 60%, transparent);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
}
/* Leave the swipe arrows their room on the same edge. */
.vnm-panel:has(.vnm-swipes:not(:empty)) .vnm-nameplate { max-width: calc(100% - 160px); }
.vnm-nameplate-user { background: color-mix(in srgb, #ffa53c 30%, var(--vnm-tint)); border-color: color-mix(in srgb, #ffa53c 55%, transparent); }
.vnm-nameplate[hidden] { display: none; }
/* The swipe arrows sit on the top edge like the name plate, so they never cover text. */
.vnm-swipes {
  position: absolute; top: 0; right: 18px; transform: translateY(-50%);
  display: flex; align-items: center; gap: 0; padding: 1px 3px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--vnm-tint) 92%, transparent);
  border: 1px solid color-mix(in srgb, var(--lumiverse-text) 14%, transparent);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
}
.vnm-swipes:empty { display: none; }
.vnm-swipe-count { font-size: 11px; color: var(--lumiverse-text-dim); font-variant-numeric: tabular-nums; min-width: 3ch; text-align: center; }
.vnm-text {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 4px;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--lumiverse-text) 25%, transparent) transparent;
  cursor: default;
}
html.vnm-tap .vnm-text { cursor: pointer; }
.vnm-text::-webkit-scrollbar { width: 6px; }
.vnm-text::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--lumiverse-text) 25%, transparent); border-radius: 3px; }
.vnm-text [data-component="MessageContent"] { font-size: calc(15px * var(--lumiverse-font-scale, 1)); line-height: 1.7; }
.vnm-text [class*="_longMessageViewport"] { max-height: none !important; overflow: visible !important; -webkit-mask-image: none !important; mask-image: none !important; }
.vnm-text [class*="_longMessageToggle"] { display: none !important; }
.vnm-text [class*="_prose_"] > :first-child { margin-top: 0; }
.vnm-text [class*="_prose_"] > :last-child { margin-bottom: 0; }
.vnm-plain { font-size: calc(15px * var(--lumiverse-font-scale, 1)); line-height: 1.7; overflow-wrap: break-word; }
.vnm-plain p { margin: 0 0 0.7em; }
.vnm-plain p:last-child { margin-bottom: 0; }
.vnm-plain em { color: var(--lumiverse-text-muted, var(--lumiverse-text)); }
.vnm-plain q { quotes: none; color: var(--lumiverse-primary-text, var(--lumiverse-text)); }
.vnm-plain code { font-family: var(--lumiverse-font-mono, monospace); font-size: 0.9em; padding: 0 4px; border-radius: 4px; background: var(--lumiverse-fill); }
.vnm-page:empty, .vnm-stream:empty { display: none; }
.vnm-window-streaming .vnm-text { -webkit-mask-image: linear-gradient(to bottom, transparent 0, #000 1.4em); mask-image: linear-gradient(to bottom, transparent 0, #000 1.4em); }
.vnm-controls { display: flex; align-items: center; gap: 2px; padding-top: 2px; }
.vnm-spacer { flex: 1; }
.vnm-counter { font-size: 11px; color: var(--lumiverse-text-dim); font-variant-numeric: tabular-nums; min-width: 4.5ch; text-align: center; }
.vnm-counter:empty { min-width: 4px; }
.vnm-wbtn {
  display: inline-flex; align-items: center; justify-content: center;
  width: 30px; height: 28px; padding: 0;
  border: none; border-radius: 8px; background: transparent;
  color: var(--lumiverse-text-muted, var(--lumiverse-text));
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease, opacity 120ms ease;
}
.vnm-wbtn svg { width: 16px; height: 16px; }
.vnm-wbtn:hover:not(:disabled) { background: color-mix(in srgb, var(--lumiverse-text) 10%, transparent); color: var(--lumiverse-text); }
.vnm-wbtn:disabled { opacity: 0.3; cursor: default; }
.vnm-wbtn[hidden] { display: none; }
.vnm-wbtn:focus-visible, .vnm-logbar-btn:focus-visible { outline: 2px solid var(--lumiverse-primary, #8c78f0); outline-offset: 1px; }
.vnm-swipes .vnm-wbtn { width: 22px; height: 22px; border-radius: 999px; }
.vnm-swipes .vnm-wbtn svg { width: 13px; height: 13px; }
.vnm-typing { display: flex; gap: 5px; padding: 0.6em 0; }
.vnm-typing span { width: 6px; height: 6px; border-radius: 50%; background: var(--lumiverse-text-muted, var(--lumiverse-text)); animation: vnm-typing 1.2s ease-in-out infinite; }
.vnm-typing span:nth-child(2) { animation-delay: 0.15s; }
.vnm-typing span:nth-child(3) { animation-delay: 0.3s; }
@keyframes vnm-typing { 0%, 60%, 100% { opacity: 0.25; transform: none; } 30% { opacity: 1; transform: translateY(-3px); } }
@media (prefers-reduced-motion: reduce) { .vnm-typing span { animation: none; opacity: 0.6; } }
.vnm-logbar { display: none; pointer-events: auto; }
.vnm-window-log .vnm-logbar { display: flex; justify-content: center; }
.vnm-logbar-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 14px; border-radius: 999px;
  color: var(--lumiverse-text); font: inherit; font-size: 13px; cursor: pointer;
}
.vnm-logbar-btn svg { width: 14px; height: 14px; }
@container (max-width: 520px) {
  .vnm-panel { padding: 14px 12px 4px; }
  .vnm-nameplate { left: 12px; }
  .vnm-swipes { right: 12px; }
}
/* Short screens (a phone held sideways): a tighter window, so more of the model shows. */
@media (max-height: 520px) {
  .vnm-window { margin-bottom: 8px; }
  .vnm-panel { height: max(calc(var(--vnm-h) * 1dvh), 7em); padding: 12px 14px 2px; }
  .vnm-nameplate { padding: 2px 12px; }
  .vnm-text [data-component="MessageContent"], .vnm-plain { line-height: 1.55; }
  .vnm-controls { padding-top: 0; }
  .vnm-wbtn { height: 24px; }
}

/* ── Bubbles ── */
/* Never narrower than 260px (or the whole chat area, if that's less): a percentage of a phone's width squeezes the name and the text into a sliver. */
html.vnm-bubbles ${CARD} { width: min(max(calc(var(--vnm-bw) * 1cqw), 260px), 100%); max-width: 100%; box-sizing: border-box; }
html.vnm-bubbles:not(.vnm-char-right) ${LIST} [data-part="user"],
html.vnm-bubbles.vnm-char-right ${LIST} :is([data-part="character"], [data-part="streaming"]) { margin-left: auto; }
/*
 * Bubbles are narrow even on a wide screen, where Lumiverse lays its cards out
 * for a wide one: the name, the date pill and the message actions then share
 * one cramped row. So each card is a size container, and a narrow card gets
 * Lumiverse's own small-screen card layout (the actions in a strip above the
 * header, the header stacked), decided by the card's width instead of the
 * screen's. Below 769px Lumiverse already uses that layout for every card.
 * A container query can't style the card itself, so the room for the actions
 * is space on what's inside it.
 */
html.vnm-bubbles ${CARD} { container: vnm-card / inline-size; }
html.vnm-bubbles ${MINIMAL} > [class*="_bubble_"] { max-width: 100%; }
@media (min-width: 769px) {
  @container vnm-card (max-width: 640px) {
    /* Minimal style */
    html.vnm-bubbles ${MINIMAL} > :is([class*="_avatar_"], [class*="_bubble_"]) { margin-top: 28px; }
    html.vnm-bubbles ${MINIMAL} > [class*="_avatar_"] { width: 38px; height: 38px; }
    html.vnm-bubbles ${MINIMAL} > [class*="_bubble_"] > [class*="_header_"] { flex-direction: column; align-items: flex-start; gap: 4px; margin-bottom: 6px; }
    html.vnm-bubbles ${MINIMAL} > [class*="_bubble_"] > [class*="_header_"] > [class*="_name_"] { font-size: calc(13px * var(--lumiverse-font-scale, 1)); }
    html.vnm-bubbles ${MINIMAL} > [class*="_actionsWrap_"] { position: absolute; top: 6px; right: 6px; z-index: 3; }
    html.vnm-bubbles ${MINIMAL}[data-part="user"] > [class*="_actionsWrap_"] { right: auto; left: 6px; }

    /* Bubble style */
    html.vnm-bubbles ${BUBBLE} > [class*="_bubble_"] > [class*="_header_"] { padding: 46px 12px 0; gap: 8px; }
    html.vnm-bubbles ${BUBBLE} [class*="_header_"] > [class*="_headerLeft_"] { align-items: flex-start; max-width: 100%; }
    html.vnm-bubbles ${BUBBLE} [class*="_headerLeft_"] > [class*="_avatar_"] { width: 40px; height: 40px; border-radius: 10px; }
    html.vnm-bubbles ${BUBBLE} [class*="_metaWrap_"] > [class*="_name_"] { font-size: calc(18px * var(--lumiverse-font-scale, 1)); }
    html.vnm-bubbles ${BUBBLE} [class*="_metaWrap_"] > [class*="_metaPill_"] { margin-top: 10px; }
    html.vnm-bubbles ${BUBBLE} > [class*="_bubble_"] > [class*="_content_"] { padding: 10px 12px 14px; }
    html.vnm-bubbles ${BUBBLE} > [class*="_actionsPill_"] { top: 8px; right: 12px; left: auto; }
    html.vnm-bubbles ${BUBBLE}[data-part="user"]:not([class*="_userLeft_"]) > [class*="_actionsPill_"] { left: 12px; right: auto; }
  }
  @container vnm-card (max-width: 420px) {
    html.vnm-bubbles ${MINIMAL} > [class*="_avatar_"] { width: 34px; height: 34px; }
    html.vnm-bubbles ${MINIMAL} > [class*="_bubble_"] > [class*="_header_"] > [class*="_name_"] { font-size: calc(14px * var(--lumiverse-font-scale, 1)); }
    html.vnm-bubbles ${BUBBLE} > [class*="_bubble_"] > [class*="_header_"] { padding: 40px 10px 0; gap: 6px; }
    html.vnm-bubbles ${BUBBLE} [class*="_header_"] > [class*="_headerLeft_"] { gap: 8px; }
    html.vnm-bubbles ${BUBBLE} [class*="_headerLeft_"] > [class*="_avatar_"] { width: 36px; height: 36px; border-radius: 8px; }
    html.vnm-bubbles ${BUBBLE} [class*="_metaWrap_"] > [class*="_name_"] { font-size: calc(16px * var(--lumiverse-font-scale, 1)); }
    html.vnm-bubbles ${BUBBLE} [class*="_metaWrap_"] > [class*="_metaPill_"] { margin-top: 9px; padding: 3px 8px; }
    html.vnm-bubbles ${BUBBLE} > [class*="_bubble_"] > [class*="_content_"] { padding: 8px 10px 12px; }
    html.vnm-bubbles ${BUBBLE} > [class*="_actionsPill_"] { top: 6px; right: 10px; }
    html.vnm-bubbles ${BUBBLE}[data-part="user"]:not([class*="_userLeft_"]) > [class*="_actionsPill_"] { left: 10px; right: auto; }
  }
}
/* The input keeps room for its buttons on one row and its placeholder on one line. */
html.vnm-bubbles ${INPUT} { left: 0 !important; right: 0 !important; margin: 0 auto !important; width: min(max(calc(var(--vnm-iw) * 1cqw), 480px), calc(100cqw - 24px)) !important; box-sizing: border-box; }
`;

// src/frontend/ui.ts
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className)
    node.className = className;
  if (text !== undefined)
    node.textContent = text;
  return node;
}
function button(label, onClick) {
  const node = el("button", "vnm-btn", label);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}
function iconButton(icon, label, onClick) {
  const node = button(icon, onClick);
  node.classList.add("vnm-icon-btn");
  node.title = label;
  node.setAttribute("aria-label", label);
  return node;
}
function checkbox(label, checked, onChange, hint) {
  const wrap = el("label", "vnm-check");
  const input = el("input");
  input.type = "checkbox";
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  wrap.appendChild(input);
  const text = el("span", "vnm-check-text");
  text.appendChild(el("span", undefined, label));
  if (hint)
    text.appendChild(el("span", "vnm-hint", hint));
  wrap.appendChild(text);
  return wrap;
}
function slider(label, options, value, onInput) {
  const decimals = (String(options.step).split(".")[1] ?? "").length;
  const clamp = (next) => Number(Math.min(options.max, Math.max(options.min, next)).toFixed(decimals));
  const range = el("input", "vnm-range");
  range.type = "range";
  range.min = String(options.min);
  range.max = String(options.max);
  range.step = String(options.step);
  range.setAttribute("aria-label", label);
  const number = el("input", "vnm-number");
  number.type = "number";
  number.min = String(options.min);
  number.max = String(options.max);
  number.step = String(options.step);
  number.setAttribute("aria-label", `${label} value`);
  const reset = options.reset === undefined ? null : iconButton("↺", `Reset to ${options.reset}${options.unit ?? ""}`, () => {
    show(options.reset);
    onInput(options.reset);
  });
  const show = (next) => {
    range.value = String(next);
    number.value = next.toFixed(decimals);
    const fill = (next - options.min) / (options.max - options.min) * 100;
    range.style.setProperty("--vnm-fill", `${Math.min(100, Math.max(0, fill))}%`);
    if (reset)
      reset.hidden = next === options.reset;
  };
  range.addEventListener("input", () => {
    const next = clamp(Number(range.value));
    show(next);
    onInput(next);
  });
  number.addEventListener("change", () => {
    const typed = Number(number.value);
    const next = number.value.trim() === "" || !Number.isFinite(typed) ? Number(range.value) : clamp(typed);
    show(next);
    onInput(next);
  });
  const head = el("div", "vnm-slider-head");
  head.appendChild(el("span", "vnm-slider-label", label));
  const valueBox = el("span", "vnm-slider-value");
  valueBox.appendChild(number);
  if (options.unit)
    valueBox.appendChild(el("span", "vnm-unit", options.unit));
  if (reset)
    valueBox.appendChild(reset);
  head.appendChild(valueBox);
  const wrap = el("div", "vnm-slider");
  wrap.append(head, range);
  show(value);
  return wrap;
}
var SECTION_STATE_KEY = "vn-mode:open-sections";
function loadSectionState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SECTION_STATE_KEY) ?? "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}
var sectionState = loadSectionState();
function section(title, children = [], options = {}) {
  const wrap = el("details", "vnm-section");
  if (options.className)
    wrap.classList.add(options.className);
  const defaultOpen = options.open ?? true;
  wrap.open = sectionState[title] ?? defaultOpen;
  wrap.addEventListener("toggle", () => {
    if (wrap.open === (sectionState[title] ?? defaultOpen))
      return;
    sectionState[title] = wrap.open;
    try {
      localStorage.setItem(SECTION_STATE_KEY, JSON.stringify(sectionState));
    } catch {}
  });
  wrap.appendChild(el("summary", "vnm-section-title", title));
  for (const child of children)
    if (child)
      wrap.appendChild(child);
  return wrap;
}
function field(label, ...controls) {
  const wrap = el("div", "vnm-field");
  wrap.appendChild(el("span", "vnm-label", label));
  const box = el("div", "vnm-field-control");
  for (const control of controls) {
    if (control instanceof HTMLInputElement && !control.hasAttribute("aria-label")) {
      control.setAttribute("aria-label", label);
    }
    box.appendChild(control);
  }
  wrap.appendChild(box);
  return wrap;
}
function help(text) {
  return el("p", "vnm-note vnm-help", text);
}
function segmented(label, options, value, onChange) {
  const group = el("div", "vnm-segmented");
  if (options.length >= 3 && options.map((option) => option.label).join("").length > 24)
    group.classList.add("vnm-segmented-wide");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", label);
  for (const option of options) {
    const node = el("button", "vnm-segment", option.label);
    node.type = "button";
    node.setAttribute("role", "radio");
    node.setAttribute("aria-checked", String(option.value === value));
    node.dataset.value = option.value;
    node.addEventListener("click", () => {
      for (const other of group.children)
        other.setAttribute("aria-checked", String(other === node));
      onChange(option.value);
    });
    group.appendChild(node);
  }
  return group;
}
function subhead(text) {
  return el("div", "vnm-subhead", text);
}
var LAYOUT_NAMES = {
  vn: "the visual novel window",
  bubbles: "left and right bubbles",
  off: "Lumiverse’s normal chat"
};

class SettingsUI {
  controller;
  root = null;
  statusLine = null;
  constructor(controller) {
    this.controller = controller;
  }
  mount(root) {
    this.root = root;
    this.render();
  }
  layoutChanged() {
    if (this.statusLine)
      this.statusLine.textContent = this.statusText();
  }
  statusText() {
    const { layout, portrait } = this.controller.current();
    const settings = this.controller.getSettings();
    if (!settings.enabled)
      return "Off: Lumiverse’s normal chat is showing.";
    return `Now showing ${LAYOUT_NAMES[layout]} (this screen is ${portrait ? "portrait" : "landscape"}).`;
  }
  render() {
    const root = this.root;
    if (!root)
      return;
    const controller = this.controller;
    const settings = controller.getSettings();
    const defaults = defaultSettings();
    const changed = (now = false) => controller.settingsChanged({ now });
    const scroller = root.closest('[class*="scroll" i]') ?? root.parentElement;
    const scrollTop = scroller?.scrollTop ?? 0;
    root.replaceChildren();
    root.classList.add("vnm-root");
    root.classList.toggle("vnm-hide-help", !settings.showHelp);
    root.appendChild(section("Global", [
      checkbox("Enabled", settings.enabled, (value) => {
        settings.enabled = value;
        changed(true);
        this.layoutChanged();
      }, "Turn off to go back to Lumiverse’s own chat layout without losing your settings."),
      checkbox("Show help text", settings.showHelp, (value) => {
        settings.showHelp = value;
        changed(true);
        this.render();
      }),
      checkbox("Layout button in the chat bar", settings.showLayoutButton, (value) => {
        settings.showLayoutButton = value;
        changed(true);
      }, "A button next to the message input that switches between the layouts.")
    ]));
    const layoutOptions = [
      { value: "vn", label: "Visual novel" },
      { value: "bubbles", label: "Left & right" },
      { value: "off", label: "Normal" }
    ];
    this.statusLine = el("p", "vnm-status", this.statusText());
    root.appendChild(section("Layout", [
      field("Landscape", segmented("Layout on landscape screens", layoutOptions, settings.layout, (value) => {
        settings.layout = value;
        changed(true);
        this.layoutChanged();
      })),
      field("Portrait", segmented("Layout on portrait screens", [{ value: "same", label: "Same" }, ...layoutOptions], settings.portraitLayout, (value) => {
        settings.portraitLayout = value;
        changed(true);
        this.layoutChanged();
      })),
      help("Visual novel shows one message at a time in a text window at the bottom. Left & right puts the characters’ messages on one side and yours on the other. " + "Portrait screens are taller than wide, like a phone or tablet held upright; the visual novel window suits them best."),
      this.statusLine
    ]));
    const vn = settings.vn;
    root.appendChild(section("Visual novel window", [
      slider("Width", { ...LIMITS.vnWidth, unit: "%", reset: defaults.vn.width }, vn.width, (value) => {
        vn.width = value;
        changed();
      }),
      slider("Height", { ...LIMITS.vnHeight, unit: "%", reset: defaults.vn.height }, vn.height, (value) => {
        vn.height = value;
        changed();
      }),
      help("Width is a share of the chat area (the message input gets the same width), height a share of the screen."),
      subhead("On portrait screens"),
      slider("Portrait width", { ...LIMITS.vnWidth, unit: "%", reset: defaults.vn.portraitWidth }, vn.portraitWidth, (value) => {
        vn.portraitWidth = value;
        changed();
      }),
      slider("Portrait height", { ...LIMITS.vnHeight, unit: "%", reset: defaults.vn.portraitHeight }, vn.portraitHeight, (value) => {
        vn.portraitHeight = value;
        changed();
      }),
      subhead("Pages"),
      slider("Paragraphs per page", { ...LIMITS.perPage, reset: defaults.vn.perPage }, vn.perPage, (value) => {
        vn.perPage = value;
        changed();
      }),
      field("Split at", segmented("Split pages at", [
        { value: "paragraph", label: "Paragraphs" },
        { value: "line", label: "Every line" }
      ], vn.splitAt, (value) => {
        vn.splitAt = value;
        changed(true);
      })),
      help("A paragraph is text between blank lines. With Every line, each line break starts a new piece too. Code blocks, tables and HTML stay in one piece. " + "A page that doesn’t fit in the window scrolls."),
      slider("Text size", { ...LIMITS.textSize, unit: "%", reset: defaults.vn.textSize }, vn.textSize, (value) => {
        vn.textSize = value;
        changed();
      }),
      checkbox("Show your messages", vn.showUser, (value) => {
        vn.showUser = value;
        changed(true);
      }, "Off: the window only shows the characters’ messages."),
      checkbox("Tap the text to turn the page", vn.tapToAdvance, (value) => {
        vn.tapToAdvance = value;
        changed(true);
      }),
      help("‹ and › (or the ← and → keys, or a swipe on a touch screen) go through the pages and on to the messages before and after. " + "The list button shows the whole chat to scroll back, edit or delete messages; the ‹ › at the top right of the latest reply are its swipes.")
    ]));
    const bubbles = settings.bubbles;
    root.appendChild(section("Left and right bubbles", [
      slider("Bubble width", { ...LIMITS.bubbleWidth, unit: "%", reset: defaults.bubbles.width }, bubbles.width, (value) => {
        bubbles.width = value;
        changed();
      }),
      slider("Portrait bubble width", { ...LIMITS.bubbleWidth, unit: "%", reset: defaults.bubbles.portraitWidth }, bubbles.portraitWidth, (value) => {
        bubbles.portraitWidth = value;
        changed();
      }),
      field("Characters", segmented("Side for the characters’ messages", [
        { value: "left", label: "Left" },
        { value: "right", label: "Right" }
      ], bubbles.characterSide, (value) => {
        bubbles.characterSide = value;
        changed(true);
      })),
      help("Your messages go on the other side."),
      slider("Input width", { ...LIMITS.inputWidth, unit: "%", reset: defaults.bubbles.inputWidth }, bubbles.inputWidth, (value) => {
        bubbles.inputWidth = value;
        changed();
      }),
      help("Widths are a share of the chat area. A narrow input leaves the bottom of the model in view.")
    ]));
    const glass = settings.glass;
    const blurSlider = slider("Blur", { ...LIMITS.blur, unit: "px", reset: defaults.glass.blur }, glass.blur, (value) => {
      glass.blur = value;
      changed();
    });
    blurSlider.classList.toggle("vnm-disabled", glass.style === "solid");
    root.appendChild(section("Glass", [
      field("Style", segmented("Glass style", [
        { value: "solid", label: "Clear" },
        { value: "blur", label: "Blur" },
        { value: "frosted", label: "Frosted" }
      ], glass.style, (value) => {
        glass.style = value;
        blurSlider.classList.toggle("vnm-disabled", value === "solid");
        changed(true);
      })),
      help("Clear only tints what’s behind the window. Blur also blurs it; Frosted adds a light, grainy sheen and a bright edge."),
      slider("Opacity", { ...LIMITS.opacity, unit: "%", reset: defaults.glass.opacity }, glass.opacity, (value) => {
        glass.opacity = value;
        changed();
      }),
      blurSlider,
      help("Opacity is how strongly the theme’s panel color covers what’s behind: 0% is see-through, 100% is solid."),
      checkbox("Glass on the message input", glass.inputBar, (value) => {
        glass.inputBar = value;
        changed(true);
      })
    ]));
    if (scroller && scrollTop)
      scroller.scrollTop = scrollTop;
  }
}
var UI_CSS = `
.vnm-root { padding: 10px 12px; color: var(--lumiverse-text); font-size: 13px; container-type: inline-size; }
.vnm-section { margin-bottom: 10px; border: 1px solid var(--lumiverse-border); border-radius: var(--lumiverse-radius); padding: 0 10px; background: var(--lumiverse-fill-subtle); }
.vnm-section[open] { padding-bottom: 8px; }
.vnm-section-title { display: flex; align-items: center; gap: 6px; cursor: pointer; font-weight: 600; padding: 8px 0; color: var(--lumiverse-text); list-style: none; user-select: none; }
.vnm-section-title::-webkit-details-marker { display: none; }
.vnm-section-title::before { content: ''; flex: none; width: 6px; height: 6px; margin: 0 3px 0 1px; border-right: 1.5px solid var(--lumiverse-text-dim); border-bottom: 1.5px solid var(--lumiverse-text-dim); transform: rotate(-45deg); transition: transform var(--lumiverse-transition-fast, 0.15s); }
.vnm-section[open] > .vnm-section-title::before { transform: rotate(45deg); }
.vnm-section-title:hover::before { border-color: var(--lumiverse-text); }
.vnm-field { display: grid; grid-template-columns: minmax(72px, 34%) minmax(0, 1fr); align-items: center; gap: 8px; margin: 6px 0; }
.vnm-field-control { display: flex; align-items: center; gap: 6px; min-width: 0; }
.vnm-field-control > .vnm-input { flex: 1; min-width: 0; width: 100%; }
.vnm-label { color: var(--lumiverse-text-muted); }
.vnm-note { color: var(--lumiverse-text-dim); font-size: 12px; line-height: 1.45; margin: 6px 0; }
.vnm-dim { color: var(--lumiverse-text-dim); font-size: 12px; white-space: pre-line; }
.vnm-dim:empty { display: none; }
.vnm-btn { padding: 4px 10px; border-radius: var(--lumiverse-radius); border: 1px solid var(--lumiverse-border); background: var(--lumiverse-fill); color: var(--lumiverse-text); cursor: pointer; font: inherit; line-height: 1.4; }
.vnm-btn:hover:not(:disabled) { border-color: var(--lumiverse-border-hover); background: var(--lumiverse-fill-hover, var(--lumiverse-fill)); }
.vnm-btn:focus-visible, .vnm-input:focus-visible, .vnm-number:focus-visible, .vnm-section-title:focus-visible { outline: 2px solid var(--lumiverse-primary, var(--lumiverse-accent)); outline-offset: 1px; }
.vnm-btn-primary { border-color: var(--lumiverse-primary, var(--lumiverse-accent)); }
.vnm-icon-btn { flex: none; width: 28px; height: 28px; padding: 0; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; }
.vnm-icon-btn[hidden] { display: none; }
.vnm-check { display: flex; align-items: flex-start; gap: 8px; margin: 8px 0; cursor: pointer; }
.vnm-check input { margin: 2px 0 0; flex: none; accent-color: var(--lumiverse-primary, var(--lumiverse-accent)); }
.vnm-check-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.vnm-hint { color: var(--lumiverse-text-dim); font-size: 12px; line-height: 1.4; }
.vnm-hide-help .vnm-help, .vnm-hide-help .vnm-hint { display: none; }
.vnm-input { min-width: 0; padding: 4px 8px; border-radius: var(--lumiverse-radius); border: 1px solid var(--lumiverse-border); background: var(--lumiverse-fill); color: var(--lumiverse-text); font: inherit; }
.vnm-slider { margin: 6px 0 2px; }
.vnm-slider-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--lumiverse-text-muted); min-height: 28px; }
.vnm-slider-value { display: inline-flex; align-items: center; gap: 4px; color: var(--lumiverse-text); }
.vnm-number { width: 64px; padding: 2px 6px; border-radius: var(--lumiverse-radius); border: 1px solid transparent; background: transparent; color: var(--lumiverse-text); font: inherit; font-variant-numeric: tabular-nums; text-align: right; -moz-appearance: textfield; }
.vnm-number::-webkit-inner-spin-button, .vnm-number::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
.vnm-number:hover, .vnm-number:focus { border-color: var(--lumiverse-border); background: var(--lumiverse-fill); }
.vnm-unit { color: var(--lumiverse-text-dim); min-width: 1ch; }
.vnm-slider-value .vnm-icon-btn { width: 24px; height: 24px; font-size: 13px; }
.vnm-range { display: block; width: 100%; margin: 0; }
@media (pointer: fine) { .vnm-root input.vnm-range { min-height: 24px; } }
.vnm-root input.vnm-range::-webkit-slider-runnable-track { background: linear-gradient(to right, var(--lumiverse-primary, var(--lumiverse-accent)) var(--vnm-fill, 0%), var(--lumiverse-border) var(--vnm-fill, 0%)); }
.vnm-root input.vnm-range::-moz-range-track { background: var(--lumiverse-border); }
.vnm-root input.vnm-range::-moz-range-progress { height: 4px; border-radius: 2px; background: var(--lumiverse-primary, var(--lumiverse-accent)); }
@media (pointer: fine) { .vnm-root input.vnm-range::-webkit-slider-thumb { width: 16px; height: 16px; margin-top: -6px; } .vnm-root input.vnm-range::-moz-range-thumb { width: 16px; height: 16px; } }
/* Equal segments filling the row, so a narrow drawer never wraps them unevenly. */
.vnm-segmented { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 2px; width: 100%; box-sizing: border-box; padding: 2px; border-radius: var(--lumiverse-radius); border: 1px solid var(--lumiverse-border); background: var(--lumiverse-fill); }
.vnm-segment { min-width: 0; padding: 4px 6px; border: none; border-radius: calc(var(--lumiverse-radius) - 2px); background: transparent; color: var(--lumiverse-text-muted); font: inherit; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.vnm-field:has(.vnm-segmented-wide) { grid-template-columns: minmax(0, 1fr); gap: 4px; }
.vnm-segment:hover { color: var(--lumiverse-text); }
.vnm-segment[aria-checked="true"] { background: color-mix(in srgb, var(--lumiverse-primary, var(--lumiverse-accent)) 26%, transparent); color: var(--lumiverse-text); box-shadow: inset 0 0 0 1px var(--lumiverse-primary, var(--lumiverse-accent)); }
.vnm-segment:focus-visible { outline: 2px solid var(--lumiverse-primary, var(--lumiverse-accent)); outline-offset: 1px; }
.vnm-subhead { margin: 12px 0 2px; color: var(--lumiverse-text-dim); font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
.vnm-status { margin: 8px 0 2px; padding: 6px 8px; border-radius: var(--lumiverse-radius); background: var(--lumiverse-fill); color: var(--lumiverse-text-muted); font-size: 12px; }
.vnm-disabled { opacity: 0.45; pointer-events: none; }
@container (max-width: 440px) {
  /* Four choices in two rows of two. */
  .vnm-segmented:has(> :nth-child(4)) { grid-auto-flow: row; grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 340px) {
  .vnm-field { grid-template-columns: minmax(0, 1fr); gap: 4px; }
}
`;

// src/frontend/pages.ts
var FENCE = /^\s{0,3}(`{3,}|~{3,})/;
var BLOCK_TAGS = "div|details|table|thead|tbody|tr|section|article|aside|figure|ul|ol|dl|blockquote|pre|style|script|center|font|span|p|summary|svg";
var OPEN_TAG = new RegExp(`<(${BLOCK_TAGS})\\b[^>]*?(/?)>`, "gi");
var CLOSE_TAG = new RegExp(`</(${BLOCK_TAGS})\\s*>`, "gi");
function htmlDepthChange(line) {
  let change = 0;
  for (const match of line.matchAll(OPEN_TAG))
    if (match[2] !== "/")
      change++;
  for (const _ of line.matchAll(CLOSE_TAG))
    change--;
  return change;
}
var isTableRow = (line) => /^\s*\|/.test(line);
function splitPieces(source, splitAt) {
  const pieces = [];
  let current = null;
  let fence = null;
  let html = 0;
  let previousLine = "";
  const close = () => {
    if (current)
      pieces.push(current);
    current = null;
  };
  let offset = 0;
  for (const line of source.split(`
`)) {
    const lineStart = offset;
    const lineEnd = offset + line.length;
    offset = lineEnd + 1;
    const blank = line.trim() === "";
    const keepTogether = fence !== null || html > 0;
    if (!keepTogether) {
      if (blank) {
        close();
        previousLine = line;
        continue;
      }
      if (splitAt === "line" && current && !(isTableRow(line) && isTableRow(previousLine)))
        close();
    }
    if (!current) {
      if (blank) {
        previousLine = line;
        continue;
      }
      current = { start: lineStart + (line.length - line.trimStart().length), end: lineEnd };
    }
    current.end = blank ? current.end : lineStart + line.trimEnd().length;
    const fenceMatch = FENCE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (fence === null)
        fence = marker[0];
      else if (marker[0] === fence)
        fence = null;
    } else if (fence === null) {
      html = Math.max(0, html + htmlDepthChange(line));
    }
    previousLine = line;
  }
  close();
  return pieces;
}
function paginate(source, splitAt, perPage) {
  const pieces = splitPieces(source, splitAt);
  if (pieces.length === 0)
    return [{ start: 0, end: source.length }];
  const pages = [];
  for (let index = 0;index < pieces.length; index += perPage) {
    const group = pieces.slice(index, index + perPage);
    pages.push({ start: group[0].start, end: group[group.length - 1].end });
  }
  return pages;
}

// src/frontend/vn.ts
var HISTORY = 200;
var LIST_SELECTOR = '[data-component="ChatView"] [data-component="MessageList"]';
var ICONS = {
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  latest: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/></svg>',
  log: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6 18 18"/><path d="M18 6 6 18"/></svg>'
};
function el2(tag, className, text) {
  const node = document.createElement(tag);
  if (className)
    node.className = className;
  if (text !== undefined)
    node.textContent = text;
  return node;
}
function iconButton2(icon, label, onClick) {
  const node = el2("button", "vnm-wbtn");
  node.type = "button";
  node.innerHTML = icon;
  node.title = label;
  node.setAttribute("aria-label", label);
  node.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return node;
}
function isEditable(target) {
  if (!(target instanceof HTMLElement))
    return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}
function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
function renderPlain(source) {
  return source.split(/\n\s*\n/).map((paragraph) => {
    let html = escapeHtml(paragraph.trim());
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>");
    html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, "$1<em>$2</em>");
    html = html.replace(/(^|\W)_(?!\s)(.+?)_(?!\w)/g, "$1<em>$2</em>");
    html = html.replace(/(&#34;|“)(.+?)(&#34;|”)/g, '<q class="vnm-quote">$1$2$3</q>');
    return `<p>${html.replace(/\n/g, "<br>")}</p>`;
  }).join("");
}

class VNWindow {
  ctx;
  getSettings;
  onLogChange;
  element = el2("div", "vnm-window");
  nameplate = el2("div", "vnm-nameplate");
  swipes = el2("div", "vnm-swipes");
  text = el2("div", "vnm-text");
  pageHost = el2("div", "vnm-page");
  streamHost = el2("div", "vnm-stream");
  counter = el2("span", "vnm-counter");
  prevButton;
  nextButton;
  latestButton;
  logBar = el2("div", "vnm-logbar");
  active = false;
  chatId = null;
  messages = [];
  position = null;
  pageCache = new Map;
  preview = null;
  previewKey = "";
  previewSupported;
  fetchSeq = 0;
  refreshTimer = null;
  streaming = false;
  streamFrame = null;
  listObserver = null;
  observedList = null;
  logOpen = false;
  swipeSignature = "";
  cleanups = [];
  constructor(ctx, getSettings, onLogChange) {
    this.ctx = ctx;
    this.getSettings = getSettings;
    this.onLogChange = onLogChange;
    try {
      this.previewSupported = (ctx.components.listHostSurfaces?.() ?? []).some((surface) => surface.id === "message_preview");
    } catch (error) {
      console.warn("[vn-mode] couldn’t list host surfaces:", error);
      this.previewSupported = false;
    }
    const head = el2("div", "vnm-head");
    head.append(this.nameplate, this.swipes);
    this.text.append(this.pageHost, this.streamHost);
    this.text.addEventListener("click", (event) => this.onTextClick(event), true);
    this.prevButton = iconButton2(ICONS.prev, "Previous page", () => this.step(-1));
    this.nextButton = iconButton2(ICONS.next, "Next page", () => this.step(1));
    this.latestButton = iconButton2(ICONS.latest, "Go to the latest message", () => this.goLatest());
    const logButton = iconButton2(ICONS.log, "Show the chat log", () => this.setLogOpen(true));
    logButton.classList.add("vnm-log-btn");
    const controls = el2("div", "vnm-controls");
    controls.append(logButton, el2("span", "vnm-spacer"), this.latestButton, this.prevButton, this.counter, this.nextButton);
    const panel = el2("div", "vnm-panel");
    panel.append(head, this.text, controls);
    this.element.appendChild(panel);
    const closeLog = el2("button", "vnm-logbar-btn");
    closeLog.type = "button";
    closeLog.innerHTML = `${ICONS.close}<span>Back to the story</span>`;
    closeLog.addEventListener("click", () => this.setLogOpen(false));
    this.logBar.appendChild(closeLog);
    this.element.appendChild(this.logBar);
    this.attachGestures();
    const onKey = (event) => this.onKey(event);
    window.addEventListener("keydown", onKey, true);
    this.cleanups.push(() => window.removeEventListener("keydown", onKey, true));
    const refreshOn = ["MESSAGE_SENT", "MESSAGE_EDITED", "MESSAGE_DELETED", "MESSAGE_SWIPED", "SWIPE_EDITED", "GENERATION_ENDED", "GENERATION_STOPPED"];
    for (const name of refreshOn) {
      this.cleanups.push(ctx.events.on(name, (payload) => {
        const chatId = payload?.chatId;
        if (!chatId || chatId === this.chatId)
          this.scheduleRefresh(name === "MESSAGE_SENT" ? "latest" : "keep");
      }));
    }
    this.cleanups.push(ctx.events.on("GENERATION_STARTED", () => {
      this.scrollListToEnd();
      this.watchList();
    }));
  }
  setActive(active) {
    if (this.active === active)
      return;
    this.active = active;
    if (!active) {
      this.setLogOpen(false);
      this.stopWatchingList();
      this.destroyPreview();
      return;
    }
    this.syncChat();
  }
  syncChat() {
    if (!this.active)
      return;
    const { chatId } = this.ctx.getActiveChat();
    if (chatId !== this.chatId) {
      this.chatId = chatId;
      this.messages = [];
      this.position = null;
      this.pageCache.clear();
      this.setLogOpen(false);
      this.destroyPreview();
      this.render();
      if (chatId)
        this.scheduleRefresh("latest", 0);
    }
    this.watchList();
  }
  settingsChanged() {
    this.pageCache.clear();
    if (this.active)
      this.render();
  }
  get isLogOpen() {
    return this.logOpen;
  }
  setLogOpen(open) {
    if (this.logOpen === open)
      return;
    this.logOpen = open;
    this.element.classList.toggle("vnm-window-log", open);
    this.onLogChange(open);
    if (open) {
      this.scrollListToEnd();
      requestAnimationFrame(() => requestAnimationFrame(() => this.scrollListToEnd()));
      window.setTimeout(() => this.scrollListToEnd(), 300);
    } else {
      requestAnimationFrame(() => this.scrollListToEnd());
    }
  }
  destroy() {
    for (const cleanup of this.cleanups.splice(0))
      cleanup();
    if (this.refreshTimer !== null)
      window.clearTimeout(this.refreshTimer);
    if (this.streamFrame !== null)
      cancelAnimationFrame(this.streamFrame);
    this.stopWatchingList();
    this.destroyPreview();
    this.element.remove();
  }
  scheduleRefresh(go, delay = 120) {
    if (!this.active || !this.chatId)
      return;
    if (this.refreshTimer !== null)
      window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      this.refresh(go);
    }, delay);
  }
  async refresh(go) {
    const chatId = this.chatId;
    if (!chatId)
      return;
    const seq = ++this.fetchSeq;
    let messages;
    try {
      messages = await this.readMessages(chatId);
    } catch (error) {
      console.warn("[vn-mode] couldn’t read the chat’s messages:", error);
      return;
    }
    if (seq !== this.fetchSeq || chatId !== this.chatId)
      return;
    const previousLast = this.shownMessages().at(-1)?.id;
    this.messages = [...messages].sort((a, b) => a.index_in_chat - b.index_in_chat);
    this.pageCache.clear();
    const shown = this.shownMessages();
    const last = shown.at(-1);
    const stillThere = this.position && shown.some((message) => message.id === this.position.messageId);
    if (!stillThere || (go === "latest" || this.followReply) && last && last.id !== previousLast) {
      this.position = last ? { messageId: last.id, page: 0 } : null;
      if (last && last.id !== previousLast)
        this.followReply = false;
    }
    this.render();
  }
  followReply = false;
  async readMessages(chatId) {
    const host = this.ctx;
    if (typeof host.messages.getRecent === "function") {
      const recent = host.messages.getRecent(HISTORY);
      if (recent.every((message) => !message.chat_id || message.chat_id === chatId))
        return recent;
    }
    const page = typeof host.chats.getMessages === "function" ? await host.chats.getMessages(chatId, { limit: HISTORY, tail: true }) : await fetch(`/api/v1/chats/${encodeURIComponent(chatId)}/messages?tail=true&limit=${HISTORY}`, {
      credentials: "include",
      headers: { Accept: "application/json" }
    }).then((response) => {
      if (!response.ok)
        throw new Error(`HTTP ${response.status}`);
      return response.json();
    });
    return Array.isArray(page) ? page : page.data ?? [];
  }
  shownMessages() {
    const settings = this.getSettings();
    return this.messages.filter((message) => (settings.vn.showUser || !message.is_user) && !message.extra?.hidden);
  }
  pages(message) {
    let pages = this.pageCache.get(message.id);
    if (!pages) {
      const { splitAt, perPage } = this.getSettings().vn;
      pages = paginate(message.content ?? "", splitAt, perPage);
      this.pageCache.set(message.id, pages);
    }
    return pages;
  }
  current() {
    const shown = this.shownMessages();
    if (shown.length === 0)
      return null;
    let index = this.position ? shown.findIndex((message) => message.id === this.position.messageId) : -1;
    if (index === -1)
      index = shown.length - 1;
    const message = shown[index];
    const pages = this.pages(message);
    const page = Math.min(Math.max(0, this.position?.page ?? 0), pages.length - 1);
    this.position = { messageId: message.id, page };
    return { message, index, pages, page };
  }
  canStep(direction) {
    if (this.streaming)
      return false;
    const here = this.current();
    if (!here)
      return false;
    const shown = this.shownMessages();
    if (direction < 0)
      return here.page > 0 || here.index > 0;
    return here.page < here.pages.length - 1 || here.index < shown.length - 1;
  }
  step(direction) {
    if (!this.canStep(direction))
      return;
    const here = this.current();
    const shown = this.shownMessages();
    if (direction > 0) {
      if (here.page < here.pages.length - 1)
        this.position = { messageId: here.message.id, page: here.page + 1 };
      else
        this.position = { messageId: shown[here.index + 1].id, page: 0 };
    } else if (here.page > 0) {
      this.position = { messageId: here.message.id, page: here.page - 1 };
    } else {
      const previous = shown[here.index - 1];
      this.position = { messageId: previous.id, page: this.pages(previous).length - 1 };
    }
    this.render();
  }
  goLatest() {
    const last = this.shownMessages().at(-1);
    if (!last)
      return;
    this.position = { messageId: last.id, page: this.pages(last).length - 1 };
    this.render();
  }
  onKey(event) {
    if (!this.active || this.logOpen || !this.element.isConnected)
      return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
      return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    if (isEditable(document.activeElement) || isEditable(event.target))
      return;
    if (document.querySelector('[role="dialog"][aria-modal="true"]'))
      return;
    if (window.getSelection()?.toString())
      return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.step(event.key === "ArrowLeft" ? -1 : 1);
  }
  onTextClick(event) {
    if (!this.getSettings().vn.tapToAdvance || this.suppressClick)
      return;
    const target = event.target;
    if (target?.closest('a, button, input, textarea, select, summary, details, img, video, audio, [role="button"]'))
      return;
    if (window.getSelection()?.toString())
      return;
    this.step(1);
  }
  suppressClick = false;
  attachGestures() {
    let start = null;
    this.text.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse")
        return;
      start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    });
    this.text.addEventListener("pointerup", (event) => {
      if (!start || event.pointerId !== start.id)
        return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      start = null;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5)
        return;
      this.suppressClick = true;
      window.setTimeout(() => this.suppressClick = false, 350);
      this.step(dx < 0 ? 1 : -1);
    });
    this.text.addEventListener("pointercancel", () => start = null);
  }
  render() {
    if (!this.active)
      return;
    if (this.streaming) {
      this.renderStream();
      return;
    }
    this.element.classList.remove("vnm-window-streaming");
    const here = this.current();
    const chatId = this.chatId;
    if (!here || !chatId) {
      this.nameplate.hidden = true;
      this.swipes.replaceChildren();
      this.swipeSignature = "";
      this.destroyPreview();
      this.pageHost.replaceChildren();
      this.counter.textContent = "";
      this.updateButtons();
      return;
    }
    const { message, pages, page } = here;
    this.nameplate.hidden = !message.name;
    this.nameplate.textContent = message.name;
    this.nameplate.classList.toggle("vnm-nameplate-user", message.is_user);
    this.element.dataset.vnmMessage = message.id;
    this.element.dataset.vnmPage = String(page);
    this.counter.textContent = pages.length > 1 ? `${page + 1} / ${pages.length}` : "";
    this.renderSwipes(message);
    this.showPage(chatId, message, pages[page]);
    this.updateButtons();
  }
  updateButtons() {
    this.prevButton.disabled = !this.canStep(-1);
    this.nextButton.disabled = !this.canStep(1);
    const last = this.shownMessages().at(-1);
    const atLatest = !last || this.streaming || this.position?.messageId === last.id;
    this.latestButton.hidden = atLatest;
  }
  showPage(chatId, message, page) {
    this.streamHost.replaceChildren();
    this.text.style.setProperty("--lumiverse-font-scale", String(this.fontScale()));
    const props = { chatId, messageId: message.id, start: page.start, end: page.end };
    const key = JSON.stringify(props);
    if (key === this.previewKey && this.preview)
      return;
    this.previewKey = key;
    if (!this.previewSupported) {
      this.destroyPreview();
      const fallback = el2("div", "vnm-plain");
      fallback.innerHTML = renderPlain(message.content.slice(page.start, page.end));
      this.pageHost.replaceChildren(fallback);
      this.text.scrollTop = 0;
      return;
    }
    if (this.preview) {
      this.preview.update(props);
    } else {
      this.pageHost.replaceChildren();
      this.preview = this.ctx.components.mountHostSurface(this.pageHost, "message_preview", props);
    }
    this.text.scrollTop = 0;
  }
  destroyPreview() {
    try {
      this.preview?.destroy();
    } catch {}
    this.preview = null;
    this.previewKey = "";
  }
  fontScale() {
    const base = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--lumiverse-font-scale")) || 1;
    return base * (this.getSettings().vn.textSize / 100);
  }
  renderSwipes(message) {
    const last = this.messages.at(-1);
    const controls = message.is_user || !last || last.id !== message.id ? null : document.querySelector(`${LIST_SELECTOR} [data-message-id="${CSS.escape(message.id)}"] [data-component="SwipeControls"]`);
    const buttons = controls ? [...controls.querySelectorAll("button")] : [];
    const counter = controls?.querySelector("span")?.textContent?.trim() ?? "";
    const signature = buttons.length < 2 ? "" : `${message.id}|${counter}|${buttons.map((button) => button.disabled).join()}`;
    if (signature === this.swipeSignature)
      return;
    this.swipeSignature = signature;
    this.swipes.replaceChildren();
    if (!signature)
      return;
    const [previous, next] = [buttons[0], buttons[buttons.length - 1]];
    const back = iconButton2(ICONS.prev, "Previous swipe", () => previous.click());
    back.disabled = previous.disabled;
    const forward = iconButton2(ICONS.next, "Next swipe", () => next.click());
    forward.disabled = next.disabled;
    this.swipes.append(back, el2("span", "vnm-swipe-count", counter), forward);
  }
  watchList() {
    const list = document.querySelector(LIST_SELECTOR);
    if (list === this.observedList)
      return;
    this.stopWatchingList();
    if (!list || !this.active)
      return;
    this.observedList = list;
    this.listObserver = new MutationObserver(() => this.scheduleStreamCheck());
    this.listObserver.observe(list, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["data-part"] });
    this.scheduleStreamCheck();
  }
  stopWatchingList() {
    this.listObserver?.disconnect();
    this.listObserver = null;
    this.observedList = null;
  }
  scheduleStreamCheck() {
    if (this.streamFrame !== null)
      return;
    this.streamFrame = requestAnimationFrame(() => {
      this.streamFrame = null;
      this.checkStream();
    });
  }
  streamingCard() {
    return document.querySelector(`${LIST_SELECTOR} [data-part="streaming"]`);
  }
  checkStream() {
    if (!this.active)
      return;
    const card = this.streamingCard();
    if (card && !this.streaming) {
      this.streaming = true;
      this.destroyPreview();
      this.pageHost.replaceChildren();
    } else if (!card && this.streaming) {
      this.streaming = false;
      this.streamHost.replaceChildren();
      this.followReply = true;
      this.scheduleRefresh("latest", 0);
    }
    if (this.streaming)
      this.renderStream();
    else if (this.swipes.childElementCount || this.messages.length)
      this.refreshSwipes();
  }
  refreshSwipes() {
    const here = this.current();
    if (here)
      this.renderSwipes(here.message);
  }
  renderStream() {
    const card = this.streamingCard();
    if (!card)
      return;
    this.element.classList.add("vnm-window-streaming");
    const content = card.querySelector('[data-component="MessageContent"]');
    const name = card.querySelector('[class*="_name_"]')?.textContent?.trim() ?? "";
    this.nameplate.hidden = !name;
    this.nameplate.textContent = name;
    this.nameplate.classList.remove("vnm-nameplate-user");
    this.swipes.replaceChildren();
    this.swipeSignature = "";
    this.counter.textContent = "";
    this.text.style.setProperty("--lumiverse-font-scale", String(this.fontScale()));
    if (!content?.textContent?.trim()) {
      if (!this.streamHost.querySelector(".vnm-typing")) {
        const dots = el2("div", "vnm-typing");
        dots.setAttribute("aria-label", `${name || "The character"} is writing`);
        dots.append(el2("span"), el2("span"), el2("span"));
        this.streamHost.replaceChildren(dots);
      }
    } else {
      const copy = content.cloneNode(true);
      const prose = copy.querySelector('[class*="_prose_"]') ?? copy;
      const blocks = [...prose.children];
      const keep = this.getSettings().vn.perPage;
      for (const block of blocks.slice(0, Math.max(0, blocks.length - keep)))
        block.remove();
      this.streamHost.replaceChildren(copy);
      this.text.scrollTop = this.text.scrollHeight;
    }
    this.updateButtons();
  }
  scrollListToEnd() {
    const list = document.querySelector(LIST_SELECTOR);
    if (list)
      list.scrollTop = list.scrollHeight;
  }
}

// src/frontend.ts
var SNAPSHOT_KEY = "vn-mode:settings";
var TAB_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="10" width="19" height="10.5" rx="2.5"/><path d="M5 10V7.5A1.5 1.5 0 0 1 6.5 6h5A1.5 1.5 0 0 1 13 7.5V10"/><path d="M6 14.5h9"/><path d="M6 17.5h6"/></svg>';
var LAYOUT_ICONS = {
  vn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="12" width="18" height="8" rx="2"/><path d="M7 16h7"/><circle cx="12" cy="6.5" r="2.5"/></svg>',
  bubbles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="8" height="6" rx="2"/><rect x="14" y="10" width="8" height="6" rx="2"/><rect x="2" y="16" width="8" height="4" rx="2"/></svg>',
  off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h10"/></svg>'
};
var LAYOUT_LABELS = {
  vn: "Visual novel window",
  bubbles: "Left and right bubbles",
  off: "Normal chat"
};
var LAYOUT_ORDER = ["vn", "bubbles", "off"];
var BAR_CSS = `
.vnm-bar-button { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 30px; height: 26px; padding: 0; border: none; border-radius: var(--lcs-radius-xs, 6px); background: transparent; color: var(--lumiverse-text-dim, rgba(230, 230, 240, 0.4)); cursor: pointer; transition: color 120ms ease, background 120ms ease; }
.vnm-bar-button:hover { color: var(--lumiverse-text, rgba(230, 230, 240, 0.92)); background: var(--lumiverse-fill, rgba(255, 255, 255, 0.06)); }
.vnm-bar-button svg { width: 15px; height: 15px; }
`;
function readSnapshot() {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
function writeSnapshot(settings) {
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(settings));
  } catch {}
}
function setup(ctx) {
  let settings = readSnapshot() ?? defaultSettings();
  let stateReceived = false;
  const cleanups = [];
  cleanups.push(ctx.dom.addStyle(UI_CSS + LAYOUT_CSS + BAR_CSS));
  let ui = null;
  const dock = ctx.ui.mount("chat_bottom_dock");
  dock.classList.add("vnm-dock");
  const vnWindow = new VNWindow(ctx, () => settings, (open) => layout.setLogOpen(open));
  dock.appendChild(vnWindow.element);
  cleanups.push(() => vnWindow.destroy());
  const layout = new LayoutApplier(() => settings, (current) => {
    vnWindow.setActive(current === "vn");
    syncBarButton();
    ui?.layoutChanged();
  });
  cleanups.push(() => layout.destroy());
  const chatBar = ctx.ui.mount("chat_actions");
  chatBar.style.display = "contents";
  const barButton = document.createElement("button");
  barButton.type = "button";
  barButton.className = "vnm-bar-button";
  barButton.addEventListener("click", () => switchLayout());
  function syncBarButton() {
    const current = layout.layout;
    const next = LAYOUT_ORDER[(LAYOUT_ORDER.indexOf(current) + 1) % LAYOUT_ORDER.length];
    barButton.innerHTML = LAYOUT_ICONS[current];
    barButton.title = `${LAYOUT_LABELS[current]} (click for ${LAYOUT_LABELS[next].toLowerCase()})`;
    barButton.setAttribute("aria-label", `Chat layout: ${LAYOUT_LABELS[current]}. Switch to ${LAYOUT_LABELS[next]}`);
    const show = settings.enabled && settings.showLayoutButton;
    if (show && barButton.parentElement !== chatBar)
      chatBar.appendChild(barButton);
    else if (!show && barButton.parentElement)
      barButton.remove();
  }
  cleanups.push(() => barButton.remove());
  const apply = () => {
    layout.apply();
    document.documentElement.classList.toggle("vnm-tap", settings.vn.tapToAdvance);
    vnWindow.settingsChanged();
    syncBarButton();
    writeSnapshot(settings);
  };
  let saveTimer = null;
  const saveNow = () => {
    if (saveTimer !== null)
      window.clearTimeout(saveTimer);
    saveTimer = null;
    ctx.sendToBackend({ type: "save_settings", settings });
  };
  const saveDebounced = () => {
    if (saveTimer !== null)
      window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 400);
  };
  cleanups.push(() => {
    if (saveTimer !== null)
      saveNow();
  });
  function switchLayout(to) {
    const current = layout.layout;
    const next = to ?? LAYOUT_ORDER[(LAYOUT_ORDER.indexOf(current) + 1) % LAYOUT_ORDER.length];
    if (!settings.enabled)
      settings.enabled = true;
    if (layout.portrait && settings.portraitLayout !== "same")
      settings.portraitLayout = next;
    else
      settings.layout = next;
    apply();
    saveNow();
    ui?.render();
  }
  const controller = {
    getSettings: () => settings,
    settingsChanged: (options) => {
      apply();
      if (options?.now)
        saveNow();
      else
        saveDebounced();
    },
    current: () => ({ layout: layout.layout, portrait: layout.portrait })
  };
  ui = new SettingsUI(controller);
  const tab = ctx.ui.registerDrawerTab({
    id: "vn-mode",
    title: "VN Mode",
    shortName: "VN",
    description: "Chat layouts that keep your character’s model in view",
    keywords: ["vn", "visual novel", "layout", "chat", "bubbles", "glass", "blur", "live2d", "spine"],
    headerTitle: "VN Mode",
    iconSvg: TAB_ICON
  });
  ui.mount(tab.root);
  cleanups.push(() => tab.destroy());
  apply();
  let syncFrame = null;
  const observer = new MutationObserver(() => {
    if (syncFrame !== null)
      return;
    syncFrame = requestAnimationFrame(() => {
      syncFrame = null;
      vnWindow.syncChat();
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
  cleanups.push(() => {
    observer.disconnect();
    if (syncFrame !== null)
      cancelAnimationFrame(syncFrame);
  });
  cleanups.push(ctx.events.on("CHAT_SWITCHED", () => vnWindow.syncChat()));
  const unsubBackend = ctx.onBackendMessage((payload) => {
    const msg = payload;
    switch (msg.type) {
      case "state":
        if (!stateReceived)
          settings = normalizeSettings(msg.settings);
        stateReceived = true;
        apply();
        ui?.render();
        break;
      case "focus_tab":
        tab.activate();
        break;
      case "set_layout":
        switchLayout(msg.layout);
        break;
    }
  });
  cleanups.push(unsubBackend);
  ctx.sendToBackend({ type: "get_state" });
  const retry = window.setTimeout(() => {
    if (!stateReceived)
      ctx.sendToBackend({ type: "get_state" });
  }, 3000);
  cleanups.push(() => window.clearTimeout(retry));
  return () => {
    for (const cleanup of cleanups.reverse()) {
      try {
        cleanup();
      } catch {}
    }
    ctx.dom.cleanup();
  };
}
export {
  setup
};
