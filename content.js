(() => {
  if (window.__ocrAlive?.()) return;
  document.getElementById("ocr-scanner-host")?.remove();
  const runtime = chrome.runtime;
  window.__ocrAlive = () => !!runtime?.id;

  const {
    DEFAULT_SETTINGS,
    MIN_SELECTION_PX,
    UPSCALE_TARGET_WIDTH,
    UPSCALE_MIN,
    UPSCALE_MAX,
    MAX_CANVAS_SIDE,
    MAX_CANVAS_PIXELS,
    HIDE_DELAY_MS,
    PANEL_LEAVE_MS,
    TOAST_MS,
    TOAST_PREVIEW_CHARS
  } = OCR_CONFIG;

  const CROP_PADDING_PX = 28;
  const DARK_LUMINANCE_LIMIT = 118;
  const COPIED_FEEDBACK_MS = 1600;
  const MAX_Z_INDEX = 2147483647;
  const HOST_STYLE = "all:initial!important;display:block!important;position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;overflow:visible!important;z-index:2147483647!important;";
  const ISOLATED_EVENTS = ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "touchstart", "touchend", "wheel", "focusin", "focusout", "keydown", "keyup", "keypress"];

  const ICONS = {
    close: "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
    crop: "M3 5v4h2V5h4V3H5c-1.1 0-2 .9-2 2zm2 10H3v4c0 1.1.9 2 2 2h4v-2H5v-4zm14 4h-4v2h4c1.1 0 2-.9 2-2v-4h-2v4zm0-16h-4v2h4v4h2V5c0-1.1-.9-2-2-2z",
    wrap: "M4 19h6v-2H4v2zM20 5H4v2h16V5zm-3 6H4v2h13.25c1.1 0 2 .9 2 2s-.9 2-2 2H15v-2l-3 3 3 3v-2h2c2.21 0 4-1.79 4-4s-1.79-4-4-4z",
    copy: "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z",
    check: "M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"
  };

  const icon = (name) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;

  const STYLES = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    textarea { scrollbar-width: thin; scrollbar-color: var(--outline-variant) transparent; }
    .layer {
      --z: 1;
      --surface: #fef7ff; --on-surface: #1d1b20; --container: #f3edf7; --container-high: #ece6f0;
      --primary: #6750a4; --on-primary: #ffffff; --tonal: #e8def8; --on-tonal: #1d192b;
      --outline: #79747e; --outline-variant: #cac4d0; --error: #b3261e;
      --inverse: #322f35; --on-inverse: #f5eff7; --inverse-primary: #d0bcff;
      position: fixed; inset: 0; z-index: ${MAX_Z_INDEX}; pointer-events: none;
      font: 14px/1.43 Roboto, system-ui, "Segoe UI", "Noto Sans Gujarati", "Noto Sans Devanagari", "Nirmala UI", sans-serif;
      letter-spacing: .01em;
    }
    @media (prefers-color-scheme: dark) {
      .layer {
        --surface: #141218; --on-surface: #e6e0e9; --container: #211f26; --container-high: #2b2930;
        --primary: #d0bcff; --on-primary: #381e72; --tonal: #4a4458; --on-tonal: #e8def8;
        --outline: #938f99; --outline-variant: #49454f; --error: #f2b8b5;
        --inverse: #e6e0e9; --on-inverse: #322f35; --inverse-primary: #6750a4;
      }
    }
    [hidden] { display: none !important; }

    .frozen { position: fixed; left: 0; top: 0; display: block; pointer-events: none; user-select: none; }
    .overlay { position: fixed; inset: 0; cursor: crosshair; pointer-events: auto; background: rgba(0,0,0,.25); user-select: none; -webkit-user-select: none; touch-action: none; }
    .overlay.dragging { background: transparent; }
    .box { position: fixed; display: none; border: calc(2px * var(--z)) solid var(--inverse-primary, #d0bcff); border-radius: 2px; box-shadow: 0 0 0 100vmax rgba(0,0,0,.5); pointer-events: none; }
    .hint { position: fixed; top: 20px; left: 50%; transform: translateX(-50%) scale(var(--z)); transform-origin: top center; background: var(--inverse); color: var(--on-inverse); padding: 8px 16px; border-radius: 100px; font-size: 13px; font-weight: 500; white-space: nowrap; box-shadow: 0 2px 6px rgba(0,0,0,.3); pointer-events: none; }

    .panel {
      position: fixed; right: 16px; bottom: 16px; width: 420px;
      max-width: calc((100vw - 32px) / var(--z)); max-height: calc((100vh - 32px) / var(--z));
      transform: scale(var(--z)); transform-origin: bottom right;
      display: flex; flex-direction: column; gap: 12px; padding: 12px 12px 16px;
      background: var(--surface); color: var(--on-surface); border-radius: 28px;
      box-shadow: 0 1px 3px rgba(0,0,0,.3), 0 4px 8px 3px rgba(0,0,0,.15); pointer-events: auto;
      animation: panel-in .3s cubic-bezier(.05,.7,.1,1) both;
    }
    .panel.leaving { animation: panel-out .22s cubic-bezier(.3,0,.8,.15) both; pointer-events: none; }
    @keyframes panel-in {
      from { opacity: 0; transform: translateY(20px) scale(calc(var(--z) * .92)); }
      to { opacity: 1; transform: scale(var(--z)); }
    }
    @keyframes panel-out {
      from { opacity: 1; transform: scale(var(--z)); }
      to { opacity: 0; transform: translateY(20px) scale(calc(var(--z) * .92)); }
    }
    .countdown { position: absolute; left: 24px; right: 24px; bottom: 6px; height: 3px; border-radius: 3px; background: var(--primary); opacity: 0; transform-origin: left center; pointer-events: none; }
    @media (prefers-reduced-motion: reduce) {
      .panel, .panel.leaving, .toast { animation-duration: 1ms; transition-duration: 1ms; }
    }
    header { display: flex; align-items: center; gap: 2px; padding-left: 4px; }
    .title { font-weight: 500; font-size: 15px; padding-left: 4px; }
    .spacer { flex: 1; }
    button { font: inherit; border: 0; cursor: pointer; color: inherit; background: transparent; }
    button:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
    .icon { width: 40px; height: 40px; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; color: var(--on-surface); transition: background .15s; }
    .icon:hover { background: color-mix(in srgb, var(--on-surface) 8%, transparent); }
    .icon:active { background: color-mix(in srgb, var(--on-surface) 12%, transparent); }
    .icon.active { background: var(--tonal); color: var(--on-tonal); }

    .progress { height: 4px; margin: 0 4px; border-radius: 4px; background: var(--container-high); overflow: hidden; position: relative; }
    .progress::before { content: ""; position: absolute; inset: 0; width: 40%; border-radius: 4px; background: var(--primary); animation: slide 1.1s ease-in-out infinite; }
    @keyframes slide { 0% { transform: translateX(-100%); } 100% { transform: translateX(250%); } }
    .note { margin: 0; padding: 0 8px; font-size: 13px; color: var(--on-surface); opacity: .75; }
    .note.warning { color: #8a5300; opacity: 1; }
    @media (prefers-color-scheme: dark) { .note.warning { color: #ffb95c; } }
    .note.error { color: var(--error); opacity: 1; }

    textarea {
      width: 100%; min-height: 170px; height: 220px; max-height: 55vh; resize: vertical; display: block;
      padding: 14px 16px; border: 1px solid var(--outline-variant); border-radius: 16px; outline: 0;
      background: var(--container); color: var(--on-surface);
      font: 16px/1.6 "Noto Sans Gujarati", "Noto Sans Devanagari", "Nirmala UI", "Shruti", "Mangal", Roboto, system-ui, sans-serif;
      user-select: text; -webkit-user-select: text; transition: border-color .15s;
    }
    textarea:focus { border-color: var(--primary); box-shadow: inset 0 0 0 1px var(--primary); }
    textarea::placeholder { color: var(--on-surface); opacity: .5; }

    footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 4px 0 8px; }
    .auto { display: inline-flex; align-items: center; gap: 12px; cursor: pointer; font-weight: 500; }
    .switch { position: relative; width: 52px; height: 32px; flex: none; }
    .switch input { appearance: none; -webkit-appearance: none; position: absolute; inset: 0; margin: 0; border-radius: 16px; border: 2px solid var(--outline); background: var(--container-high); cursor: pointer; transition: background .15s, border-color .15s; }
    .switch input::before { content: ""; position: absolute; top: 50%; left: 6px; width: 16px; height: 16px; border-radius: 50%; background: var(--outline); transform: translateY(-50%); transition: left .15s, width .15s, height .15s, background .15s; }
    .switch input:checked { background: var(--primary); border-color: var(--primary); }
    .switch input:checked::before { left: 22px; width: 24px; height: 24px; background: var(--on-primary); }
    .switch input:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
    .filled { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 24px 0 16px; border-radius: 100px; background: var(--primary); color: var(--on-primary); font-weight: 500; letter-spacing: .02em; transition: box-shadow .15s, filter .15s; }
    .filled:hover { filter: brightness(1.08); box-shadow: 0 1px 3px rgba(0,0,0,.3), 0 1px 2px rgba(0,0,0,.15); }
    .filled:active { filter: brightness(1.15); }
    .filled:disabled { opacity: .4; cursor: default; box-shadow: none; filter: none; }

    .toast {
      position: fixed; top: 24px; left: 50%; display: flex; align-items: flex-start; gap: 12px;
      width: 420px; max-width: calc((100vw - 32px) / var(--z)); padding: 14px 20px 14px 16px;
      background: var(--inverse); color: var(--on-inverse); border-radius: 16px; box-shadow: 0 4px 8px 3px rgba(0,0,0,.2), 0 1px 3px rgba(0,0,0,.3);
      transform: translateX(-50%) translateY(-16px) scale(var(--z)); transform-origin: top center;
      opacity: 0; transition: opacity .2s, transform .2s; pointer-events: none;
    }
    .toast.show { opacity: 1; transform: translateX(-50%) translateY(0) scale(var(--z)); }
    .toast svg { flex: none; margin-top: 1px; color: var(--inverse-primary); }
    .toast b { display: block; font-weight: 500; margin-bottom: 2px; }
    .toast span { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; white-space: pre-wrap; word-break: break-word; opacity: .85; font-size: 13px; line-height: 1.5; }
  `;

  const state = {
    busy: false,
    ui: null,
    settings: { ...DEFAULT_SETTINGS },
    croppedImage: null,
    rawText: "",
    joined: false,
    toastTimer: null,
    copyTimer: null,
    closeTimer: null,
    leaveTimer: null,
    touched: false
  };

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

  async function loadSettings() {
    try {
      state.settings = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    } catch (error) {
      state.settings = { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings(partial) {
    Object.assign(state.settings, partial);
    try {
      chrome.storage.sync.set(partial);
    } catch (error) {}
  }

  async function applyZoom() {
    let zoom = 1;
    try {
      const response = await chrome.runtime.sendMessage({ type: "zoom" });
      if (response && response.zoom > 0) zoom = response.zoom;
    } catch (error) {}
    state.ui.layer.style.setProperty("--z", String(1 / zoom));
  }

  function buildUi() {
    if (state.ui) return state.ui;
    const host = document.createElement("dialog");
    host.id = "ocr-scanner-host";
    const root = document.createElement("div");
    host.appendChild(root);
    const shadow = root.attachShadow({ mode: "closed" });
    shadow.innerHTML = `
      <style>${STYLES}</style>
      <div class="layer">
        <img class="frozen" alt="" hidden>
        <div class="overlay" hidden><div class="hint">Drag to select an area</div></div>
        <div class="box"></div>
        <section class="panel" hidden>
          <header>
            <span class="title">OCR Scanner Extension</span>
            <div class="spacer"></div>
            <button class="icon" data-act="join" title="Join lines" aria-label="Join lines">${icon("wrap")}</button>
            <button class="icon" data-act="again" title="Capture again" aria-label="Capture again">${icon("crop")}</button>
            <button class="icon" data-act="close" title="Close" aria-label="Close">${icon("close")}</button>
          </header>
          <div class="progress" hidden></div>
          <p class="note" hidden></p>
          <textarea spellcheck="false"></textarea>
          <footer>
            <label class="auto"><span class="switch"><input type="checkbox" class="autocopy"></span><span>Auto copy</span></label>
            <button class="filled" data-act="copy">${icon("copy")}<span class="copy-label">Copy</span></button>
          </footer>
          <div class="countdown"></div>
        </section>
        <div class="toast" role="status">${icon("check")}<div><b></b><span></span></div></div>
      </div>
    `;
    const q = (selector) => shadow.querySelector(selector);
    const ui = {
      host,
      shadow,
      layer: q(".layer"),
      frozen: q(".frozen"),
      overlay: q(".overlay"),
      box: q(".box"),
      panel: q(".panel"),
      progress: q(".progress"),
      note: q(".note"),
      text: q("textarea"),
      auto: q(".autocopy"),
      copyButton: q('[data-act="copy"]'),
      copyLabel: q(".copy-label"),
      countdown: q(".countdown"),
      joinButton: q('[data-act="join"]'),
      toast: q(".toast")
    };

    ["keydown", "keyup", "keypress"].forEach((type) => {
      ui.panel.addEventListener(type, (event) => {
        event.stopPropagation();
        if (type === "keydown" && event.key === "Escape") closePanel();
      });
    });

    ["pointerdown", "keydown", "wheel", "focusin"].forEach((type) => {
      ui.panel.addEventListener(type, markTouched, { passive: true });
    });
    ui.panel.addEventListener("pointerenter", () => {
      if (!state.touched) disarmAutoClose();
    });
    ui.panel.addEventListener("pointerleave", () => {
      if (!state.touched) armAutoClose();
    });

    ui.panel.addEventListener("click", onPanelClick);
    ui.auto.addEventListener("change", () => saveSettings({ autoCopy: ui.auto.checked }));
    ["select", "keyup", "mouseup"].forEach((type) => ui.text.addEventListener(type, updateCopyLabel));
    ui.text.addEventListener("input", () => {
      state.rawText = ui.text.value;
      setJoined(false);
      updateCopyLabel();
    });

    ISOLATED_EVENTS.forEach((type) => {
      host.addEventListener(type, (event) => event.stopPropagation());
    });
    host.addEventListener("cancel", (event) => event.preventDefault());

    state.ui = ui;
    return ui;
  }

  function mount(modal) {
    const { host } = state.ui;
    if (host.open) host.close();
    if (host.matches("[popover]:popover-open")) host.hidePopover();
    host.removeAttribute("popover");
    const pageModal = [...document.querySelectorAll("dialog:modal")].filter((item) => item !== host).pop();
    const parent = (!modal && pageModal) || document.documentElement;
    parent.appendChild(host);
    host.style.cssText = `${HOST_STYLE}pointer-events:${modal ? "auto" : "none"}!important;`;
    if (modal) {
      host.showModal();
    } else {
      host.setAttribute("popover", "manual");
      host.showPopover();
    }
  }

  async function prepare() {
    if (state.busy) return false;
    if (!state.ui?.host.isConnected) return true;
    closePanel(true);
    clearTimeout(state.toastTimer);
    state.ui.toast.classList.remove("show");
    state.ui.host.remove();
    await nextFrame();
    await nextFrame();
    await delay(HIDE_DELAY_MS);
    return true;
  }

  function syncControls() {
    state.ui.auto.checked = !!state.settings.autoCopy;
  }

  async function enabledCount() {
    try {
      const { models, disabled } = await chrome.storage.local.get(["models", "disabled"]);
      return OCR_CONFIG.enabledLanguages(models, disabled).length;
    } catch (error) {
      return 1;
    }
  }

  function setJoined(value) {
    state.joined = value;
    state.ui.joinButton.classList.toggle("active", value);
    state.ui.joinButton.title = value ? "Restore lines" : "Join lines";
  }

  function updateCopyLabel() {
    const ui = state.ui;
    const hasSelection = ui.text.selectionEnd > ui.text.selectionStart;
    ui.copyLabel.textContent = hasSelection ? "Copy selection" : "Copy";
  }

  function disarmAutoClose() {
    clearTimeout(state.closeTimer);
    const bar = state.ui.countdown;
    bar.style.transition = "none";
    bar.style.opacity = "0";
    bar.style.transform = "scaleX(1)";
  }

  function armAutoClose() {
    const ui = state.ui;
    disarmAutoClose();
    const seconds = Number(state.settings.autoCloseSeconds);
    if (!seconds || state.touched || ui.panel.hidden) return;
    void ui.countdown.offsetWidth;
    ui.countdown.style.transition = `transform ${seconds}s linear, opacity .2s`;
    ui.countdown.style.opacity = ".7";
    ui.countdown.style.transform = "scaleX(0)";
    state.closeTimer = setTimeout(() => closePanel(), seconds * 1000);
  }

  function markTouched() {
    state.touched = true;
    disarmAutoClose();
  }

  function closePanel(immediate) {
    const ui = state.ui;
    if (!ui) return;
    disarmAutoClose();
    clearTimeout(state.leaveTimer);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (immediate || reduced || ui.panel.hidden) {
      ui.panel.classList.remove("leaving");
      ui.panel.hidden = true;
      return;
    }
    ui.panel.classList.add("leaving");
    state.leaveTimer = setTimeout(() => {
      ui.panel.hidden = true;
      ui.panel.classList.remove("leaving");
    }, PANEL_LEAVE_MS);
  }

  function showPanel() {
    const ui = state.ui;
    clearTimeout(state.leaveTimer);
    ui.panel.classList.remove("leaving");
    ui.panel.hidden = false;
  }

  function setBusyView(message) {
    const ui = state.ui;
    disarmAutoClose();
    ui.progress.hidden = false;
    ui.note.hidden = false;
    ui.note.className = "note";
    ui.note.textContent = message;
    ui.copyButton.disabled = true;
    ui.text.disabled = true;
    ui.text.value = "";
  }

  function setReadyView(message, isError) {
    const ui = state.ui;
    ui.progress.hidden = true;
    ui.text.disabled = false;
    ui.copyButton.disabled = false;
    ui.note.hidden = !message;
    ui.note.className = isError ? "note error" : "note";
    ui.note.textContent = message || "";
    armAutoClose();
  }

  function selectRegion() {
    const ui = state.ui;
    return new Promise((resolve) => {
      let startX = 0;
      let startY = 0;
      let dragging = false;
      let rect = null;

      const cleanup = (result) => {
        window.removeEventListener("keydown", onKey, true);
        ui.overlay.removeEventListener("pointerdown", onDown);
        ui.overlay.removeEventListener("pointermove", onMove);
        ui.overlay.removeEventListener("pointerup", onUp);
        ui.overlay.classList.remove("dragging");
        ui.overlay.hidden = true;
        ui.box.style.display = "none";
        resolve(result);
      };

      const draw = (x, y) => {
        rect = {
          x: Math.min(startX, x),
          y: Math.min(startY, y),
          w: Math.abs(x - startX),
          h: Math.abs(y - startY)
        };
        Object.assign(ui.box.style, {
          display: "block",
          left: rect.x + "px",
          top: rect.y + "px",
          width: rect.w + "px",
          height: rect.h + "px"
        });
      };

      const onKey = (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        cleanup(null);
      };

      const onDown = (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        dragging = true;
        startX = event.clientX;
        startY = event.clientY;
        ui.overlay.classList.add("dragging");
        ui.overlay.setPointerCapture(event.pointerId);
        draw(startX, startY);
      };

      const onMove = (event) => {
        if (dragging) draw(event.clientX, event.clientY);
      };

      const onUp = (event) => {
        if (!dragging) return;
        dragging = false;
        draw(event.clientX, event.clientY);
        cleanup(rect.w < MIN_SELECTION_PX || rect.h < MIN_SELECTION_PX ? null : rect);
      };

      window.addEventListener("keydown", onKey, true);
      ui.overlay.addEventListener("pointerdown", onDown);
      ui.overlay.addEventListener("pointermove", onMove);
      ui.overlay.addEventListener("pointerup", onUp);
      ui.overlay.hidden = false;
    });
  }

  async function freeze(screenshot) {
    const { frozen } = state.ui;
    frozen.src = screenshot;
    await frozen.decode();
    frozen.style.width = `${window.innerWidth}px`;
    frozen.style.height = `${window.innerHeight}px`;
    frozen.hidden = false;
  }

  function unfreeze() {
    const { frozen } = state.ui;
    frozen.hidden = true;
    frozen.removeAttribute("src");
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not read the screenshot"));
      image.src = src;
    });
  }

  function viewportScale(pixels, candidates) {
    const ratio = window.devicePixelRatio || 1;
    let best = candidates[0];
    candidates.forEach((candidate) => {
      if (candidate > 0 && Math.abs(pixels / candidate - ratio) < Math.abs(pixels / best - ratio)) best = candidate;
    });
    return pixels / best;
  }

  async function cropAndPrepare(screenshot, rect) {
    const image = await loadImage(screenshot);
    const root = document.documentElement;
    const scaleX = viewportScale(image.naturalWidth, [window.innerWidth, root.clientWidth]);
    const scaleY = viewportScale(image.naturalHeight, [window.innerHeight, root.clientHeight]);

    const sx = Math.max(0, Math.floor(rect.x * scaleX));
    const sy = Math.max(0, Math.floor(rect.y * scaleY));
    const sw = Math.max(1, Math.min(image.naturalWidth - sx, Math.ceil(rect.w * scaleX)));
    const sh = Math.max(1, Math.min(image.naturalHeight - sy, Math.ceil(rect.h * scaleY)));

    let factor = Math.min(UPSCALE_MAX, Math.max(UPSCALE_MIN, UPSCALE_TARGET_WIDTH / sw));
    factor = Math.min(factor, MAX_CANVAS_SIDE / Math.max(sw, sh), Math.sqrt(MAX_CANVAS_PIXELS / (sw * sh)));

    const width = Math.max(1, Math.round(sw * factor));
    const height = Math.max(1, Math.round(sh * factor));

    const work = document.createElement("canvas");
    work.width = width;
    work.height = height;
    const context = work.getContext("2d", { willReadFrequently: true });
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);

    const data = context.getImageData(0, 0, width, height);
    const pixels = data.data;
    let total = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const gray = Math.round(0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]);
      pixels[i] = pixels[i + 1] = pixels[i + 2] = gray;
      total += gray;
    }
    const invert = total / (pixels.length / 4) < DARK_LUMINANCE_LIMIT;
    if (invert) {
      for (let i = 0; i < pixels.length; i += 4) {
        pixels[i] = pixels[i + 1] = pixels[i + 2] = 255 - pixels[i];
      }
    }
    context.putImageData(data, 0, 0);

    const corner = context.getImageData(0, 0, 1, 1).data[0];
    const padded = document.createElement("canvas");
    padded.width = width + CROP_PADDING_PX * 2;
    padded.height = height + CROP_PADDING_PX * 2;
    const paddedContext = padded.getContext("2d");
    paddedContext.fillStyle = `rgb(${corner},${corner},${corner})`;
    paddedContext.fillRect(0, 0, padded.width, padded.height);
    paddedContext.drawImage(work, CROP_PADDING_PX, CROP_PADDING_PX);
    return padded.toDataURL("image/png");
  }

  async function runOcr() {
    const ui = state.ui;
    showPanel();
    const count = await enabledCount();
    const slow = count >= OCR_CONFIG.MEDIUM_LANGUAGE_COUNT;
    setBusyView(slow ? `Reading ${count} languages… less languages = faster scanning.` : "Reading text…");
    if (slow) ui.note.className = "note warning";
    const response = await chrome.runtime.sendMessage({
      type: "ocr",
      image: state.croppedImage
    });
    if (!response || response.error) {
      setReadyView((response && response.error) || "Could not read the text", true);
      return;
    }
    state.rawText = response.text;
    setJoined(false);
    ui.text.value = response.text;
    updateCopyLabel();
    if (!response.text) {
      setReadyView("No text found. Try a larger area, or check your languages in settings.", false);
      return;
    }
    setReadyView("", false);
    if (state.settings.autoCopy) await copyText(response.text, true);
  }

  async function writeClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      const helper = document.createElement("textarea");
      helper.value = text;
      helper.style.cssText = "position:fixed;opacity:0;pointer-events:none";
      state.ui.shadow.appendChild(helper);
      helper.select();
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch (copyError) {}
      helper.remove();
      return ok;
    }
  }

  function showToast(title, body) {
    const ui = state.ui;
    ui.toast.querySelector("b").textContent = title;
    ui.toast.querySelector("span").textContent = body;
    ui.toast.classList.add("show");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => ui.toast.classList.remove("show"), TOAST_MS);
  }

  function flashCopied() {
    const ui = state.ui;
    ui.copyLabel.textContent = "Copied";
    clearTimeout(state.copyTimer);
    state.copyTimer = setTimeout(updateCopyLabel, COPIED_FEEDBACK_MS);
  }

  async function copyText(text, automatic) {
    if (!text) return;
    const ok = await writeClipboard(text);
    if (!ok) {
      showToast("Copy failed", "Click inside the page once, then press Copy.");
      return;
    }
    if (automatic) {
      const preview = text.length > TOAST_PREVIEW_CHARS ? text.slice(0, TOAST_PREVIEW_CHARS) + "…" : text;
      showToast("Copied", preview);
    } else {
      flashCopied();
    }
  }

  function onPanelClick(event) {
    const target = event.target.closest("[data-act]");
    if (!target) return;
    const ui = state.ui;
    const action = target.dataset.act;

    if (action === "close") closePanel();

    if (action === "copy") {
      const selected = ui.text.value.slice(ui.text.selectionStart, ui.text.selectionEnd);
      copyText(selected || ui.text.value, false);
    }

    if (action === "join") {
      if (state.joined) {
        ui.text.value = state.rawText;
        setJoined(false);
      } else {
        state.rawText = ui.text.value;
        ui.text.value = state.rawText.replace(/([^\n])\n(?!\n)/g, "$1 ").replace(/ {2,}/g, " ");
        setJoined(true);
      }
      updateCopyLabel();
    }

    if (action === "again") {
      if (window.__OCR_SOURCE) start(window.__OCR_SOURCE);
      else chrome.runtime.sendMessage({ type: "start" });
    }
  }

  async function start(screenshot) {
    if (state.busy) return;
    state.busy = true;
    try {
      const ui = buildUi();
      clearTimeout(state.toastTimer);
      ui.toast.classList.remove("show");
      state.touched = false;
      closePanel(true);
      await freeze(screenshot);
      const selection = selectRegion();
      mount(true);
      applyZoom();
      const settings = loadSettings().then(syncControls);

      const rect = await selection;
      unfreeze();
      mount(false);
      if (!rect) return;

      await settings;
      state.croppedImage = await cropAndPrepare(screenshot, rect);
      await runOcr();
    } catch (error) {
      const ui = buildUi();
      ui.overlay.hidden = true;
      unfreeze();
      mount(false);
      showPanel();
      setReadyView((error && error.message) || String(error), true);
    } finally {
      state.busy = false;
    }
  }

  window.__ocrPrepare = prepare;
  window.__ocrStart = start;
})();
