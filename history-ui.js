(() => {
  const PAGE_SIZE = 50;
  const TYPICAL_ENTRY_BYTES = 500;
  const LIMITS = [100, 500, 1000, 0];

  const limits = document.getElementById("history-limits");
  const size = document.getElementById("history-size");
  const list = document.getElementById("history");
  const total = document.getElementById("history-count");
  const clearAll = document.getElementById("history-clear");

  let history = [];
  let limit = OCR_HISTORY.DEFAULT_LIMIT;
  let shown = PAGE_SIZE;
  let confirmLimit = null;
  let confirmDelete = null;
  let confirmClear = false;
  let copied = null;
  let timer = null;

  function formatSize(bytes) {
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  function button(className, text, key, value) {
    const node = element("button", className, text);
    node.type = "button";
    node.dataset[key] = value;
    return node;
  }

  function historyRow(entry) {
    const item = element("li", "row");
    const copy = button("entry", "", "copy", entry.id);
    copy.title = "Click to copy";
    const when = new Date(entry.time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    copy.append(element("span", "entry-text", entry.text), element("small", "status", copied === entry.id ? "Copied" : when));
    const remove = button(confirmDelete === entry.id ? "chip error" : "icon", "", "remove", entry.id);
    remove.title = "Delete";
    remove.setAttribute("aria-label", "Delete entry");
    if (confirmDelete === entry.id) remove.textContent = "Delete?";
    else remove.innerHTML = TRASH;
    item.append(copy, remove);
    return item;
  }

  function render() {
    const focused = { ...document.activeElement?.dataset };
    limits.replaceChildren(...LIMITS.map((value) => {
      const extra = history.length - value;
      const asking = confirmLimit === value;
      const label = asking ? `Delete ${extra} oldest?` : value ? String(value) : "Unlimited";
      const node = button(asking ? "chip error" : "chip", label, "limit", value);
      node.setAttribute("aria-pressed", String(value === limit));
      return node;
    }));

    const used = history.length ? new TextEncoder().encode(JSON.stringify(history)).length : 0;
    const average = history.length ? used / history.length : TYPICAL_ENTRY_BYTES;
    const estimate = limit
      ? `Estimated size when full (${limit} entries): ${formatSize(average * limit)}.`
      : `No limit. Estimated size per 1,000 entries: ${formatSize(average * 1000)}.`;
    size.textContent = `Used now: ${formatSize(used)}. ${estimate}`;
    total.textContent = history.length || "";

    clearAll.hidden = !history.length;
    clearAll.textContent = confirmClear ? `Delete all ${history.length}?` : "Clear all";
    clearAll.classList.toggle("error", confirmClear);

    const scroll = list.scrollTop;
    list.replaceChildren(...history.slice(0, shown).map(historyRow));
    if (!history.length) list.append(element("li", "empty", "No scans yet. Your scanned text will appear here."));
    if (history.length > shown) {
      const more = element("li", "row");
      more.append(button("chip", "Show more", "more", "1"));
      list.append(more);
    }
    list.scrollTop = scroll;

    const [key, value] = Object.entries(focused).find(([name]) => ["copy", "remove", "limit"].includes(name)) || [];
    if (key) document.querySelector(`[data-${key}="${value}"]`)?.focus({ preventScroll: true });
  }

  function resetLater() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      confirmLimit = confirmDelete = copied = null;
      confirmClear = false;
      render();
    }, 4000);
  }

  const send = (message) => chrome.runtime.sendMessage(message);

  document.getElementById("history-section").addEventListener("click", async (event) => {
    const target = event.target.closest("button");
    if (!target) return;
    const { copy, remove, more } = target.dataset;

    const wasConfirmingClear = confirmClear;
    confirmClear = false;

    if (target === clearAll) {
      confirmLimit = confirmDelete = null;
      if (wasConfirmingClear) send({ type: "history:clear" });
      else {
        confirmClear = true;
        resetLater();
      }
    } else if (target.dataset.limit !== undefined) {
      const value = Number(target.dataset.limit);
      const deletes = value && history.length > value;
      confirmDelete = null;
      if (deletes && confirmLimit !== value) {
        confirmLimit = value;
        resetLater();
      } else {
        confirmLimit = null;
        send({ type: "history:limit", limit: value });
      }
    } else if (remove) {
      confirmLimit = null;
      if (confirmDelete !== remove) {
        confirmDelete = remove;
        resetLater();
      } else {
        confirmDelete = null;
        send({ type: "history:delete", id: remove });
      }
    } else if (copy) {
      const entry = history.find((item) => item.id === copy);
      if (!entry) return;
      await navigator.clipboard.writeText(entry.text);
      copied = copy;
      resetLater();
    } else if (more) {
      shown += PAGE_SIZE;
    }
    render();
  });

  async function load() {
    ({ history = [], historyLimit: limit = OCR_HISTORY.DEFAULT_LIMIT } = await chrome.storage.local.get(["history", "historyLimit"]));
    render();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.history || changes.historyLimit)) load();
  });

  load();
})();
