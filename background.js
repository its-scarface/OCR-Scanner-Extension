importScripts("config.js", "models.js", "history.js");

const { VIEWER_STORAGE_KEY } = OCR_CONFIG;
const OFFSCREEN_URL = "offscreen.html";

const PROGRESS_STEP = 5;
const pending = new Map();
const capturing = new Set();
const progress = {};
const ready = chrome.storage.local.remove("downloads");

const publishProgress = () => chrome.storage.local.set({ downloads: progress });

async function syncModels() {
  const models = await OCR_MODELS.list();
  await chrome.storage.local.set({ models });
  return models;
}

async function setEnabled(code) {
  const { disabled = [] } = await chrome.storage.local.get("disabled");
  await chrome.storage.local.set({ disabled: disabled.filter((item) => item !== code) });
}

function downloadModel(code) {
  if (!OCR_CONFIG.CATALOG[code]) return Promise.reject(new Error("Unknown language"));
  if (pending.has(code)) return pending.get(code);
  const task = (async () => {
    await ready;
    progress[code] = { percent: 0 };
    await publishProgress();
    try {
      await setEnabled(code);
      await OCR_MODELS.download(code, (percent) => {
        if (percent < progress[code].percent + PROGRESS_STEP) return;
        progress[code] = { percent };
        publishProgress();
      });
      delete progress[code];
      await syncModels();
    } catch (error) {
      progress[code] = { error: true };
      throw error;
    } finally {
      await publishProgress();
      pending.delete(code);
    }
  })();
  pending.set(code, task);
  return task;
}

async function runOcr(image) {
  let installed = await OCR_MODELS.list();
  const { disabled = [] } = await chrome.storage.local.get("disabled");
  const needed = OCR_CONFIG.enabledLanguages(installed, disabled);
  for (const code of needed.filter((item) => !installed.includes(item))) {
    try {
      await downloadModel(code);
    } catch (error) {
      const name = OCR_CONFIG.CATALOG[code] || code;
      throw new Error(`${name} is not downloaded. Connect to the internet and download it from the extension settings page.`);
    }
  }
  installed = OCR_CONFIG.enabledLanguages(await OCR_MODELS.list(), disabled);
  await ensureOffscreen();
  return chrome.runtime.sendMessage({ target: "offscreen", type: "ocr", image, installed });
}

async function ensureOffscreen() {
  const contexts = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  if (contexts.length) return;
  await chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ["WORKERS"],
    justification: "Run OCR engine in a web worker"
  });
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab;
}

async function openViewerFallback(tab, image) {
  await chrome.storage.session.set({ [VIEWER_STORAGE_KEY]: image });
  await chrome.tabs.create({ url: chrome.runtime.getURL("viewer.html"), index: tab.index + 1 });
}

async function flagError() {
  await chrome.action.setBadgeText({ text: "!" });
  await chrome.action.setBadgeBackgroundColor({ color: "#b3261e" });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 3000);
}

async function startCapture(knownTab) {
  const tab = knownTab || (await getActiveTab());
  if (!tab || tab.id === undefined) return;
  if (capturing.has(tab.id)) return;
  capturing.add(tab.id);
  try {
    const target = { tabId: tab.id };
    const [prepared] = await chrome.scripting
      .executeScript({ target, func: () => window.__ocrPrepare?.() })
      .catch(() => []);
    if (prepared?.result === false) return;
    const image = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
    try {
      await chrome.scripting.executeScript({ target, files: ["config.js", "content.js"] });
      await chrome.scripting.executeScript({ target, func: (shot) => { window.__ocrStart(shot); }, args: [image] });
    } catch (error) {
      await openViewerFallback(tab, image);
    }
  } catch (error) {
    await flagError();
  } finally {
    capturing.delete(tab.id);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  syncModels()
    .then((models) => models.includes("eng") || downloadModel("eng"))
    .catch(() => {});

  const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*", "file:///*"] });
  await Promise.all(
    tabs.map((tab) =>
      chrome.scripting
        .executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["config.js", "hotkey.js"] })
        .catch(() => {})
    )
  );
});

chrome.commands.onCommand.addListener((command) => {
  if (command === "capture") startCapture();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target === "offscreen") return false;

  if (message.type === "start") {
    startCapture(sender.tab).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (message.type === "zoom") {
    chrome.tabs
      .getZoom(sender.tab.id)
      .then((zoom) => sendResponse({ zoom }))
      .catch(() => sendResponse({ zoom: 1 }));
    return true;
  }

  if (message.type === "ocr") {
    runOcr(message.image)
      .then((response) => {
        sendResponse(response);
        if (response && response.text) OCR_HISTORY.add(response.text).catch(() => {});
      })
      .catch((error) => sendResponse({ error: error.message || String(error) }));
    return true;
  }

  if (message.type === "history:delete" || message.type === "history:limit" || message.type === "history:clear") {
    const task = message.type === "history:delete" ? OCR_HISTORY.remove(message.id)
      : message.type === "history:clear" ? OCR_HISTORY.clear()
      : OCR_HISTORY.setLimit(message.limit);
    task
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ error: error.message || String(error) }));
    return true;
  }

  if (message.type === "models:sync" || message.type === "models:download" || message.type === "models:delete") {
    let action = Promise.resolve();
    if (message.type === "models:download") action = downloadModel(message.code);
    if (message.type === "models:delete" && message.code !== "eng") action = OCR_MODELS.remove(message.code).then(() => setEnabled(message.code));
    action
      .then(syncModels)
      .then((models) => sendResponse({ models }))
      .catch((error) => sendResponse({ error: error.message || String(error) }));
    return true;
  }

  return false;
});
