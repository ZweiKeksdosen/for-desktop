import { BrowserWindow, globalShortcut, ipcMain } from "electron";

import { config } from "./config";
import { openKeybindsWindow } from "./keybindsWindow";
import { mainWindow } from "./window";

const ACTIONS: readonly KeybindAction[] = [
  "toggleMute",
  "toggleDeafen",
  "toggleWindow",
];

const MAX_KEYBINDS = 32;
const MAX_ID_LENGTH = 64;
const MAX_ACCELERATOR_LENGTH = 64;

// while the user is recording a new key combination, shortcuts are paused so
// that pressing an existing combination does not trigger its action; as a
// safety net they come back automatically if "resume" never arrives
const SUSPEND_TIMEOUT_MS = 30_000;

// registration result per keybind id (false: taken by another app / invalid)
let status: Record<string, boolean> = {};
let suspended = false;
let suspendTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Drop everything from an untrusted value that is not a well-formed keybind
 */
export function sanitizeKeybinds(value: unknown): Keybind[] {
  if (!Array.isArray(value)) return [];

  const seenIds = new Set<string>();
  const result: Keybind[] = [];

  for (const entry of value) {
    if (result.length >= MAX_KEYBINDS) break;
    if (typeof entry !== "object" || entry === null) continue;

    const { id, action, accelerator } = entry as Record<string, unknown>;
    if (
      typeof id !== "string" ||
      id.length === 0 ||
      id.length > MAX_ID_LENGTH ||
      seenIds.has(id) ||
      typeof action !== "string" ||
      !ACTIONS.includes(action as KeybindAction) ||
      typeof accelerator !== "string" ||
      accelerator.trim().length === 0 ||
      accelerator.length > MAX_ACCELERATOR_LENGTH
    ) {
      continue;
    }

    seenIds.add(id);
    result.push({
      id,
      action: action as KeybindAction,
      accelerator: accelerator.trim(),
    });
  }

  return result;
}

function runAction(action: KeybindAction) {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  switch (action) {
    case "toggleWindow":
      if (mainWindow.isVisible() && mainWindow.isFocused()) {
        mainWindow.hide();
      } else {
        mainWindow.show();
        mainWindow.restore();
        mainWindow.focus();
      }
      break;
    default:
      // handled by the web app (mute / deafen live in its voice state);
      // this works while the window is hidden in the tray as well
      mainWindow.webContents.send("keybind", action);
  }
}

function broadcastStatus() {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) {
      window.webContents.send("keybinds:status", status);
    }
  }
}

/**
 * (Re-)register all configured keybinds as global shortcuts
 */
export function registerKeybinds() {
  globalShortcut.unregisterAll();
  status = {};

  if (suspended) {
    broadcastStatus();
    return;
  }

  const claimed = new Set<string>();

  for (const keybind of config.keybinds) {
    const normalised = keybind.accelerator.toLowerCase();
    let registered = false;

    // the same combination cannot trigger two actions
    if (!claimed.has(normalised)) {
      try {
        registered = globalShortcut.register(keybind.accelerator, () =>
          runAction(keybind.action),
        );
      } catch (error) {
        console.error(`Invalid accelerator "${keybind.accelerator}":`, error);
      }
    }

    if (registered) claimed.add(normalised);
    status[keybind.id] = registered;
  }

  broadcastStatus();
}

function setSuspended(value: boolean) {
  clearTimeout(suspendTimer);
  suspended = value;

  if (value) {
    suspendTimer = setTimeout(() => setSuspended(false), SUSPEND_TIMEOUT_MS);
  }

  registerKeybinds();
}

/**
 * Open the keybind settings window
 */
export function openKeybindsSettings() {
  openKeybindsWindow(() => {
    // never leave the shortcuts paused if the window is closed mid-recording
    if (suspended) setSuspended(false);
  });
}

export function initKeybinds() {
  registerKeybinds();
}

export function destroyKeybinds() {
  clearTimeout(suspendTimer);
  globalShortcut.unregisterAll();
}

ipcMain.handle("keybinds:status", () => status);
ipcMain.on("keybinds:suspend", () => setSuspended(true));
ipcMain.on("keybinds:resume", () => setSuspended(false));
ipcMain.on("keybinds:openSettings", () => openKeybindsSettings());
