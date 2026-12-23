for (const method of ["warn", "error", "log"]) {
  const original = console[method].bind(console);
  console[method] = (...args) => {
    if (typeof args[0] === "string" && args[0].includes("Parameter not found:")) return;
    original(...args);
  };
}
importScripts("worker.min.js");
