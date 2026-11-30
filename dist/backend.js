// @bun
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

// src/backend.ts
var SETTINGS_FILE = "settings.json";
async function loadSettings(userId) {
  const raw = await spindle.userStorage.getJson(SETTINGS_FILE, {
    fallback: null,
    ...userId ? { userId } : {}
  });
  return normalizeSettings(raw);
}
async function saveSettings(settings, userId) {
  await spindle.userStorage.setJson(SETTINGS_FILE, settings, {
    indent: 2,
    ...userId ? { userId } : {}
  });
}
function send(payload, userId) {
  spindle.sendToFrontend(payload, userId);
}
spindle.onFrontendMessage(async (payload, userId) => {
  const msg = payload;
  try {
    switch (msg.type) {
      case "get_state":
        send({ type: "state", settings: await loadSettings(userId) }, userId);
        break;
      case "save_settings":
        await saveSettings(normalizeSettings(msg.settings), userId);
        break;
    }
  } catch (error) {
    spindle.log.error(`vn-mode: error handling ${msg?.type ?? "message"}: ${String(error)}`);
  }
});
spindle.commands.register([
  {
    id: "vn-mode-open-settings",
    label: "VN Mode: Open Settings",
    description: "Open the VN Mode settings tab",
    keywords: ["vn", "visual novel", "layout", "chat", "bubbles", "settings"]
  },
  {
    id: "vn-mode-next-layout",
    label: "VN Mode: Switch Layout",
    description: "Switch between the visual novel window, left and right bubbles, and the normal chat",
    keywords: ["vn", "visual novel", "layout", "bubbles", "toggle"]
  },
  {
    id: "vn-mode-visual-novel",
    label: "VN Mode: Visual Novel Window",
    description: "Show the chat in a visual novel text window",
    keywords: ["vn", "visual novel", "layout"]
  },
  {
    id: "vn-mode-bubbles",
    label: "VN Mode: Left and Right Bubbles",
    description: "Show character messages on one side and yours on the other",
    keywords: ["vn", "bubbles", "layout", "left", "right"]
  },
  {
    id: "vn-mode-off",
    label: "VN Mode: Normal Chat",
    description: "Go back to Lumiverse\u2019s own chat layout",
    keywords: ["vn", "layout", "normal", "off", "disable"]
  }
]);
spindle.commands.onInvoked((commandId, _context, origin) => {
  const userId = origin?.userId;
  switch (commandId) {
    case "vn-mode-open-settings":
      send({ type: "focus_tab" }, userId);
      break;
    case "vn-mode-next-layout":
      send({ type: "set_layout" }, userId);
      break;
    case "vn-mode-visual-novel":
      send({ type: "set_layout", layout: "vn" }, userId);
      break;
    case "vn-mode-bubbles":
      send({ type: "set_layout", layout: "bubbles" }, userId);
      break;
    case "vn-mode-off":
      send({ type: "set_layout", layout: "off" }, userId);
      break;
  }
});
spindle.log.info("vn-mode: backend ready");
