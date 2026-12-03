/**
 * Puts the chosen layout on the page: classes and CSS variables on <html>
 * that the stylesheet below keys on. Everything targets the chat view's own
 * elements by their stable data attributes, so nothing of Lumiverse's is
 * replaced and its message actions, streaming and settings keep working.
 *
 * - Visual novel: the chat's message list is hidden (still mounted: it
 *   streams replies and comes back as the log), the window sits in the chat's
 *   bottom dock above the input, and the input gets the window's width.
 * - Bubbles: messages get a fixed width, characters' on one side and the
 *   user's on the other, so the middle of the chat stays clear.
 *
 * The Live2D and Spine extensions draw their background-mode models between
 * the chat wallpaper and the chat body, and their front-mode models over the
 * whole app; both are left alone, so the layouts work with either.
 */

import { activeLayout, type Layout, type VNSettings } from '../shared/settings';

const PORTRAIT = '(orientation: portrait)';

export class LayoutApplier {
  private readonly media = window.matchMedia(PORTRAIT);
  private current: Layout = 'off';
  private logOpen = false;
  private readonly onMedia = () => this.onOrientation();

  constructor(
    private readonly getSettings: () => VNSettings,
    /** Called when the layout in effect changes (setting or screen orientation). */
    private readonly onLayout: (layout: Layout) => void,
  ) {
    this.media.addEventListener('change', this.onMedia);
  }

  get portrait(): boolean {
    return this.media.matches;
  }

  get layout(): Layout {
    return this.current;
  }

  setLogOpen(open: boolean): void {
    this.logOpen = open;
    document.documentElement.classList.toggle('vnm-log', open && this.current === 'vn');
  }

  apply(): void {
    const settings = this.getSettings();
    const portrait = this.portrait;
    const layout = activeLayout(settings, portrait);
    const root = document.documentElement;
    root.classList.toggle('vnm-vn', layout === 'vn');
    root.classList.toggle('vnm-bubbles', layout === 'bubbles');
    root.classList.toggle('vnm-log', this.logOpen && layout === 'vn');
    root.classList.toggle('vnm-char-right', settings.bubbles.characterSide === 'right');
    for (const style of ['solid', 'blur', 'frosted'] as const) {
      root.classList.toggle(`vnm-glass-${style}`, layout !== 'off' && settings.glass.style === style);
    }
    root.classList.toggle('vnm-glass-input', layout !== 'off' && settings.glass.inputBar);

    const { vn, bubbles, glass } = settings;
    const vars: Record<string, string> = {
      '--vnm-w': String(portrait ? vn.portraitWidth : vn.width),
      '--vnm-h': String(portrait ? vn.portraitHeight : vn.height),
      '--vnm-bw': String(portrait ? bubbles.portraitWidth : bubbles.width),
      '--vnm-iw': String(portrait ? Math.max(bubbles.inputWidth, bubbles.portraitWidth) : bubbles.inputWidth),
      '--vnm-alpha': String(glass.opacity / 100),
      '--vnm-blur': `${glass.blur}px`,
    };
    for (const [name, value] of Object.entries(vars)) {
      if (layout === 'off') root.style.removeProperty(name);
      else root.style.setProperty(name, value);
    }
    if (layout !== this.current) {
      this.current = layout;
      this.onLayout(layout);
    }
  }

  private onOrientation(): void {
    this.apply();
  }

  destroy(): void {
    this.media.removeEventListener('change', this.onMedia);
    const root = document.documentElement;
    for (const name of ['vnm-vn', 'vnm-bubbles', 'vnm-log', 'vnm-char-right', 'vnm-glass-solid', 'vnm-glass-blur', 'vnm-glass-frosted', 'vnm-glass-input']) {
      root.classList.remove(name);
    }
    for (const name of ['--vnm-w', '--vnm-h', '--vnm-bw', '--vnm-iw', '--vnm-alpha', '--vnm-blur']) root.style.removeProperty(name);
  }
}

// ── Stylesheet ──────────────────────────────────────────────────────────────

const VIEW = '[data-component="ChatView"]';
const COLUMN = `${VIEW} [data-lumiverse-surface="chat-column"]`;
const INNER = `${VIEW} [data-lumiverse-surface="chat-column-inner"]`;
const LIST = `${VIEW} [data-component="MessageList"]`;
const INPUT = `${VIEW} [data-component="InputArea"]`;
const CARD = `${LIST} :is([data-component="MinimalMessage"], [data-component="BubbleMessage"])`;
const MINIMAL = `${LIST} [data-component="MinimalMessage"]`;
const BUBBLE = `${LIST} [data-component="BubbleMessage"]`;

/** The window's width, the same for the input below it (the dock it sits in is 24px narrower than the column). */
// At least 360px (or the whole chat area): narrower, the window and the input squeeze their text and buttons.
const VN_WIDTH = 'min(max(calc(var(--vnm-w) * 1cqw), 360px), calc(100cqw - 24px))';

/** Everything that gets the glass look, per layout. */
const GLASS = [
  'html.vnm-vn .vnm-panel',
  'html.vnm-vn .vnm-logbar-btn',
  `html.vnm-vn.vnm-log ${LIST}`,
  `html.vnm-bubbles ${CARD}`,
  `html.vnm-glass-input ${INPUT}`,
].join(', ');

// A soft grain for the frosted style (SVG turbulence, tiled).
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .5 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.35'/%3E%3C/svg%3E\")";

export const LAYOUT_CSS = `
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
