/**
 * Settings UI rendered into the extension's drawer tab. Same building blocks
 * and look as the Live2D, Spine and Custom Font extensions: collapsible
 * sections that remember whether they're open, label/control fields, sliders
 * with a typed value and a reset, and help text that Global → Show help text
 * hides. Order: Global, Layout, Visual novel window, Left and right bubbles,
 * Glass.
 */

import { LIMITS, defaultSettings, type Layout, type VNSettings } from '../shared/settings';

export interface UIController {
  getSettings(): VNSettings;
  /** Put the current settings on the page and save them. */
  settingsChanged(options?: { now?: boolean }): void;
  /** The layout in effect right now, and whether the screen is portrait. */
  current(): { layout: Layout; portrait: boolean };
}

// ── tiny DOM helpers ────────────────────────────────────────────────────────

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
  const node = el('button', 'vnm-btn', label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

/** A small square button (✕, ↺) that names its action for screen readers and on hover. */
function iconButton(icon: string, label: string, onClick: () => void): HTMLButtonElement {
  const node = button(icon, onClick);
  node.classList.add('vnm-icon-btn');
  node.title = label;
  node.setAttribute('aria-label', label);
  return node;
}

/** A checkbox, with an optional line under its label that says what it does. */
function checkbox(
  label: string,
  checked: boolean,
  onChange: (value: boolean) => void,
  hint?: string,
): HTMLLabelElement {
  const wrap = el('label', 'vnm-check');
  const input = el('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  wrap.appendChild(input);
  const text = el('span', 'vnm-check-text');
  text.appendChild(el('span', undefined, label));
  if (hint) text.appendChild(el('span', 'vnm-hint', hint));
  wrap.appendChild(text);
  return wrap;
}

interface SliderOptions {
  min: number;
  max: number;
  step: number;
  unit?: string;
  /** The default value; a reset button shows whenever the value differs from it. */
  reset?: number;
}

/** A labelled slider whose value can also be typed in. The range input carries the label as its aria-label. */
function slider(
  label: string,
  options: SliderOptions,
  value: number,
  onInput: (value: number) => void,
): HTMLDivElement {
  const decimals = (String(options.step).split('.')[1] ?? '').length;
  const clamp = (next: number) => Number(Math.min(options.max, Math.max(options.min, next)).toFixed(decimals));
  const range = el('input', 'vnm-range');
  range.type = 'range';
  range.min = String(options.min);
  range.max = String(options.max);
  range.step = String(options.step);
  range.setAttribute('aria-label', label);
  const number = el('input', 'vnm-number');
  number.type = 'number';
  number.min = String(options.min);
  number.max = String(options.max);
  number.step = String(options.step);
  number.setAttribute('aria-label', `${label} value`);
  const reset =
    options.reset === undefined
      ? null
      : iconButton('↺', `Reset to ${options.reset}${options.unit ?? ''}`, () => {
          show(options.reset!);
          onInput(options.reset!);
        });
  const show = (next: number) => {
    range.value = String(next);
    number.value = next.toFixed(decimals);
    const fill = ((next - options.min) / (options.max - options.min)) * 100;
    range.style.setProperty('--vnm-fill', `${Math.min(100, Math.max(0, fill))}%`);
    if (reset) reset.hidden = next === options.reset;
  };
  range.addEventListener('input', () => {
    const next = clamp(Number(range.value));
    show(next);
    onInput(next);
  });
  number.addEventListener('change', () => {
    const typed = Number(number.value);
    const next = number.value.trim() === '' || !Number.isFinite(typed) ? Number(range.value) : clamp(typed);
    show(next);
    onInput(next);
  });
  const head = el('div', 'vnm-slider-head');
  head.appendChild(el('span', 'vnm-slider-label', label));
  const valueBox = el('span', 'vnm-slider-value');
  valueBox.appendChild(number);
  if (options.unit) valueBox.appendChild(el('span', 'vnm-unit', options.unit));
  if (reset) valueBox.appendChild(reset);
  head.appendChild(valueBox);
  const wrap = el('div', 'vnm-slider');
  wrap.append(head, range);
  show(value);
  return wrap;
}

// Which sections are open is remembered in this browser, by title.
const SECTION_STATE_KEY = 'vn-mode:open-sections';

function loadSectionState(): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SECTION_STATE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

const sectionState = loadSectionState();

/** A collapsible section, open unless `open: false`; the user's choice is remembered. */
function section(
  title: string,
  children: (HTMLElement | null)[] = [],
  options: { open?: boolean; className?: string } = {},
): HTMLDetailsElement {
  const wrap = el('details', 'vnm-section');
  if (options.className) wrap.classList.add(options.className);
  const defaultOpen = options.open ?? true;
  wrap.open = sectionState[title] ?? defaultOpen;
  wrap.addEventListener('toggle', () => {
    if (wrap.open === (sectionState[title] ?? defaultOpen)) return;
    sectionState[title] = wrap.open;
    try {
      localStorage.setItem(SECTION_STATE_KEY, JSON.stringify(sectionState));
    } catch {
      /* storage unavailable: it's only remembered until the tab reloads */
    }
  });
  wrap.appendChild(el('summary', 'vnm-section-title', title));
  for (const child of children) if (child) wrap.appendChild(child);
  return wrap;
}

/** A label and its control(s), lined up with the other fields. */
function field(label: string, ...controls: HTMLElement[]): HTMLDivElement {
  const wrap = el('div', 'vnm-field');
  wrap.appendChild(el('span', 'vnm-label', label));
  const box = el('div', 'vnm-field-control');
  for (const control of controls) {
    if (control instanceof HTMLInputElement && !control.hasAttribute('aria-label')) {
      control.setAttribute('aria-label', label);
    }
    box.appendChild(control);
  }
  wrap.appendChild(box);
  return wrap;
}

/** An explanation that the Show help text setting hides. */
function help(text: string): HTMLParagraphElement {
  return el('p', 'vnm-note vnm-help', text);
}

/** A row of buttons of which one is chosen, like a select with every option in view. */
function segmented<T extends string>(
  label: string,
  options: Array<{ value: T; label: string }>,
  value: T,
  onChange: (value: T) => void,
): HTMLDivElement {
  const group = el('div', 'vnm-segmented');
  // Several long choices take the drawer's whole width, under their label.
  if (options.length >= 3 && options.map((option) => option.label).join('').length > 24) group.classList.add('vnm-segmented-wide');
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', label);
  for (const option of options) {
    const node = el('button', 'vnm-segment', option.label);
    node.type = 'button';
    node.setAttribute('role', 'radio');
    node.setAttribute('aria-checked', String(option.value === value));
    node.dataset.value = option.value;
    node.addEventListener('click', () => {
      for (const other of group.children) other.setAttribute('aria-checked', String(other === node));
      onChange(option.value);
    });
    group.appendChild(node);
  }
  return group;
}

/** A small heading inside a section. */
function subhead(text: string): HTMLDivElement {
  return el('div', 'vnm-subhead', text);
}

const LAYOUT_NAMES: Record<Layout, string> = {
  vn: 'the visual novel window',
  bubbles: 'left and right bubbles',
  off: 'Lumiverse’s normal chat',
};

export class SettingsUI {
  private root: HTMLElement | null = null;
  private statusLine: HTMLElement | null = null;

  constructor(private controller: UIController) {}

  mount(root: HTMLElement): void {
    this.root = root;
    this.render();
  }

  /** The layout in effect changed (a setting, the command palette, the screen turned). */
  layoutChanged(): void {
    if (this.statusLine) this.statusLine.textContent = this.statusText();
  }

  private statusText(): string {
    const { layout, portrait } = this.controller.current();
    const settings = this.controller.getSettings();
    if (!settings.enabled) return 'Off: Lumiverse’s normal chat is showing.';
    return `Now showing ${LAYOUT_NAMES[layout]} (this screen is ${portrait ? 'portrait' : 'landscape'}).`;
  }

  render(): void {
    const root = this.root;
    if (!root) return;
    const controller = this.controller;
    const settings = controller.getSettings();
    const defaults = defaultSettings();
    const changed = (now = false) => controller.settingsChanged({ now });

    const scroller = root.closest('[class*="scroll" i]') ?? root.parentElement;
    const scrollTop = scroller?.scrollTop ?? 0;

    root.replaceChildren();
    root.classList.add('vnm-root');
    root.classList.toggle('vnm-hide-help', !settings.showHelp);

    // ── Global ──
    root.appendChild(
      section('Global', [
        checkbox(
          'Enabled',
          settings.enabled,
          (value) => {
            settings.enabled = value;
            changed(true);
            this.layoutChanged();
          },
          'Turn off to go back to Lumiverse’s own chat layout without losing your settings.',
        ),
        checkbox('Show help text', settings.showHelp, (value) => {
          settings.showHelp = value;
          changed(true);
          this.render();
        }),
        checkbox(
          'Layout button in the chat bar',
          settings.showLayoutButton,
          (value) => {
            settings.showLayoutButton = value;
            changed(true);
          },
          'A button next to the message input that switches between the layouts.',
        ),
      ]),
    );

    // ── Layout ──
    const layoutOptions: Array<{ value: Layout; label: string }> = [
      { value: 'vn', label: 'Visual novel' },
      { value: 'bubbles', label: 'Left & right' },
      { value: 'off', label: 'Normal' },
    ];
    this.statusLine = el('p', 'vnm-status', this.statusText());
    root.appendChild(
      section('Layout', [
        field(
          'Landscape',
          segmented('Layout on landscape screens', layoutOptions, settings.layout, (value) => {
            settings.layout = value;
            changed(true);
            this.layoutChanged();
          }),
        ),
        field(
          'Portrait',
          segmented(
            'Layout on portrait screens',
            [{ value: 'same', label: 'Same' }, ...layoutOptions] as Array<{ value: VNSettings['portraitLayout']; label: string }>,
            settings.portraitLayout,
            (value) => {
              settings.portraitLayout = value;
              changed(true);
              this.layoutChanged();
            },
          ),
        ),
        help(
          'Visual novel shows one message at a time in a text window at the bottom. Left & right puts the characters’ messages on one side and yours on the other. ' +
            'Portrait screens are taller than wide, like a phone or tablet held upright; the visual novel window suits them best.',
        ),
        this.statusLine,
      ]),
    );

    // ── Visual novel window ──
    const vn = settings.vn;
    root.appendChild(
      section('Visual novel window', [
        slider('Width', { ...LIMITS.vnWidth, unit: '%', reset: defaults.vn.width }, vn.width, (value) => {
          vn.width = value;
          changed();
        }),
        slider('Height', { ...LIMITS.vnHeight, unit: '%', reset: defaults.vn.height }, vn.height, (value) => {
          vn.height = value;
          changed();
        }),
        help('Width is a share of the chat area (the message input gets the same width), height a share of the screen.'),
        subhead('On portrait screens'),
        slider('Portrait width', { ...LIMITS.vnWidth, unit: '%', reset: defaults.vn.portraitWidth }, vn.portraitWidth, (value) => {
          vn.portraitWidth = value;
          changed();
        }),
        slider('Portrait height', { ...LIMITS.vnHeight, unit: '%', reset: defaults.vn.portraitHeight }, vn.portraitHeight, (value) => {
          vn.portraitHeight = value;
          changed();
        }),
        subhead('Pages'),
        slider('Paragraphs per page', { ...LIMITS.perPage, reset: defaults.vn.perPage }, vn.perPage, (value) => {
          vn.perPage = value;
          changed();
        }),
        field(
          'Split at',
          segmented(
            'Split pages at',
            [
              { value: 'paragraph', label: 'Paragraphs' },
              { value: 'line', label: 'Every line' },
            ],
            vn.splitAt,
            (value) => {
              vn.splitAt = value;
              changed(true);
            },
          ),
        ),
        help(
          'A paragraph is text between blank lines. With Every line, each line break starts a new piece too. Code blocks, tables and HTML stay in one piece. ' +
            'A page that doesn’t fit in the window scrolls.',
        ),
        slider('Text size', { ...LIMITS.textSize, unit: '%', reset: defaults.vn.textSize }, vn.textSize, (value) => {
          vn.textSize = value;
          changed();
        }),
        checkbox('Show your messages', vn.showUser, (value) => {
          vn.showUser = value;
          changed(true);
        }, 'Off: the window only shows the characters’ messages.'),
        checkbox('Tap the text to turn the page', vn.tapToAdvance, (value) => {
          vn.tapToAdvance = value;
          changed(true);
        }),
        help(
          '‹ and › (or the ← and → keys, or a swipe on a touch screen) go through the pages and on to the messages before and after. ' +
            'The list button shows the whole chat to scroll back, edit or delete messages; the ‹ › at the top right of the latest reply are its swipes.',
        ),
      ]),
    );

    // ── Bubbles ──
    const bubbles = settings.bubbles;
    root.appendChild(
      section('Left and right bubbles', [
        slider('Bubble width', { ...LIMITS.bubbleWidth, unit: '%', reset: defaults.bubbles.width }, bubbles.width, (value) => {
          bubbles.width = value;
          changed();
        }),
        slider(
          'Portrait bubble width',
          { ...LIMITS.bubbleWidth, unit: '%', reset: defaults.bubbles.portraitWidth },
          bubbles.portraitWidth,
          (value) => {
            bubbles.portraitWidth = value;
            changed();
          },
        ),
        field(
          'Characters',
          segmented(
            'Side for the characters’ messages',
            [
              { value: 'left', label: 'Left' },
              { value: 'right', label: 'Right' },
            ],
            bubbles.characterSide,
            (value) => {
              bubbles.characterSide = value;
              changed(true);
            },
          ),
        ),
        help('Your messages go on the other side.'),
        slider('Input width', { ...LIMITS.inputWidth, unit: '%', reset: defaults.bubbles.inputWidth }, bubbles.inputWidth, (value) => {
          bubbles.inputWidth = value;
          changed();
        }),
        help('Widths are a share of the chat area. A narrow input leaves the bottom of the model in view.'),
      ]),
    );

    // ── Glass ──
    const glass = settings.glass;
    const blurSlider = slider('Blur', { ...LIMITS.blur, unit: 'px', reset: defaults.glass.blur }, glass.blur, (value) => {
      glass.blur = value;
      changed();
    });
    blurSlider.classList.toggle('vnm-disabled', glass.style === 'solid');
    root.appendChild(
      section('Glass', [
        field(
          'Style',
          segmented(
            'Glass style',
            [
              { value: 'solid', label: 'Clear' },
              { value: 'blur', label: 'Blur' },
              { value: 'frosted', label: 'Frosted' },
            ],
            glass.style,
            (value) => {
              glass.style = value;
              blurSlider.classList.toggle('vnm-disabled', value === 'solid');
              changed(true);
            },
          ),
        ),
        help('Clear only tints what’s behind the window. Blur also blurs it; Frosted adds a light, grainy sheen and a bright edge.'),
        slider('Opacity', { ...LIMITS.opacity, unit: '%', reset: defaults.glass.opacity }, glass.opacity, (value) => {
          glass.opacity = value;
          changed();
        }),
        blurSlider,
        help('Opacity is how strongly the theme’s panel color covers what’s behind: 0% is see-through, 100% is solid.'),
        checkbox('Glass on the message input', glass.inputBar, (value) => {
          glass.inputBar = value;
          changed(true);
        }),
      ]),
    );

    if (scroller && scrollTop) scroller.scrollTop = scrollTop;
  }
}

export const UI_CSS = `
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
