const {
  PAGE_SEGMENTATION_MODE,
  AUTO_NOISE_MIN_CHARS,
  AUTO_NOISE_LATIN_RATIO,
  AUTO_DOMINANT_RATIO
} = OCR_CONFIG;

const OCR_ENGINE_MODE = 1;
const GUJARATI_PATTERN = /[\u0A80-\u0AFF]/g;
const DEVANAGARI_PATTERN = /[\u0900-\u097F]/g;
const LATIN_PATTERN = /[A-Za-z]/g;
const OPTION_LABEL_PATTERN = /(^|\s)\(([^()\s]{1,2})\)(?=\s*\S)/gm;
const LABEL_WINDOW_MIN = 3;
const LABEL_WINDOW_MAX = 6;
const LETTER_SUSPECT = /^(?:[^A-Za-z]{1,2}|[OoQGSIl|])$/;
const DIGIT_SUSPECT = /^[^0-9]{1,2}$/;
const LABEL_MODES = [
  { expected: "ABCDEF", suspect: LETTER_SUSPECT },
  { expected: "abcdef", suspect: LETTER_SUSPECT },
  { expected: "123456", suspect: DIGIT_SUSPECT }
];

let worker = null;
let workerLang = null;
let queue = Promise.resolve();

async function applyParameters(activeWorker) {
  await activeWorker.setParameters({
    tessedit_pageseg_mode: PAGE_SEGMENTATION_MODE,
    preserve_interword_spaces: "1",
    user_defined_dpi: "300"
  });
}

async function getWorker(lang) {
  const languages = lang.split("+");
  if (worker && workerLang === lang) return worker;
  if (worker) {
    await worker.reinitialize(languages, OCR_ENGINE_MODE);
    await applyParameters(worker);
    workerLang = lang;
    return worker;
  }
  const created = await Tesseract.createWorker(languages, OCR_ENGINE_MODE, {
    workerPath: chrome.runtime.getURL("lib/ocr-worker.js"),
    corePath: chrome.runtime.getURL("lib/core"),
    langPath: chrome.runtime.getURL("lang"),
    workerBlobURL: false,
    cacheMethod: "readOnly",
    gzip: true
  });
  await applyParameters(created);
  worker = created;
  workerLang = lang;
  return created;
}

function countMatches(text, pattern) {
  const matches = text.match(pattern);
  return matches ? matches.length : 0;
}

function chooseLanguage(text, probeLang) {
  if (probeLang.split("+").some((code) => !["guj", "hin", "eng"].includes(code))) return probeLang;
  const gujarati = countMatches(text, GUJARATI_PATTERN);
  const devanagari = countMatches(text, DEVANAGARI_PATTERN);
  const latin = countMatches(text, LATIN_PATTERN);
  const nonLatin = gujarati + devanagari;
  if (nonLatin < AUTO_NOISE_MIN_CHARS || nonLatin < latin * AUTO_NOISE_LATIN_RATIO) return "eng";
  if (gujarati / nonLatin >= AUTO_DOMINANT_RATIO) return "guj+eng";
  if (devanagari / nonLatin >= AUTO_DOMINANT_RATIO) return "hin+eng";
  return probeLang;
}

function findLabelWindow(tokens) {
  let best = null;
  for (let start = 0; start <= tokens.length - LABEL_WINDOW_MIN; start++) {
    const maxLength = Math.min(LABEL_WINDOW_MAX, tokens.length - start);
    for (let length = maxLength; length >= LABEL_WINDOW_MIN; length--) {
      for (const mode of LABEL_MODES) {
        let hits = 0;
        let valid = true;
        for (let k = 0; k < length; k++) {
          const label = tokens[start + k].label;
          if (label === mode.expected[k]) hits++;
          else if (!mode.suspect.test(label)) {
            valid = false;
            break;
          }
        }
        if (!valid || hits < 1) continue;
        const score = hits * 10 + length;
        if (!best || score > best.score) best = { score, start, length, mode };
      }
    }
  }
  return best;
}

function fixOptionLabels(text) {
  const tokens = [];
  text.replace(OPTION_LABEL_PATTERN, (match, lead, label, offset) => {
    tokens.push({ label, position: offset + lead.length, size: label.length + 2 });
    return match;
  });
  const found = findLabelWindow(tokens);
  if (!found) return text;

  let output = text;
  for (let k = found.length - 1; k >= 0; k--) {
    const token = tokens[found.start + k];
    const expected = found.mode.expected[k];
    if (token.label === expected) continue;
    output = output.slice(0, token.position) + "(" + expected + ")" + output.slice(token.position + token.size);
  }
  return output;
}

function cleanText(text) {
  const cleaned = text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, "").replace(/^[ \t]+/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return fixOptionLabels(cleaned);
}

async function read(image, lang) {
  const activeWorker = await getWorker(lang);
  const result = await activeWorker.recognize(image);
  return result.data.text;
}

async function recognize(image, installed) {
  const probeLang = [...installed].sort((a, b) => (a === "eng") - (b === "eng")).join("+");
  const probe = await read(image, probeLang);
  const chosen = chooseLanguage(probe, probeLang);
  const available = chosen.split("+").every((code) => installed.includes(code));
  if (chosen === probeLang || !available) return cleanText(probe);
  return cleanText(await read(image, chosen));
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.target !== "offscreen" || message.type !== "ocr") return false;
  queue = queue
    .then(() => recognize(message.image, message.installed))
    .then((text) => sendResponse({ text }))
    .catch((error) => {
      worker = null;
      workerLang = null;
      sendResponse({ error: String((error && error.message) || error) });
    });
  return true;
});
