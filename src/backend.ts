/**
 * VN Mode — backend runtime.
 *
 * Keeps the user's settings and adds the command palette entries. Everything
 * else happens in the browser.
 */

declare const spindle: import('lumiverse-spindle-types').SpindleAPI;

import type { BackendToFrontend, FrontendToBackend } from './shared/protocol';
import { normalizeSettings, type VNSettings } from './shared/settings';

const SETTINGS_FILE = 'settings.json';

async function loadSettings(userId?: string): Promise<VNSettings> {
  const raw = await spindle.userStorage.getJson<unknown>(SETTINGS_FILE, {
    fallback: null,
    ...(userId ? { userId } : {}),
  });
  return normalizeSettings(raw);
}

async function saveSettings(settings: VNSettings, userId?: string): Promise<void> {
  await spindle.userStorage.setJson(SETTINGS_FILE, settings, {
    indent: 2,
    ...(userId ? { userId } : {}),
  });
}

function send(payload: BackendToFrontend, userId?: string): void {
  spindle.sendToFrontend(payload, userId);
}

spindle.onFrontendMessage(async (payload, userId) => {
  const msg = payload as FrontendToBackend;
  try {
    switch (msg.type) {
      case 'get_state':
        send({ type: 'state', settings: await loadSettings(userId) }, userId);
        break;
      case 'save_settings':
        await saveSettings(normalizeSettings(msg.settings), userId);
        break;
    }
  } catch (error) {
    spindle.log.error(`vn-mode: error handling ${msg?.type ?? 'message'}: ${String(error)}`);
  }
});

// ── Command palette ─────────────────────────────────────────────────────────

spindle.commands.register([
  {
    id: 'vn-mode-open-settings',
    label: 'VN Mode: Open Settings',
    description: 'Open the VN Mode settings tab',
    keywords: ['vn', 'visual novel', 'layout', 'chat', 'bubbles', 'settings'],
  },
  {
    id: 'vn-mode-next-layout',
    label: 'VN Mode: Switch Layout',
    description: 'Switch between the visual novel window, left and right bubbles, and the normal chat',
    keywords: ['vn', 'visual novel', 'layout', 'bubbles', 'toggle'],
  },
  {
    id: 'vn-mode-visual-novel',
    label: 'VN Mode: Visual Novel Window',
    description: 'Show the chat in a visual novel text window',
    keywords: ['vn', 'visual novel', 'layout'],
  },
  {
    id: 'vn-mode-bubbles',
    label: 'VN Mode: Left and Right Bubbles',
    description: 'Show character messages on one side and yours on the other',
    keywords: ['vn', 'bubbles', 'layout', 'left', 'right'],
  },
  {
    id: 'vn-mode-off',
    label: 'VN Mode: Normal Chat',
    description: 'Go back to Lumiverse’s own chat layout',
    keywords: ['vn', 'layout', 'normal', 'off', 'disable'],
  },
]);

spindle.commands.onInvoked((commandId, _context, origin) => {
  const userId = origin?.userId;
  switch (commandId) {
    case 'vn-mode-open-settings':
      send({ type: 'focus_tab' }, userId);
      break;
    case 'vn-mode-next-layout':
      send({ type: 'set_layout' }, userId);
      break;
    case 'vn-mode-visual-novel':
      send({ type: 'set_layout', layout: 'vn' }, userId);
      break;
    case 'vn-mode-bubbles':
      send({ type: 'set_layout', layout: 'bubbles' }, userId);
      break;
    case 'vn-mode-off':
      send({ type: 'set_layout', layout: 'off' }, userId);
      break;
  }
});

spindle.log.info('vn-mode: backend ready');
