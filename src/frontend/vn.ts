/**
 * The visual novel text window.
 *
 * Shows one message at a time, a page (a few paragraphs or lines) at a time,
 * in a window above the message input. ‹ and › (or ← and →, a tap on the
 * text, a swipe on a touch screen) go through the pages; past a message's
 * first or last page they go on to the message before or after it.
 *
 * Pages are drawn by Lumiverse's own message renderer (the message_preview
 * host surface, given a source range), so formatting, display regex and
 * macros look the same as in the chat. A reply that's still being written
 * isn't in the store that renderer reads, so while one streams the window
 * shows a copy of the chat's own streaming message instead, its last
 * paragraphs, and switches to pages when it's done.
 *
 * The chat's message list stays mounted (hidden) under the window: it's what
 * streams the reply, and the Log button shows it again for scrolling back,
 * editing and the other message actions.
 */

import type { SpindleFrontendContext } from 'lumiverse-spindle-types';
import type { VNSettings } from '../shared/settings';
import { paginate, type Page } from './pages';

/** The fields of a chat message the window uses. */
interface ChatMessage {
  id: string;
  is_user: boolean;
  name: string;
  content: string;
  index_in_chat: number;
  extra?: { hidden?: boolean } & Record<string, unknown>;
}

interface Position {
  messageId: string;
  page: number;
}

/** How many of the latest messages the window can page back through. */
const HISTORY = 200;

const LIST_SELECTOR = '[data-component="ChatView"] [data-component="MessageList"]';

const ICONS = {
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  latest: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 17 5-5-5-5"/><path d="m13 17 5-5-5-5"/></svg>',
  log: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6 18 18"/><path d="M18 6 6 18"/></svg>',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function iconButton(icon: string, label: string, onClick: () => void): HTMLButtonElement {
  const node = el('button', 'vnm-wbtn');
  node.type = 'button';
  node.innerHTML = icon;
  node.title = label;
  node.setAttribute('aria-label', label);
  node.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });
  return node;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/**
 * Basic Markdown for hosts without Lumiverse's message renderer surface:
 * paragraphs, line breaks, bold, italics, inline code and quoted dialogue.
 */
function renderPlain(source: string): string {
  return source
    .split(/\n\s*\n/)
    .map((paragraph) => {
      let html = escapeHtml(paragraph.trim());
      html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
      html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
      html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      html = html.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>');
      html = html.replace(/(^|\W)_(?!\s)(.+?)_(?!\w)/g, '$1<em>$2</em>');
      html = html.replace(/(&#34;|“)(.+?)(&#34;|”)/g, '<q class="vnm-quote">$1$2$3</q>');
      return `<p>${html.replace(/\n/g, '<br>')}</p>`;
    })
    .join('');
}

export class VNWindow {
  /** Goes in the chat's bottom dock, right above the message input. */
  readonly element = el('div', 'vnm-window');
  private readonly nameplate = el('div', 'vnm-nameplate');
  private readonly swipes = el('div', 'vnm-swipes');
  private readonly text = el('div', 'vnm-text');
  private readonly pageHost = el('div', 'vnm-page');
  private readonly streamHost = el('div', 'vnm-stream');
  private readonly counter = el('span', 'vnm-counter');
  private readonly prevButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private readonly latestButton: HTMLButtonElement;
  private readonly logBar = el('div', 'vnm-logbar');

  private active = false;
  private chatId: string | null = null;
  private messages: ChatMessage[] = [];
  private position: Position | null = null;
  private pageCache = new Map<string, Page[]>();
  private preview: ReturnType<SpindleFrontendContext['components']['mountHostSurface']> | null = null;
  private previewKey = '';
  private previewSupported: boolean;
  private fetchSeq = 0;
  private refreshTimer: number | null = null;
  private streaming = false;
  private streamFrame: number | null = null;
  private listObserver: MutationObserver | null = null;
  private observedList: Element | null = null;
  private logOpen = false;
  private swipeSignature = '';
  private readonly cleanups: Array<() => void> = [];

  constructor(
    private readonly ctx: SpindleFrontendContext,
    private readonly getSettings: () => VNSettings,
    /** Called when the log opens or closes, so the layout can show the chat's own list. */
    private readonly onLogChange: (open: boolean) => void,
  ) {
    try {
      this.previewSupported = (ctx.components.listHostSurfaces?.() ?? []).some((surface) => surface.id === 'message_preview');
    } catch (error) {
      console.warn('[vn-mode] couldn’t list host surfaces:', error);
      this.previewSupported = false;
    }

    const head = el('div', 'vnm-head');
    head.append(this.nameplate, this.swipes);

    this.text.append(this.pageHost, this.streamHost);
    // Capture: the message renderer inside can stop a click from bubbling up.
    this.text.addEventListener('click', (event) => this.onTextClick(event), true);

    this.prevButton = iconButton(ICONS.prev, 'Previous page', () => this.step(-1));
    this.nextButton = iconButton(ICONS.next, 'Next page', () => this.step(1));
    this.latestButton = iconButton(ICONS.latest, 'Go to the latest message', () => this.goLatest());
    const logButton = iconButton(ICONS.log, 'Show the chat log', () => this.setLogOpen(true));
    logButton.classList.add('vnm-log-btn');
    const controls = el('div', 'vnm-controls');
    controls.append(logButton, el('span', 'vnm-spacer'), this.latestButton, this.prevButton, this.counter, this.nextButton);

    const panel = el('div', 'vnm-panel');
    panel.append(head, this.text, controls);
    this.element.appendChild(panel);

    // While the log is open the window shrinks to this bar.
    const closeLog = el('button', 'vnm-logbar-btn');
    closeLog.type = 'button';
    closeLog.innerHTML = `${ICONS.close}<span>Back to the story</span>`;
    closeLog.addEventListener('click', () => this.setLogOpen(false));
    this.logBar.appendChild(closeLog);
    this.element.appendChild(this.logBar);

    this.attachGestures();

    const onKey = (event: KeyboardEvent) => this.onKey(event);
    // Capture, so ← and → turn pages instead of swiping (Lumiverse's own shortcut).
    window.addEventListener('keydown', onKey, true);
    this.cleanups.push(() => window.removeEventListener('keydown', onKey, true));

    const refreshOn = ['MESSAGE_SENT', 'MESSAGE_EDITED', 'MESSAGE_DELETED', 'MESSAGE_SWIPED', 'SWIPE_EDITED', 'GENERATION_ENDED', 'GENERATION_STOPPED'];
    for (const name of refreshOn) {
      this.cleanups.push(
        ctx.events.on(name, (payload) => {
          const chatId = (payload as { chatId?: string } | null)?.chatId;
          if (!chatId || chatId === this.chatId) this.scheduleRefresh(name === 'MESSAGE_SENT' ? 'latest' : 'keep');
        }),
      );
    }
    this.cleanups.push(
      ctx.events.on('GENERATION_STARTED', () => {
        // Make sure the list's last row (the reply being written) is mounted.
        this.scrollListToEnd();
        this.watchList();
      }),
    );
  }

  /** Start or stop showing the window (the layout is or isn't the visual novel one). */
  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (!active) {
      this.setLogOpen(false);
      this.stopWatchingList();
      this.destroyPreview();
      return;
    }
    this.syncChat();
  }

  /** Follow the open chat. Called when the chat changes and on every DOM change of the app (throttled). */
  syncChat(): void {
    if (!this.active) return;
    const { chatId } = this.ctx.getActiveChat();
    if (chatId !== this.chatId) {
      this.chatId = chatId;
      this.messages = [];
      this.position = null;
      this.pageCache.clear();
      this.setLogOpen(false);
      this.destroyPreview();
      this.render();
      if (chatId) this.scheduleRefresh('latest', 0);
    }
    this.watchList();
  }

  /** Settings changed: pages may split differently. */
  settingsChanged(): void {
    this.pageCache.clear();
    if (this.active) this.render();
  }

  get isLogOpen(): boolean {
    return this.logOpen;
  }

  setLogOpen(open: boolean): void {
    if (this.logOpen === open) return;
    this.logOpen = open;
    this.element.classList.toggle('vnm-window-log', open);
    this.onLogChange(open);
    if (open) {
      // Again once the list has measured its rows (it grows as they mount).
      this.scrollListToEnd();
      requestAnimationFrame(() => requestAnimationFrame(() => this.scrollListToEnd()));
      window.setTimeout(() => this.scrollListToEnd(), 300);
    } else {
      // Back in the window, the list must stay at its end so a reply's row stays mounted.
      requestAnimationFrame(() => this.scrollListToEnd());
    }
  }

  destroy(): void {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    if (this.streamFrame !== null) cancelAnimationFrame(this.streamFrame);
    this.stopWatchingList();
    this.destroyPreview();
    this.element.remove();
  }

  // ── Messages ──────────────────────────────────────────────────────────────

  private scheduleRefresh(go: 'keep' | 'latest', delay = 120): void {
    if (!this.active || !this.chatId) return;
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      void this.refresh(go);
    }, delay);
  }

  /**
   * Read the chat's latest messages: from Lumiverse's own message store when
   * the host offers it (the same store the page renderer reads), otherwise
   * from its API.
   */
  private async refresh(go: 'keep' | 'latest'): Promise<void> {
    const chatId = this.chatId;
    if (!chatId) return;
    const seq = ++this.fetchSeq;
    let messages: ChatMessage[];
    try {
      messages = await this.readMessages(chatId);
    } catch (error) {
      console.warn('[vn-mode] couldn’t read the chat’s messages:', error);
      return;
    }
    if (seq !== this.fetchSeq || chatId !== this.chatId) return;
    const previousLast = this.shownMessages().at(-1)?.id;
    this.messages = [...messages].sort((a, b) => a.index_in_chat - b.index_in_chat);
    this.pageCache.clear();
    const shown = this.shownMessages();
    const last = shown.at(-1);
    const stillThere = this.position && shown.some((message) => message.id === this.position!.messageId);
    if (!stillThere || ((go === 'latest' || this.followReply) && last && last.id !== previousLast)) {
      // A new message (or the reply that was just written): start at its first page.
      this.position = last ? { messageId: last.id, page: 0 } : null;
      if (last && last.id !== previousLast) this.followReply = false;
    }
    this.render();
  }

  /**
   * A reply finished streaming and the window hasn't moved to it yet. Whichever
   * refresh first sees it in the store (the store can lag behind the list)
   * goes to its first page.
   */
  private followReply = false;

  private async readMessages(chatId: string): Promise<ChatMessage[]> {
    const host = this.ctx as unknown as {
      messages: { getRecent?: (limit: number) => Array<ChatMessage & { chat_id?: string }> };
      chats: { getMessages?: (chatId: string, options: { limit: number; tail: boolean }) => Promise<{ data?: ChatMessage[] } | ChatMessage[]> };
    };
    if (typeof host.messages.getRecent === 'function') {
      const recent = host.messages.getRecent(HISTORY);
      if (recent.every((message) => !message.chat_id || message.chat_id === chatId)) return recent;
    }
    const page =
      typeof host.chats.getMessages === 'function'
        ? await host.chats.getMessages(chatId, { limit: HISTORY, tail: true })
        : await fetch(`/api/v1/chats/${encodeURIComponent(chatId)}/messages?tail=true&limit=${HISTORY}`, {
            credentials: 'include',
            headers: { Accept: 'application/json' },
          }).then((response) => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json() as Promise<{ data?: ChatMessage[] } | ChatMessage[]>;
          });
    return Array.isArray(page) ? page : (page.data ?? []);
  }

  /** The messages the window pages through. */
  private shownMessages(): ChatMessage[] {
    const settings = this.getSettings();
    return this.messages.filter((message) => (settings.vn.showUser || !message.is_user) && !message.extra?.hidden);
  }

  private pages(message: ChatMessage): Page[] {
    let pages = this.pageCache.get(message.id);
    if (!pages) {
      const { splitAt, perPage } = this.getSettings().vn;
      pages = paginate(message.content ?? '', splitAt, perPage);
      this.pageCache.set(message.id, pages);
    }
    return pages;
  }

  private current(): { message: ChatMessage; index: number; pages: Page[]; page: number } | null {
    const shown = this.shownMessages();
    if (shown.length === 0) return null;
    let index = this.position ? shown.findIndex((message) => message.id === this.position!.messageId) : -1;
    if (index === -1) index = shown.length - 1;
    const message = shown[index]!;
    const pages = this.pages(message);
    const page = Math.min(Math.max(0, this.position?.page ?? 0), pages.length - 1);
    this.position = { messageId: message.id, page };
    return { message, index, pages, page };
  }

  // ── Navigation ────────────────────────────────────────────────────────────

  private canStep(direction: -1 | 1): boolean {
    if (this.streaming) return false;
    const here = this.current();
    if (!here) return false;
    const shown = this.shownMessages();
    if (direction < 0) return here.page > 0 || here.index > 0;
    return here.page < here.pages.length - 1 || here.index < shown.length - 1;
  }

  step(direction: -1 | 1): void {
    if (!this.canStep(direction)) return;
    const here = this.current()!;
    const shown = this.shownMessages();
    if (direction > 0) {
      if (here.page < here.pages.length - 1) this.position = { messageId: here.message.id, page: here.page + 1 };
      else this.position = { messageId: shown[here.index + 1]!.id, page: 0 };
    } else if (here.page > 0) {
      this.position = { messageId: here.message.id, page: here.page - 1 };
    } else {
      const previous = shown[here.index - 1]!;
      this.position = { messageId: previous.id, page: this.pages(previous).length - 1 };
    }
    this.render();
  }

  private goLatest(): void {
    const last = this.shownMessages().at(-1);
    if (!last) return;
    this.position = { messageId: last.id, page: this.pages(last).length - 1 };
    this.render();
  }

  private onKey(event: KeyboardEvent): void {
    if (!this.active || this.logOpen || !this.element.isConnected) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (isEditable(document.activeElement) || isEditable(event.target)) return;
    if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
    if (window.getSelection()?.toString()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.step(event.key === 'ArrowLeft' ? -1 : 1);
  }

  private onTextClick(event: MouseEvent): void {
    if (!this.getSettings().vn.tapToAdvance || this.suppressClick) return;
    const target = event.target as Element | null;
    if (target?.closest('a, button, input, textarea, select, summary, details, img, video, audio, [role="button"]')) return;
    if (window.getSelection()?.toString()) return;
    this.step(1);
  }

  private suppressClick = false;

  /** A horizontal swipe on the window turns the page (touch screens). */
  private attachGestures(): void {
    let start: { x: number; y: number; id: number } | null = null;
    this.text.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') return;
      start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    });
    this.text.addEventListener('pointerup', (event) => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      start = null;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      this.suppressClick = true;
      window.setTimeout(() => (this.suppressClick = false), 350);
      this.step(dx < 0 ? 1 : -1);
    });
    this.text.addEventListener('pointercancel', () => (start = null));
  }

  // ── Drawing ───────────────────────────────────────────────────────────────

  render(): void {
    if (!this.active) return;
    if (this.streaming) {
      this.renderStream();
      return;
    }
    this.element.classList.remove('vnm-window-streaming');
    const here = this.current();
    const chatId = this.chatId;
    if (!here || !chatId) {
      this.nameplate.hidden = true;
      this.swipes.replaceChildren();
      this.swipeSignature = '';
      this.destroyPreview();
      this.pageHost.replaceChildren();
      this.counter.textContent = '';
      this.updateButtons();
      return;
    }
    const { message, pages, page } = here;
    this.nameplate.hidden = !message.name;
    this.nameplate.textContent = message.name;
    this.nameplate.classList.toggle('vnm-nameplate-user', message.is_user);
    this.element.dataset.vnmMessage = message.id;
    this.element.dataset.vnmPage = String(page);
    this.counter.textContent = pages.length > 1 ? `${page + 1} / ${pages.length}` : '';
    this.renderSwipes(message);
    this.showPage(chatId, message, pages[page]!);
    this.updateButtons();
  }

  private updateButtons(): void {
    this.prevButton.disabled = !this.canStep(-1);
    this.nextButton.disabled = !this.canStep(1);
    const last = this.shownMessages().at(-1);
    const atLatest = !last || this.streaming || (this.position?.messageId === last.id);
    this.latestButton.hidden = atLatest;
  }

  private showPage(chatId: string, message: ChatMessage, page: Page): void {
    this.streamHost.replaceChildren();
    this.text.style.setProperty('--lumiverse-font-scale', String(this.fontScale()));
    const props = { chatId, messageId: message.id, start: page.start, end: page.end };
    const key = JSON.stringify(props);
    if (key === this.previewKey && this.preview) return;
    this.previewKey = key;
    if (!this.previewSupported) {
      // Older Lumiverse without the message_preview surface: plain text.
      this.destroyPreview();
      const fallback = el('div', 'vnm-plain');
      fallback.innerHTML = renderPlain(message.content.slice(page.start, page.end));
      this.pageHost.replaceChildren(fallback);
      this.text.scrollTop = 0;
      return;
    }
    if (this.preview) {
      this.preview.update(props);
    } else {
      this.pageHost.replaceChildren();
      this.preview = this.ctx.components.mountHostSurface(this.pageHost, 'message_preview', props);
    }
    this.text.scrollTop = 0;
  }

  private destroyPreview(): void {
    try {
      this.preview?.destroy();
    } catch {
      /* already gone with its root */
    }
    this.preview = null;
    this.previewKey = '';
  }

  /** The chat's font scale times the window's text size. */
  private fontScale(): number {
    const base = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lumiverse-font-scale')) || 1;
    return base * (this.getSettings().vn.textSize / 100);
  }

  /** The chat's own swipe arrows for the latest reply, mirrored in the window's header. */
  private renderSwipes(message: ChatMessage): void {
    const last = this.messages.at(-1);
    const controls =
      message.is_user || !last || last.id !== message.id
        ? null
        : document.querySelector(`${LIST_SELECTOR} [data-message-id="${CSS.escape(message.id)}"] [data-component="SwipeControls"]`);
    const buttons = controls ? [...controls.querySelectorAll<HTMLButtonElement>('button')] : [];
    const counter = controls?.querySelector('span')?.textContent?.trim() ?? '';
    const signature = buttons.length < 2 ? '' : `${message.id}|${counter}|${buttons.map((button) => button.disabled).join()}`;
    if (signature === this.swipeSignature) return;
    this.swipeSignature = signature;
    this.swipes.replaceChildren();
    if (!signature) return;
    const [previous, next] = [buttons[0]!, buttons[buttons.length - 1]!];
    const back = iconButton(ICONS.prev, 'Previous swipe', () => previous.click());
    back.disabled = previous.disabled;
    const forward = iconButton(ICONS.next, 'Next swipe', () => next.click());
    forward.disabled = next.disabled;
    this.swipes.append(back, el('span', 'vnm-swipe-count', counter), forward);
  }

  // ── A reply being written ─────────────────────────────────────────────────

  private watchList(): void {
    const list = document.querySelector(LIST_SELECTOR);
    if (list === this.observedList) return;
    this.stopWatchingList();
    if (!list || !this.active) return;
    this.observedList = list;
    this.listObserver = new MutationObserver(() => this.scheduleStreamCheck());
    this.listObserver.observe(list, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-part'] });
    this.scheduleStreamCheck();
  }

  private stopWatchingList(): void {
    this.listObserver?.disconnect();
    this.listObserver = null;
    this.observedList = null;
  }

  private scheduleStreamCheck(): void {
    if (this.streamFrame !== null) return;
    this.streamFrame = requestAnimationFrame(() => {
      this.streamFrame = null;
      this.checkStream();
    });
  }

  private streamingCard(): Element | null {
    return document.querySelector(`${LIST_SELECTOR} [data-part="streaming"]`);
  }

  private checkStream(): void {
    if (!this.active) return;
    const card = this.streamingCard();
    if (card && !this.streaming) {
      this.streaming = true;
      this.destroyPreview();
      this.pageHost.replaceChildren();
    } else if (!card && this.streaming) {
      this.streaming = false;
      this.streamHost.replaceChildren();
      this.followReply = true;
      this.scheduleRefresh('latest', 0);
    }
    if (this.streaming) this.renderStream();
    else if (this.swipes.childElementCount || this.messages.length) this.refreshSwipes();
  }

  /** Keep the mirrored swipe arrows in step with the chat's (their counter changes without a message event). */
  private refreshSwipes(): void {
    const here = this.current();
    if (here) this.renderSwipes(here.message);
  }

  private renderStream(): void {
    const card = this.streamingCard();
    if (!card) return;
    this.element.classList.add('vnm-window-streaming');
    const content = card.querySelector('[data-component="MessageContent"]');
    const name = card.querySelector('[class*="_name_"]')?.textContent?.trim() ?? '';
    this.nameplate.hidden = !name;
    this.nameplate.textContent = name;
    this.nameplate.classList.remove('vnm-nameplate-user');
    this.swipes.replaceChildren();
    this.swipeSignature = '';
    this.counter.textContent = '';
    this.text.style.setProperty('--lumiverse-font-scale', String(this.fontScale()));
    if (!content?.textContent?.trim()) {
      // Nothing written yet: a typing indicator, so the window isn't just empty.
      if (!this.streamHost.querySelector('.vnm-typing')) {
        const dots = el('div', 'vnm-typing');
        dots.setAttribute('aria-label', `${name || 'The character'} is writing`);
        dots.append(el('span'), el('span'), el('span'));
        this.streamHost.replaceChildren(dots);
      }
    } else {
      const copy = content.cloneNode(true) as HTMLElement;
      // Only the newest paragraphs, like a page that fills as the reply is written.
      const prose = copy.querySelector('[class*="_prose_"]') ?? copy;
      const blocks = [...prose.children];
      const keep = this.getSettings().vn.perPage;
      for (const block of blocks.slice(0, Math.max(0, blocks.length - keep))) block.remove();
      this.streamHost.replaceChildren(copy);
      this.text.scrollTop = this.text.scrollHeight;
    }
    this.updateButtons();
  }

  private scrollListToEnd(): void {
    const list = document.querySelector<HTMLElement>(LIST_SELECTOR);
    if (list) list.scrollTop = list.scrollHeight;
  }
}
