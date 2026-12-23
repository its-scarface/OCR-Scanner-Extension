globalThis.OCR_HISTORY = (() => {
  const DEFAULT_LIMIT = 1000;
  let queue = Promise.resolve();

  async function read() {
    const { history = [], historyLimit = DEFAULT_LIMIT } = await chrome.storage.local.get(["history", "historyLimit"]);
    return { history, historyLimit };
  }

  // Newest entries come first, so trimming drops the oldest. A limit of 0 means unlimited.
  const trim = (list, limit) => (limit ? list.slice(0, limit) : list);

  // One write at a time, so a new scan and a delete cannot overwrite each other.
  function update(change) {
    const task = queue.then(async () => chrome.storage.local.set(change(await read())));
    queue = task.catch(() => {});
    return task;
  }

  return {
    DEFAULT_LIMIT,
    add: (text) => update(({ history, historyLimit }) => ({
      history: trim([{ id: crypto.randomUUID(), text, time: Date.now() }, ...history], historyLimit)
    })),
    remove: (id) => update(({ history }) => ({ history: history.filter((entry) => entry.id !== id) })),
    clear: () => update(() => ({ history: [] })),
    setLimit: (limit) => update(({ history }) => ({ historyLimit: limit, history: trim(history, limit) }))
  };
})();
