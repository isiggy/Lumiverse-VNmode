// Headless check of both layouts in a real Lumiverse instance. Run through
// `scripts/dev/lumiverse.sh e2e`, which supplies the env vars.
//
// Logs in, opens the seeded chat and checks:
//   - visual novel: the window sits above the input with the set width and
//     height, the chat's list is hidden, pages turn with ‹ ›, the arrow keys
//     and a tap, and go on to the message before; the page count follows
//     Paragraphs per page and Split at; a page too long for the window scrolls;
//     the log shows the chat's own list
//   - bubbles: the characters' messages on one side, yours on the other, with
//     the set width; Characters: Right swaps them; in both of Lumiverse's
//     message styles, nothing in a narrow bubble's header is squeezed
//   - glass: Clear / Blur / Frosted and Opacity reach the window
//   - portrait and phone screens (portrait and landscape)
//   - settings survive a reload
//   - with --live2d (the Live2D extension deployed and a model bound to the
//     chat's character, e.g. by its own e2e): the model in background mode
//     isn't covered in the middle of the screen, in both layouts
//   - with --stream (lumiverse.sh starts a fake model and a fresh chat): a
//     reply being written shows in the window as it streams, then the window
//     opens the finished reply on its first page
// Each run uses a fresh browser profile. Screenshots go to $LUMI_OUT. Exits
// non-zero if a check fails.

import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const { chromium, devices } = createRequire(process.env.PW_DIR + '/')('playwright');
const BASE = process.env.LUMI_BASE;
const CHAT = `${BASE}/chat/${process.env.LUMI_CHAT_ID}`;
const OUT = process.env.LUMI_OUT;
const withLive2D = process.argv.includes('--live2d');
const STREAM_CHAT = process.env.LUMI_STREAM_CHAT_ID ? `${BASE}/chat/${process.env.LUMI_STREAM_CHAT_ID}` : null;
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--enable-unsafe-swiftshader'] });
const problems = [];
const failures = [];

function check(ok, message) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${message}`);
  if (!ok) failures.push(message);
}

const close = (a, b, tolerance = 3) => Math.abs(a - b) <= tolerance;

async function newPage(options = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('console', (msg) => {
    if (msg.text().includes('[vn-mode]')) problems.push(`extension: ${msg.text()}`);
  });
  return page;
}

async function login(page) {
  // The form can re-render (and empty itself) while the app boots, and sign-in
  // is rate limited, so check that it worked and try again if not.
  for (let attempt = 1; ; attempt++) {
    await page.goto(BASE);
    await page.waitForTimeout(3000);
    await page.fill('input[type="text"]', process.env.LUMI_USER);
    await page.fill('input[type="password"]', process.env.LUMI_PASS);
    await page.click('button[type="submit"]');
    const signedIn = await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 8000 }).then(() => true, () => false);
    if (signedIn) break;
    if (attempt === 3) throw new Error('couldn’t sign in');
    await page.waitForTimeout(5000 * attempt);
  }
  await page.waitForTimeout(2000);
}

async function openChat(page) {
  await page.goto(CHAT);
  await page.waitForSelector('[data-component="MessageList"] [data-message-id]', { state: 'attached', timeout: 30000 }).catch(async (error) => {
    await shot(page, 'failed-to-open-chat');
    throw new Error(`the chat didn't open (${page.url()}): ${error.message.split('\n')[0]}`);
  });
  await page.waitForTimeout(2500);
}

const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

// ── Settings tab helpers ─────────────────────────────────────────────────────

async function openTab(page) {
  const onScreen = () => {
    const rect = document.querySelector('.vnm-root')?.getBoundingClientRect();
    return !!rect && rect.width > 0 && rect.left >= 0 && rect.right <= window.innerWidth + 1;
  };
  if (await page.evaluate(onScreen)) return;
  // The drawer tab can be scrolled out of the sidebar, so click it from the DOM.
  await page.evaluate(() => {
    const label = [...document.querySelectorAll('span,button,div')].find((node) => node.textContent === 'VN' && node.children.length === 0);
    (label?.closest('button') ?? label)?.click();
  });
  await page.waitForFunction(onScreen, null, { timeout: 15000 });
  await page.waitForTimeout(300);
}

async function closeDrawer(page) {
  await page.evaluate(() => {
    let node = document.querySelector('.vnm-root');
    while (node && !node.querySelector?.('button[aria-label="Close"]')) node = node.parentElement;
    node?.querySelector('button[aria-label="Close"]')?.click();
  });
  await page
    .waitForFunction(() => (document.querySelector('.vnm-root')?.getBoundingClientRect().left ?? window.innerWidth) >= window.innerWidth - 1, null, { timeout: 5000 })
    .catch(() => {});
  await page.waitForTimeout(400);
}

async function setSlider(page, label, value) {
  await openTab(page);
  const number = page.locator(`.vnm-root input[aria-label="${label} value"]`);
  await number.fill(String(value));
  await number.press('Enter');
  await number.blur();
  await page.waitForTimeout(500);
}

async function choose(page, group, option) {
  await openTab(page);
  await page.locator(`.vnm-root [role="radiogroup"][aria-label="${group}"] button:text-is("${option}")`).click();
  await page.waitForTimeout(500);
}

async function setCheckbox(page, text, checked) {
  await openTab(page);
  const box = page.locator('.vnm-check', { has: page.locator(`.vnm-check-text > span:first-child:text-is("${text}")`) }).locator('input');
  if ((await box.isChecked()) !== checked) await box.click();
  await page.waitForTimeout(400);
}

// ── Reading the page ─────────────────────────────────────────────────────────

/** Where the window is and what it shows. */
const windowState = (page) =>
  page.evaluate(() => {
    const panel = document.querySelector('.vnm-panel');
    const text = document.querySelector('.vnm-text');
    const input = document.querySelector('[data-component="ChatView"] [data-component="InputArea"]');
    const column = document.querySelector('[data-component="ChatView"] [data-lumiverse-surface="chat-column"]');
    const list = document.querySelector('[data-component="ChatView"] [data-component="MessageList"]');
    const win = document.querySelector('.vnm-window');
    const rect = (node) => {
      if (!node) return null;
      const r = node.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height, bottom: r.bottom, right: r.right };
    };
    const style = panel ? getComputedStyle(panel) : null;
    return {
      panel: panel && panel.offsetParent !== null ? rect(panel) : null,
      input: rect(input),
      column: rect(column),
      listVisible: list ? getComputedStyle(list).visibility !== 'hidden' : false,
      message: win?.dataset.vnmMessage ?? null,
      page: Number(win?.dataset.vnmPage ?? -1),
      counter: document.querySelector('.vnm-counter')?.textContent ?? '',
      name: document.querySelector('.vnm-nameplate')?.textContent ?? '',
      text: text?.innerText.trim() ?? '',
      rendered: !!text?.querySelector('[data-component="MessageContent"]'),
      scrolls: text ? text.scrollHeight > text.clientHeight + 2 : false,
      backdrop: style?.backdropFilter ?? '',
      background: style?.backgroundColor ?? '',
      backgroundImage: style?.backgroundImage ?? '',
      viewport: { width: innerWidth, height: innerHeight },
    };
  });

/** Message ids in chat order, with who wrote them. */
const chatMessages = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-component="MessageList"] [data-component][data-message-id]')].map((card) => ({
      id: card.dataset.messageId,
      user: card.dataset.part === 'user',
    })),
  );

const clickWindow = (page, label) => page.click(`.vnm-wbtn[aria-label="${label}"]`).then(() => page.waitForTimeout(500));

// ── Message cards ───────────────────────────────────────────────────────────

/** Lumiverse's message style ("minimal" or "bubble"), through its settings API; the page reloads to pick it up. */
async function displayMode(page, mode) {
  const url = `${BASE}/api/v1/settings/chatDisplayMode`;
  const before = await page.request.get(url).then((response) => (response.ok() ? response.json() : null)).catch(() => null);
  if (mode) {
    await page.request.put(url, { data: { value: mode }, headers: { Origin: BASE } });
    await page.reload();
    await page.waitForSelector('[data-component="MessageList"] [data-message-id]', { state: 'attached', timeout: 30000 });
    await page.waitForTimeout(2000);
  }
  return before?.value ?? 'minimal';
}

/** On the cards in view: the message actions over the name, date pill or avatar, a cut-off name, a date pill on two lines. */
const headerCrowding = (page) =>
  page.evaluate(() => {
    const problems = [];
    let cards = 0;
    const hit = (a, b) => a && b && a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    for (const card of document.querySelectorAll('[data-component="MessageList"] :is([data-component="MinimalMessage"], [data-component="BubbleMessage"])')) {
      const r = card.getBoundingClientRect();
      if (r.top < 0 || r.bottom > innerHeight) continue;
      cards++;
      const rect = (selector) => card.querySelector(selector)?.getBoundingClientRect();
      const actions = rect('[class*="_actionsWrap_"], [class*="_actionsPill_"]');
      const name = card.querySelector('[class*="_name"]');
      for (const [label, part] of [['name', name?.getBoundingClientRect()], ['date', rect('[class*="_metaPill_"]')], ['avatar', rect('[class*="_avatar_"]')]]) {
        if (hit(actions, part)) problems.push(`actions over the ${label} (${card.dataset.part})`);
      }
      if (name && name.scrollWidth > name.clientWidth + 1) problems.push(`name cut off (${card.dataset.part})`);
      const segments = [...card.querySelectorAll('[class*="_metaPill_"] > [class*="_metaSegment_"]')].map((segment) => Math.round(segment.getBoundingClientRect().top));
      if (new Set(segments).size > 1) problems.push(`date pill on two lines (${card.dataset.part})`);
    }
    return { cards, problems };
  });

/** Choices in the settings tab whose label doesn't fit. */
const clippedChoices = (page) =>
  page.evaluate(() => [...document.querySelectorAll('.vnm-root .vnm-segment')].filter((button) => button.scrollWidth > button.clientWidth + 1).map((button) => button.textContent));

// ── Live2D ───────────────────────────────────────────────────────────────────

async function setLive2DBackground(page, on) {
  await page.evaluate(() => {
    const node = [...document.querySelectorAll('span,button,div')].find((candidate) => candidate.textContent === 'Live2D' && candidate.children.length === 0);
    (node?.closest('button') ?? node)?.click();
  });
  await page.waitForFunction(() => document.querySelector('.l2d-root')?.getBoundingClientRect().width > 0, null, { timeout: 15000 });
  const box = page.locator('label:has-text("Show model as chat background") input');
  if ((await box.isChecked()) !== on) await box.click();
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    let node = document.querySelector('.l2d-root');
    while (node && !node.querySelector?.('button[aria-label="Close"]')) node = node.parentElement;
    node?.querySelector('button[aria-label="Close"]')?.click();
  });
  await page.waitForTimeout(800);
}

/** What's on top at the model's middle (the center of its canvas's drawn area). */
const modelMiddle = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector('.live2d-avatars-canvas');
    if (!canvas) return null;
    const r = canvas.getBoundingClientRect();
    const x = r.x + r.width / 2;
    const y = r.y + r.height * 0.45;
    const top = document.elementFromPoint(x, y);
    return { x, y, coveredByWindow: !!top?.closest('.vnm-window'), coveredByMessage: !!top?.closest('[data-component][data-message-id]') };
  });

// ── Run ──────────────────────────────────────────────────────────────────────

try {
  const page = await newPage();
  await login(page);
  await openChat(page);

  // A front-mode model takes clicks over itself, so test with it as the chat background.
  if (withLive2D) {
    await page.waitForSelector('.live2d-avatars-canvas', { timeout: 60000 });
    await setLive2DBackground(page, true);
  }

  // Start from the defaults: visual novel, frosted.
  await openTab(page);
  await choose(page, 'Layout on landscape screens', 'Visual novel');
  await choose(page, 'Layout on portrait screens', 'Visual novel');
  await setSlider(page, 'Width', 64);
  await setSlider(page, 'Height', 22);
  await setSlider(page, 'Paragraphs per page', 2);
  await choose(page, 'Split pages at', 'Paragraphs');
  await choose(page, 'Glass style', 'Frosted');
  await setSlider(page, 'Opacity', 55);
  await setCheckbox(page, 'Show your messages', true);
  const clippedHere = await clippedChoices(page);
  check(clippedHere.length === 0, `every choice in the settings tab fits its button (${clippedHere.join(', ') || 'all fit'})`);
  await closeDrawer(page);

  // ── Visual novel window ──
  let state = await windowState(page);
  const messages = await chatMessages(page);
  const last = messages.at(-1);
  check(!!state.panel, 'the visual novel window is on screen');
  check(!state.listVisible, 'the chat’s own message list is hidden');
  check(state.panel && state.input && state.panel.bottom <= state.input.y + 1, 'the window sits above the message input');
  check(state.panel && close(state.panel.width, Math.min(state.column.width * 0.64, state.column.width - 24), 4), `the window is 64% of the chat area wide (${Math.round(state.panel?.width)} of ${Math.round(state.column.width)})`);
  check(state.panel && close(state.input.width, state.panel.width, 4), 'the input has the window’s width');
  check(state.panel && close(state.panel.height, Math.max(900 * 0.22, 8.5 * 16), 6), `the window is 22% of the screen high (${Math.round(state.panel?.height)}px)`);
  check(state.message === last.id && state.page === 0, 'it opens on the first page of the latest message');
  check(state.rendered, 'the page is drawn by Lumiverse’s message renderer');
  check(state.name === 'VN Test', `the name plate shows the speaker (${state.name})`);
  check(state.counter === '1 / 3', `the latest reply has 3 pages of 2 paragraphs (${state.counter})`);
  check(state.text.startsWith('She is already walking') && state.text.includes('better hurry!') && !state.text.includes('The machine whirs'), 'the first page shows the first two paragraphs');
  await shot(page, '1-vn-window');

  await clickWindow(page, 'Next page');
  state = await windowState(page);
  check(state.page === 1 && state.text.startsWith('The machine whirs'), '› goes to the next page');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(500);
  state = await windowState(page);
  check(state.page === 2 && state.text.includes('Wake me up when we see the sea'), '→ goes to the next page');
  check(await page.isDisabled('.vnm-wbtn[aria-label="Next page"]'), '› stops at the end of the latest message');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(500);
  await clickWindow(page, 'Previous page');
  state = await windowState(page);
  check(state.message === messages.at(-2).id && state.name === 'User', '‹ on the first page goes back to the message before (yours)');
  check(!(await page.isHidden('.vnm-wbtn[aria-label="Go to the latest message"]')), 'a Latest button shows while reading back');
  await shot(page, '2-vn-previous-message');
  await page.click('.vnm-text');
  await page.waitForTimeout(500);
  state = await windowState(page);
  check(state.message === last.id && state.page === 0, 'a tap on the text turns to the next page (the next message)');

  // Paragraphs per page and Split at.
  await setSlider(page, 'Paragraphs per page', 1);
  await closeDrawer(page);
  state = await windowState(page);
  check(state.counter === '1 / 6', `1 paragraph per page: 6 pages (${state.counter})`);
  for (let step = 0; step < 6 && (await windowState(page)).message !== messages.at(-3).id; step++) {
    await clickWindow(page, 'Previous page');
  }
  state = await windowState(page);
  check(state.message === messages.at(-3).id && state.page === 5, `back through your message to the end of the reply before (page ${state.counter})`);
  await choose(page, 'Split pages at', 'Every line');
  await closeDrawer(page);
  state = await windowState(page);
  const [, linePages] = state.counter.split(' / ').map(Number);
  check(linePages === 8, `Every line splits “She looks up at you. / Then back… / Then up again.” too: 8 pages (${state.counter})`);
  await choose(page, 'Split pages at', 'Paragraphs');
  await setSlider(page, 'Paragraphs per page', 2);

  // A page too long for the window scrolls.
  await setSlider(page, 'Height', 10);
  await setSlider(page, 'Paragraphs per page', 6);
  await closeDrawer(page);
  await clickWindow(page, 'Go to the latest message');
  state = await windowState(page);
  check(state.message === last.id, 'the Latest button goes to the latest message');
  check(state.scrolls, 'a page longer than the window gets a scrollbar');
  await shot(page, '3-vn-scrolling-page');
  await setSlider(page, 'Height', 34);
  await setSlider(page, 'Width', 80);
  await setSlider(page, 'Paragraphs per page', 2);
  await closeDrawer(page);
  state = await windowState(page);
  check(close(state.panel.height, 900 * 0.34, 6) && close(state.panel.width, state.column.width * 0.8, 4), 'Width and Height resize the window');
  await shot(page, '4-vn-bigger-window');
  await setSlider(page, 'Height', 22);
  await setSlider(page, 'Width', 64);
  await closeDrawer(page);

  // The log.
  await page.click('.vnm-log-btn');
  await page.waitForTimeout(800);
  state = await windowState(page);
  check(state.listVisible && !state.panel, 'the list button shows the chat’s own messages');
  const logEnd = await page.evaluate(() => ({
    last: [...document.querySelectorAll('[data-component="MessageList"] [data-component][data-message-id]')].at(-1)?.getBoundingClientRect().bottom ?? 0,
    button: document.querySelector('.vnm-logbar-btn')?.getBoundingClientRect().top ?? 0,
  }));
  check(logEnd.last <= logEnd.button + 1, `the last message ends above “Back to the story” (${Math.round(logEnd.last)} ≤ ${Math.round(logEnd.button)})`);
  await shot(page, '5-vn-log');
  await page.click('.vnm-logbar-btn');
  await page.waitForTimeout(600);
  state = await windowState(page);
  check(!state.listVisible && !!state.panel, 'Back to the story returns to the window');

  // ── Glass ──
  await choose(page, 'Glass style', 'Clear');
  await page.waitForTimeout(400);
  state = await windowState(page);
  check(state.backdrop === 'none', 'Clear: no blur');
  await choose(page, 'Glass style', 'Blur');
  state = await windowState(page);
  check(state.backdrop.includes('blur(16px)'), `Blur: the window blurs what's behind it (${state.backdrop})`);
  await setSlider(page, 'Opacity', 90);
  const opaque = (await windowState(page)).background;
  await setSlider(page, 'Opacity', 20);
  const clear = (await windowState(page)).background;
  check(opaque !== clear, `Opacity changes the tint (${opaque} → ${clear})`);
  await choose(page, 'Glass style', 'Frosted');
  await setSlider(page, 'Opacity', 55);
  state = await windowState(page);
  check(state.backdrop.includes('blur') && state.backgroundImage.includes('svg'), 'Frosted: blur and grain');
  await closeDrawer(page);

  // ── Bubbles ──
  await page.click('.vnm-bar-button');
  await page.waitForTimeout(1000);
  const bubbles = () =>
    page.evaluate(() => {
      const column = document.querySelector('[data-component="ChatView"] [data-lumiverse-surface="chat-column"]').getBoundingClientRect();
      const cards = [...document.querySelectorAll('[data-component="MessageList"] [data-component][data-message-id]')].map((card) => {
        const r = card.getBoundingClientRect();
        return { user: card.dataset.part === 'user', left: r.left - column.left, right: column.right - r.right, width: r.width, top: r.top, bottom: r.bottom };
      });
      return { column: column.width, cards: cards.filter((card) => card.bottom > 0 && card.top < innerHeight) };
    });
  let layout = await bubbles();
  check(layout.cards.length >= 2, `bubbles: messages are showing (${layout.cards.length})`);
  check(layout.cards.every((card) => close(card.width, layout.column * 0.3, 4)), 'bubbles are 30% of the chat area wide');
  check(layout.cards.filter((card) => !card.user).every((card) => card.left < 40), 'the characters’ messages are on the left');
  check(layout.cards.filter((card) => card.user).every((card) => card.right < 40), 'your messages are on the right');
  await page.evaluate(() => document.querySelector('[data-component="MessageList"]').scrollBy(0, -260));
  await page.waitForTimeout(600);
  await shot(page, '6-bubbles');
  await choose(page, 'Side for the characters’ messages', 'Right');
  await setSlider(page, 'Bubble width', 26);
  await closeDrawer(page);
  layout = await bubbles();
  check(layout.cards.filter((card) => !card.user).every((card) => card.right < 40) && layout.cards.filter((card) => card.user).every((card) => card.left < 40), 'Characters: Right swaps the sides');
  check(layout.cards.every((card) => close(card.width, layout.column * 0.26, 4)), 'Bubble width resizes them');
  await shot(page, '7-bubbles-swapped');
  await choose(page, 'Side for the characters’ messages', 'Left');
  await setSlider(page, 'Bubble width', 30);
  await closeDrawer(page);
  await page.waitForTimeout(800); // the settings save is debounced

  // Both of Lumiverse's message styles: a narrow bubble gets the small-screen card layout.
  const startingMode = await displayMode(page);
  for (const mode of ['minimal', 'bubble']) {
    await displayMode(page, mode);
    const crowding = await headerCrowding(page);
    check(crowding.cards > 0 && crowding.problems.length === 0, `${mode} style: nothing in a bubble’s header is squeezed (${crowding.problems.join('; ') || `${crowding.cards} cards`})`);
    if (mode === 'bubble') await shot(page, '6b-bubbles-bubble-style');
  }
  await displayMode(page, startingMode);

  // ── Reload ──
  await page.reload();
  await page.waitForSelector('[data-component="MessageList"] [data-message-id]', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(2500);
  check(await page.evaluate(() => document.documentElement.classList.contains('vnm-bubbles')), 'the layout survives a reload');
  await page.click('.vnm-bar-button'); // → normal
  await page.waitForTimeout(600);
  check(await page.evaluate(() => !document.documentElement.className.includes('vnm-vn') && !document.documentElement.className.includes('vnm-bubbles')), 'the layout button goes on to the normal chat');
  await page.click('.vnm-bar-button'); // → visual novel
  await page.waitForTimeout(800);
  check(!!(await windowState(page)).panel, 'and back to the visual novel window');

  // ── Live2D ──
  if (withLive2D) {
    const middle = await modelMiddle(page);
    check(middle && !middle.coveredByWindow && !middle.coveredByMessage, 'visual novel: nothing covers the middle of the background-mode model');
    await shot(page, '8-live2d-background-vn');
    await page.click('.vnm-bar-button'); // → bubbles
    await page.waitForTimeout(1200);
    const middle2 = await modelMiddle(page);
    check(middle2 && !middle2.coveredByMessage, 'bubbles: no message covers the middle of the model');
    await shot(page, '9-live2d-background-bubbles');
    await page.click('.vnm-bar-button'); // → normal
    await page.click('.vnm-bar-button'); // → visual novel
    await page.waitForTimeout(800);
    // In front of the app, the model is drawn over the window too (the Live2D extension's choice).
    await setLive2DBackground(page, false);
    await page.waitForTimeout(1200);
    await shot(page, '10-live2d-front-vn');
    await setLive2DBackground(page, true);
  }
  await page.context().close();

  // ── A reply being written ──
  if (STREAM_CHAT) {
    const writer = await newPage();
    await login(writer);
    await writer.goto(STREAM_CHAT);
    await writer.waitForSelector('[data-component="MessageList"] [data-message-id]', { state: 'attached', timeout: 30000 });
    await writer.waitForTimeout(2000);
    const input = writer.locator('[data-component="InputArea"] textarea');
    await input.fill('"Do you think the house is still standing?"');
    await input.press('Enter');
    await writer.waitForSelector('.vnm-window-streaming', { timeout: 20000 });
    // The fake model writes its five paragraphs over about ten seconds.
    await writer.waitForFunction(() => (document.querySelector('.vnm-stream')?.innerText ?? '').includes('heavier than it looks'), null, { timeout: 20000 });
    const during = await writer.evaluate(() => ({
      text: document.querySelector('.vnm-stream')?.innerText ?? '',
      counter: document.querySelector('.vnm-counter')?.textContent ?? '',
      name: document.querySelector('.vnm-nameplate')?.textContent ?? '',
      nextDisabled: document.querySelector('.vnm-wbtn[aria-label="Next page"]')?.disabled ?? false,
    }));
    await shot(writer, '14-vn-streaming');
    check(during.name === 'VN Test', `while a reply is written, the name plate shows who is writing (${during.name})`);
    check(!during.text.includes('The train rocks gently'), 'while a reply is written, the window shows its newest paragraphs');
    check(during.counter === '' && during.nextDisabled, `while a reply is written, there are no pages to turn (counter “${during.counter}”, next ${during.nextDisabled ? 'disabled' : 'enabled'})`);
    await writer.waitForFunction(() => !document.querySelector('.vnm-window-streaming'), null, { timeout: 30000 });
    await writer.waitForTimeout(1200);
    const after = await windowState(writer);
    const lastId = (await chatMessages(writer)).at(-1)?.id;
    check(after.message === lastId && after.page === 0, 'when the reply is done, the window opens it on its first page');
    check(after.text.startsWith('The train rocks gently') && after.counter === '1 / 3', `the finished reply pages like any other (${after.counter})`);
    await shot(writer, '15-vn-reply-written');
    await writer.context().close();
  }

  // ── Portrait and phones ──
  const screens = [
    { name: '11-tablet-portrait', options: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
    { name: '12-phone-portrait', options: { ...devices['iPhone 13'] } },
    { name: '13-phone-landscape', options: { ...devices['iPhone 13 landscape'] } },
  ];
  for (const screen of screens) {
    const phone = await newPage(screen.options);
    await login(phone);
    await openChat(phone);
    if (withLive2D) await phone.waitForSelector('.live2d-avatars-canvas', { timeout: 60000 }).catch(() => {});
    await phone.waitForTimeout(1500);
    state = await windowState(phone);
    const portrait = state.viewport.height > state.viewport.width;
    check(!!state.panel, `${screen.name}: the window is on screen`);
    if (state.panel) {
      check(state.panel.x >= 0 && state.panel.right <= state.viewport.width + 1, `${screen.name}: the window fits the screen width`);
      check(state.panel.bottom <= state.input.y + 1, `${screen.name}: the window sits above the input`);
      if (portrait) check(close(state.panel.width, state.column.width - 24, 4), `${screen.name}: portrait width (100%) is used`);
    }
    // A swipe on the window turns the page.
    if (state.panel) {
      const before = state.page;
      const y = state.panel.y + state.panel.height / 2;
      const x = state.panel.x + state.panel.width / 2;
      await phone.evaluate(({ x, y }) => {
        const target = document.elementFromPoint(x, y);
        const fire = (type, clientX) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType: 'touch', clientX, clientY: y }));
        fire('pointerdown', x + 80);
        fire('pointerup', x - 80);
      }, { x, y });
      await phone.waitForTimeout(500);
      const after = await windowState(phone);
      check(after.page === before + 1 || after.message !== state.message, `${screen.name}: a swipe to the left turns the page`);
      await phone.evaluate(() => document.querySelector('.vnm-wbtn[aria-label="Previous page"]')?.click());
      await phone.waitForTimeout(500);
    }
    await shot(phone, screen.name);
    if (screen.name === '12-phone-portrait') {
      await openTab(phone);
      await phone.evaluate(() => document.querySelectorAll('.vnm-root details.vnm-section').forEach((section) => { section.open = true; }));
      const clipped = await clippedChoices(phone);
      check(clipped.length === 0, `${screen.name}: every choice in the settings tab fits its button (${clipped.join(', ') || 'all fit'})`);
      await shot(phone, '12b-phone-settings');
    }
    await phone.context().close();
  }
} catch (error) {
  failures.push(String(error?.stack ?? error));
  console.log(String(error?.stack ?? error));
} finally {
  await browser.close();
}

for (const problem of problems) console.log(problem);
console.log(`Screenshots: ${OUT}`);
if (failures.length || problems.some((line) => line.startsWith('page error'))) {
  console.log(`FAILED: ${failures.length} check(s)`);
  process.exit(1);
}
console.log('OK: both layouts work');
