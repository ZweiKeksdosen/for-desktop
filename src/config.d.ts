declare type KeybindAction = "toggleMute" | "toggleDeafen" | "toggleWindow";

declare type Keybind = {
  /** Stable identifier, unique within the list */
  id: string;
  action: KeybindAction;
  /** Electron accelerator, e.g. `Ctrl+Shift+M` */
  accelerator: string;
};

declare type DesktopConfig = {
  firstLaunch: boolean;
  customFrame: boolean;
  minimiseToTray: boolean;
  startMinimisedToTray: boolean;
  spellchecker: boolean;
  hardwareAcceleration: boolean;
  discordRpc: boolean;
  keybinds: Keybind[];
  windowState: {
    x: number;
    y: number;
    width: number;
    height: number;
    isMaximised: boolean;
  };
};
