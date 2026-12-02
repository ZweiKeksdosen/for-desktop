import { join } from "node:path";

import { BrowserWindow, nativeImage } from "electron";

import windowIconAsset from "../../assets/desktop/icon.png?asset";

// NOTE: the page script deliberately avoids backslashes, backticks and
// template placeholders so that it can live inside this template literal.
const KEYBINDS_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Keybinds</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'" />
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 24px; background: #191919; color: #e6e6e6;
    font: 14px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif;
  }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .hint { margin: 0 0 20px; color: #9a9a9a; }
  .row {
    display: grid; grid-template-columns: 1fr 1fr auto; gap: 8px;
    align-items: center; padding: 10px 12px; margin-bottom: 8px;
    background: #242424; border-radius: 8px;
  }
  select, button {
    font: inherit; color: inherit; background: #333; border: 1px solid #444;
    border-radius: 6px; padding: 7px 10px; cursor: pointer;
  }
  select:hover, button:hover { background: #3c3c3c; }
  .combo { font-family: ui-monospace, Consolas, monospace; text-align: center; }
  .combo.recording { border-color: #ff6a79; color: #ff6a79; }
  .remove { padding: 7px 9px; }
  .state { grid-column: 1 / -1; font-size: 12px; color: #9a9a9a; }
  .state.bad { color: #ff6a79; }
  .state.ok { color: #7fd48a; }
  #add { margin-top: 4px; }
  #message { min-height: 18px; margin: 12px 0 0; color: #ff6a79; font-size: 13px; }
  #platform { margin: 16px 0 0; color: #9a9a9a; font-size: 12px; }
</style>
</head>
<body>
  <h1>Keybinds</h1>
  <p class="hint">Global shortcuts also work while Stoat is minimised or in the background.</p>
  <div id="list"></div>
  <button id="add" type="button">+ Add keybind</button>
  <p id="message"></p>
  <p id="platform"></p>
<script>
(function () {
  var ACTIONS = [
    ["toggleMute", "Toggle mute"],
    ["toggleDeafen", "Toggle deafen"],
    ["toggleWindow", "Show / hide Stoat"]
  ];

  var CODES = {
    Space: "Space", Enter: "Return", NumpadEnter: "Enter", Tab: "Tab",
    Backspace: "Backspace", Delete: "Delete", Insert: "Insert",
    Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown",
    ArrowUp: "Up", ArrowDown: "Down", ArrowLeft: "Left", ArrowRight: "Right",
    Minus: "-", Equal: "=", Comma: ",", Period: ".", Slash: "/",
    Semicolon: ";", Quote: "'", BracketLeft: "[", BracketRight: "]",
    NumpadAdd: "numadd", NumpadSubtract: "numsub",
    NumpadMultiply: "nummult", NumpadDivide: "numdiv", NumpadDecimal: "numdec",
    MediaPlayPause: "MediaPlayPause", MediaTrackNext: "MediaNextTrack",
    MediaTrackPrevious: "MediaPreviousTrack", MediaStop: "MediaStop"
  };
  CODES.Backslash = String.fromCharCode(92);
  CODES.Backquote = String.fromCharCode(96);

  var native = window.native.keybinds;
  var rows = ((window.desktopConfig.get() || {}).keybinds || []).map(function (k) {
    return { id: k.id, action: k.action, accelerator: k.accelerator };
  });
  var status = {};
  var recordingId = null;

  var list = document.getElementById("list");
  var message = document.getElementById("message");

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function save() {
    var complete = rows.filter(function (r) { return r.accelerator; });
    window.desktopConfig.set({ keybinds: complete });
  }

  function keyFromEvent(e) {
    var c = e.code;
    if (/^Key[A-Z]$/.test(c)) return c.slice(3);
    if (/^Digit[0-9]$/.test(c)) return c.slice(5);
    if (/^F[0-9]+$/.test(c)) return c;
    if (/^Numpad[0-9]$/.test(c)) return "num" + c.slice(6);
    return CODES[c] || null;
  }

  function startRecording(id) {
    var wasRecording = recordingId !== null;
    recordingId = id;
    message.textContent = "";
    if (!wasRecording) native.suspend();
    render();
  }

  function stopRecording() {
    if (recordingId === null) return;
    recordingId = null;
    native.resume();
    render();
  }

  window.addEventListener("keydown", function (e) {
    if (recordingId === null) return;
    e.preventDefault();
    e.stopPropagation();

    if (e.key === "Escape") {
      stopRecording();
      return;
    }

    var key = keyFromEvent(e);
    if (!key) return; // only modifiers pressed so far

    var mods = [];
    if (e.ctrlKey) mods.push("Ctrl");
    if (e.altKey) mods.push("Alt");
    if (e.shiftKey) mods.push("Shift");
    if (e.metaKey) mods.push("Meta");

    var standalone = /^F([1-9]|1[0-9]|2[0-4])$/.test(key) || /^Media/.test(key);
    if (mods.length === 0 && !standalone) {
      message.textContent = "Please hold at least one modifier (Ctrl, Alt, Shift or Meta).";
      return;
    }

    var accelerator = mods.concat([key]).join("+");
    var duplicate = rows.some(function (r) {
      return r.id !== recordingId && r.accelerator.toLowerCase() === accelerator.toLowerCase();
    });
    if (duplicate) {
      message.textContent = accelerator + " is already used by another keybind.";
      return;
    }

    rows.forEach(function (r) {
      if (r.id === recordingId) r.accelerator = accelerator;
    });
    message.textContent = "";
    recordingId = null;
    save();
    native.resume(); // after save, so the new list is registered right away
    render();
  }, true);

  function render() {
    list.textContent = "";

    rows.forEach(function (row) {
      var el = document.createElement("div");
      el.className = "row";

      var select = document.createElement("select");
      ACTIONS.forEach(function (a) {
        var option = document.createElement("option");
        option.value = a[0];
        option.textContent = a[1];
        option.selected = a[0] === row.action;
        select.appendChild(option);
      });
      select.addEventListener("change", function () {
        row.action = select.value;
        save();
      });

      var combo = document.createElement("button");
      combo.type = "button";
      combo.className = "combo" + (recordingId === row.id ? " recording" : "");
      combo.textContent = recordingId === row.id
        ? "Press keys... (Esc to cancel)"
        : row.accelerator || "Click to record";
      combo.addEventListener("click", function () { startRecording(row.id); });

      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove";
      remove.title = "Remove";
      remove.textContent = "x";
      remove.addEventListener("click", function () {
        if (recordingId === row.id) stopRecording();
        rows = rows.filter(function (r) { return r.id !== row.id; });
        save();
        render();
      });

      el.appendChild(select);
      el.appendChild(combo);
      el.appendChild(remove);

      if (row.accelerator && recordingId === null && row.id in status) {
        var state = document.createElement("div");
        state.className = "state " + (status[row.id] ? "ok" : "bad");
        state.textContent = status[row.id]
          ? "Active"
          : "Could not be registered: the combination is in use by another application or not supported here.";
        el.appendChild(state);
      }

      list.appendChild(el);
    });
  }

  document.getElementById("add").addEventListener("click", function () {
    if (recordingId !== null) stopRecording();
    var used = rows.map(function (r) { return r.action; });
    var free = ACTIONS.filter(function (a) { return used.indexOf(a[0]) === -1; });
    var action = (free[0] || ACTIONS[0])[0];
    var id = newId();
    rows.push({ id: id, action: action, accelerator: "" });
    startRecording(id);
  });

  window.addEventListener("beforeunload", function () {
    if (recordingId !== null) native.resume();
  });

  native.onStatus(function (s) {
    status = s || {};
    render();
  });
  native.getStatus().then(function (s) {
    status = s || {};
    render();
  });

  if (navigator.userAgent.indexOf("Linux") !== -1) {
    document.getElementById("platform").textContent =
      "On Linux, global shortcuts work under X11; Wayland support depends on your desktop environment.";
  }

  render();
})();
</script>
</body>
</html>`;

let keybindsWindow: BrowserWindow | undefined;

/**
 * Open (or focus) the keybind settings window
 */
export function openKeybindsWindow(onClosed?: () => void) {
  if (keybindsWindow && !keybindsWindow.isDestroyed()) {
    keybindsWindow.show();
    keybindsWindow.focus();
    return;
  }

  keybindsWindow = new BrowserWindow({
    width: 580,
    height: 520,
    minWidth: 440,
    minHeight: 360,
    backgroundColor: "#191919",
    title: "Keybinds",
    icon: nativeImage.createFromDataURL(windowIconAsset),
    autoHideMenuBar: true,
    webPreferences: {
      // relative to `.vite/build`; the same bridge as the main window uses
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  keybindsWindow.setMenu(null);
  keybindsWindow.loadURL(
    "data:text/html;charset=utf-8," + encodeURIComponent(KEYBINDS_HTML),
  );

  keybindsWindow.on("closed", () => {
    keybindsWindow = undefined;
    onClosed?.();
  });
}
