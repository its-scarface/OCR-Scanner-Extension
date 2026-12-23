globalThis.OCR_MODELS = (() => {
  const DB_NAME = "keyval-store";
  const STORE = "keyval";
  const SUFFIX = ".traineddata";
  const key = (code) => `./${code}${SUFFIX}`;

  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function run(mode, action) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const request = action(transaction.objectStore(STORE));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  }

  async function list() {
    const keys = await run("readonly", (store) => store.getAllKeys());
    const codes = keys.filter((k) => k.endsWith(SUFFIX)).map((k) => k.slice(2, -SUFFIX.length));
    const rank = (code) => (code === "eng" ? "" : OCR_CONFIG.CATALOG[code] || code);
    return codes.sort((a, b) => rank(a).localeCompare(rank(b)));
  }

  async function download(code, onProgress) {
    const response = await fetch(OCR_CONFIG.MODEL_URL.replaceAll("{lang}", code));
    if (!response.ok) throw new Error(`Download failed (${response.status})`);
    const total = Number(response.headers.get("content-length")) || 0;
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      onProgress(total ? Math.min(99, Math.round((received / total) * 100)) : 0);
    }
    const data = new Uint8Array(await new Blob(chunks).arrayBuffer());
    if (data[0] === 0x1f && data[1] === 0x8b) {
      await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    }
    await run("readwrite", (store) => store.put(data, key(code)));
  }

  const remove = (code) => run("readwrite", (store) => store.delete(key(code)));

  return { list, download, remove };
})();
