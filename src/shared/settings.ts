/**
 * Settings schema, shared by the backend and the frontend.
 */

/** How the chat is laid out. */
export type Layout = 'vn' | 'bubbles' | 'off';

/** What portrait screens (taller than wide: phones, tablets held upright) use. */
export type PortraitLayout = Layout | 'same';

/** Where a visual novel page may end: at blank lines, or at every line break. */
export type SplitAt = 'paragraph' | 'line';

/**
 * - solid: a plain see-through panel
 * - blur: the panel blurs what's behind it
 * - frosted: blur plus a light, grainy tint and a bright edge, like frosted glass
 */
export type GlassStyle = 'solid' | 'blur' | 'frosted';

export interface VNWindowSettings {
  /** Width of the window and the message input, in percent of the chat area. */
  width: number;
  /** Height of the window's text area, in percent of the screen height. */
  height: number;
  /** The same two on portrait screens. */
  portraitWidth: number;
  portraitHeight: number;
  /** How many paragraphs (or lines) a page shows. */
  perPage: number;
  splitAt: SplitAt;
  /** Text size in the window, in percent of the chat's. */
  textSize: number;
  /** Show your own messages in the window too, not only the characters'. */
  showUser: boolean;
  /** A click or tap on the text goes to the next page. */
  tapToAdvance: boolean;
}

export interface BubbleSettings {
  /** Width of a message bubble, in percent of the chat area. */
  width: number;
  portraitWidth: number;
  /** The side the characters' messages are on; yours are on the other side. */
  characterSide: 'left' | 'right';
  /** Width of the message input, in percent of the chat area. */
  inputWidth: number;
}

export interface GlassSettings {
  style: GlassStyle;
  /** How much the panels' tint covers what's behind them, in percent. */
  opacity: number;
  /** Blur radius in px (blur and frosted styles). */
  blur: number;
  /** Give the message input the same glass. */
  inputBar: boolean;
}

export interface VNSettings {
  version: 1;
  enabled: boolean;
  showHelp: boolean;
  /** Layout on landscape screens (and every desktop window wider than tall). */
  layout: Layout;
  portraitLayout: PortraitLayout;
  /** A button in the chat's menu bar that switches between the layouts. */
  showLayoutButton: boolean;
  vn: VNWindowSettings;
  bubbles: BubbleSettings;
  glass: GlassSettings;
}

export const LIMITS = {
  vnWidth: { min: 30, max: 100, step: 1 },
  vnHeight: { min: 10, max: 70, step: 1 },
  perPage: { min: 1, max: 12, step: 1 },
  textSize: { min: 70, max: 180, step: 5 },
  bubbleWidth: { min: 15, max: 100, step: 1 },
  inputWidth: { min: 25, max: 100, step: 1 },
  opacity: { min: 0, max: 100, step: 1 },
  blur: { min: 0, max: 40, step: 1 },
};

export function defaultSettings(): VNSettings {
  return {
    version: 1,
    enabled: true,
    showHelp: true,
    layout: 'vn',
    portraitLayout: 'vn',
    showLayoutButton: true,
    vn: {
      width: 64,
      height: 22,
      portraitWidth: 100,
      portraitHeight: 24,
      perPage: 2,
      splitAt: 'paragraph',
      textSize: 100,
      showUser: true,
      tapToAdvance: true,
    },
    bubbles: {
      width: 30,
      portraitWidth: 82,
      characterSide: 'left',
      inputWidth: 44,
    },
    glass: {
      style: 'frosted',
      opacity: 55,
      blur: 16,
      inputBar: true,
    },
  };
}

function num(value: unknown, limits: { min: number; max: number }, fallback: number): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(limits.max, Math.max(limits.min, number));
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

export function normalizeSettings(raw: unknown): VNSettings {
  const d = defaultSettings();
  const input = obj(raw);
  const vn = obj(input.vn);
  const bubbles = obj(input.bubbles);
  const glass = obj(input.glass);
  return {
    version: 1,
    enabled: bool(input.enabled, d.enabled),
    showHelp: bool(input.showHelp, d.showHelp),
    layout: oneOf(input.layout, ['vn', 'bubbles', 'off'] as const, d.layout),
    portraitLayout: oneOf(input.portraitLayout, ['same', 'vn', 'bubbles', 'off'] as const, d.portraitLayout),
    showLayoutButton: bool(input.showLayoutButton, d.showLayoutButton),
    vn: {
      width: num(vn.width, LIMITS.vnWidth, d.vn.width),
      height: num(vn.height, LIMITS.vnHeight, d.vn.height),
      portraitWidth: num(vn.portraitWidth, LIMITS.vnWidth, d.vn.portraitWidth),
      portraitHeight: num(vn.portraitHeight, LIMITS.vnHeight, d.vn.portraitHeight),
      perPage: Math.round(num(vn.perPage, LIMITS.perPage, d.vn.perPage)),
      splitAt: oneOf(vn.splitAt, ['paragraph', 'line'] as const, d.vn.splitAt),
      textSize: num(vn.textSize, LIMITS.textSize, d.vn.textSize),
      showUser: bool(vn.showUser, d.vn.showUser),
      tapToAdvance: bool(vn.tapToAdvance, d.vn.tapToAdvance),
    },
    bubbles: {
      width: num(bubbles.width, LIMITS.bubbleWidth, d.bubbles.width),
      portraitWidth: num(bubbles.portraitWidth, LIMITS.bubbleWidth, d.bubbles.portraitWidth),
      characterSide: oneOf(bubbles.characterSide, ['left', 'right'] as const, d.bubbles.characterSide),
      inputWidth: num(bubbles.inputWidth, LIMITS.inputWidth, d.bubbles.inputWidth),
    },
    glass: {
      style: oneOf(glass.style, ['solid', 'blur', 'frosted'] as const, d.glass.style),
      opacity: num(glass.opacity, LIMITS.opacity, d.glass.opacity),
      blur: num(glass.blur, LIMITS.blur, d.glass.blur),
      inputBar: bool(glass.inputBar, d.glass.inputBar),
    },
  };
}

/** The layout for a screen of this orientation. */
export function activeLayout(settings: VNSettings, portrait: boolean): Layout {
  if (!settings.enabled) return 'off';
  if (portrait && settings.portraitLayout !== 'same') return settings.portraitLayout;
  return settings.layout;
}
