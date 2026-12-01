/**
 * VN Mode — frontend module.
 *
 * Wires the layout, the visual novel window, the settings drawer tab and the
 * backend message channel together. The last settings are kept in
 * localStorage, so a page load puts the layout back before the backend
 * answers.
 */

import type { SpindleFrontendContext } from 'lumiverse-spindle-types';
import { LAYOUT_CSS, LayoutApplier } from './frontend/layout';
import { SettingsUI, UI_CSS, type UIController } from './frontend/ui';
import { VNWindow } from './frontend/vn';
import type { BackendToFrontend } from './shared/protocol';
import { defaultSettings, normalizeSettings, type Layout, type VNSettings } from './shared/settings';

const SNAPSHOT_KEY = 'vn-mode:settings';

// A text box with a name tab: a visual novel window.
const TAB_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="10" width="19" height="10.5" rx="2.5"/><path d="M5 10V7.5A1.5 1.5 0 0 1 6.5 6h5A1.5 1.5 0 0 1 13 7.5V10"/><path d="M6 14.5h9"/><path d="M6 17.5h6"/></svg>';

// The chat bar button's icon for each layout: what's showing now.
const LAYOUT_ICONS: Record<Layout, string> = {
  vn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="12" width="18" height="8" rx="2"/><path d="M7 16h7"/><circle cx="12" cy="6.5" r="2.5"/></svg>',
  bubbles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="8" height="6" rx="2"/><rect x="14" y="10" width="8" height="6" rx="2"/><rect x="2" y="16" width="8" height="4" rx="2"/></svg>',
  off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h10"/></svg>',
};
const LAYOUT_LABELS: Record<Layout, string> = {
  vn: 'Visual novel window',
  bubbles: 'Left and right bubbles',
  off: 'Normal chat',
};
const LAYOUT_ORDER: Layout[] = ['vn', 'bubbles', 'off'];

const BAR_CSS = `
.vnm-bar-button { display: flex; align-items: center; justify-content: center; flex-shrink: 0; width: 30px; height: 26px; padding: 0; border: none; border-radius: var(--lcs-radius-xs, 6px); background: transparent; color: var(--lumiverse-text-dim, rgba(230, 230, 240, 0.4)); cursor: pointer; transition: color 120ms ease, background 120ms ease; }
.vnm-bar-button:hover { color: var(--lumiverse-text, rgba(230, 230, 240, 0.92)); background: var(--lumiverse-fill, rgba(255, 255, 255, 0.06)); }
.vnm-bar-button svg { width: 15px; height: 15px; }
`;

function readSnapshot(): VNSettings | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeSnapshot(settings: VNSettings): void {
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(settings));
  } catch {
    /* storage full or blocked: the next load waits for the backend instead */
  }
}

export function setup(ctx: SpindleFrontendContext) {
  let settings: VNSettings = readSnapshot() ?? defaultSettings();
  let stateReceived = false;

  const cleanups: Array<() => void> = [];
  cleanups.push(ctx.dom.addStyle(UI_CSS + LAYOUT_CSS + BAR_CSS));

  let ui: SettingsUI | null = null;

  // ── The visual novel window, in the chat's bottom dock (right above the input) ──
  const dock = ctx.ui.mount('chat_bottom_dock') as HTMLElement;
  dock.classList.add('vnm-dock');
  const vnWindow = new VNWindow(
    ctx,
    () => settings,
    (open) => layout.setLogOpen(open),
  );
  dock.appendChild(vnWindow.element);
  cleanups.push(() => vnWindow.destroy());

  const layout = new LayoutApplier(
    () => settings,
    (current) => {
      vnWindow.setActive(current === 'vn');
      syncBarButton();
      ui?.layoutChanged();
    },
  );
  cleanups.push(() => layout.destroy());

  // ── Layout button in the chat's menu bar ──
  const chatBar = ctx.ui.mount('chat_actions') as HTMLElement;
  chatBar.style.display = 'contents';
  const barButton = document.createElement('button');
  barButton.type = 'button';
  barButton.className = 'vnm-bar-button';
  barButton.addEventListener('click', () => switchLayout());
  function syncBarButton() {
    const current = layout.layout;
    const next = LAYOUT_ORDER[(LAYOUT_ORDER.indexOf(current) + 1) % LAYOUT_ORDER.length]!;
    barButton.innerHTML = LAYOUT_ICONS[current];
    barButton.title = `${LAYOUT_LABELS[current]} (click for ${LAYOUT_LABELS[next].toLowerCase()})`;
    barButton.setAttribute('aria-label', `Chat layout: ${LAYOUT_LABELS[current]}. Switch to ${LAYOUT_LABELS[next]}`);
    const show = settings.enabled && settings.showLayoutButton;
    if (show && barButton.parentElement !== chatBar) chatBar.appendChild(barButton);
    else if (!show && barButton.parentElement) barButton.remove();
  }
  cleanups.push(() => barButton.remove());

  const apply = () => {
    layout.apply();
    document.documentElement.classList.toggle('vnm-tap', settings.vn.tapToAdvance);
    vnWindow.settingsChanged();
    syncBarButton();
    writeSnapshot(settings);
  };

  // ── Persistence ───────────────────────────────────────────────────────────
  let saveTimer: number | null = null;
  const saveNow = () => {
    if (saveTimer !== null) window.clearTimeout(saveTimer);
    saveTimer = null;
    ctx.sendToBackend({ type: 'save_settings', settings });
  };
  const saveDebounced = () => {
    if (saveTimer !== null) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 400);
  };
  cleanups.push(() => {
    if (saveTimer !== null) saveNow();
  });

  /** Switch the layout for the current screen orientation: to `to`, or the next one. */
  function switchLayout(to?: Layout) {
    const current = layout.layout;
    const next = to ?? LAYOUT_ORDER[(LAYOUT_ORDER.indexOf(current) + 1) % LAYOUT_ORDER.length]!;
    if (!settings.enabled) settings.enabled = true;
    if (layout.portrait && settings.portraitLayout !== 'same') settings.portraitLayout = next;
    else settings.layout = next;
    apply();
    saveNow();
    ui?.render();
  }

  const controller: UIController = {
    getSettings: () => settings,
    settingsChanged: (options) => {
      apply();
      if (options?.now) saveNow();
      else saveDebounced();
    },
    current: () => ({ layout: layout.layout, portrait: layout.portrait }),
  };

  ui = new SettingsUI(controller);
  const tab = ctx.ui.registerDrawerTab({
    id: 'vn-mode',
    title: 'VN Mode',
    shortName: 'VN',
    description: 'Chat layouts that keep your character’s model in view',
    keywords: ['vn', 'visual novel', 'layout', 'chat', 'bubbles', 'glass', 'blur', 'live2d', 'spine'],
    headerTitle: 'VN Mode',
    iconSvg: TAB_ICON,
  });
  ui.mount(tab.root);
  cleanups.push(() => tab.destroy());

  // Put the layout from the last visit back right away.
  apply();

  // ── Following the open chat ───────────────────────────────────────────────
  // The chat view is replaced when another chat or page opens; the window
  // follows by checking (once a frame at most) after the app's DOM changes.
  let syncFrame: number | null = null;
  const observer = new MutationObserver(() => {
    if (syncFrame !== null) return;
    syncFrame = requestAnimationFrame(() => {
      syncFrame = null;
      vnWindow.syncChat();
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
  cleanups.push(() => {
    observer.disconnect();
    if (syncFrame !== null) cancelAnimationFrame(syncFrame);
  });
  cleanups.push(ctx.events.on('CHAT_SWITCHED', () => vnWindow.syncChat()));

  // ── Backend messages ──────────────────────────────────────────────────────
  const unsubBackend = ctx.onBackendMessage((payload) => {
    const msg = payload as BackendToFrontend;
    switch (msg.type) {
      case 'state':
        // Only take settings from the first answer: a second one (from the
        // boot retry) would undo an edit still waiting to be saved.
        if (!stateReceived) settings = normalizeSettings(msg.settings);
        stateReceived = true;
        apply();
        ui?.render();
        break;
      case 'focus_tab':
        tab.activate();
        break;
      case 'set_layout':
        switchLayout(msg.layout);
        break;
    }
  });
  cleanups.push(unsubBackend);

  // ── Boot ──────────────────────────────────────────────────────────────────
  ctx.sendToBackend({ type: 'get_state' });
  const retry = window.setTimeout(() => {
    if (!stateReceived) ctx.sendToBackend({ type: 'get_state' });
  }, 3000);
  cleanups.push(() => window.clearTimeout(retry));

  return () => {
    for (const cleanup of cleanups.reverse()) {
      try {
        cleanup();
      } catch {
        /* best-effort teardown */
      }
    }
    ctx.dom.cleanup();
  };
}
