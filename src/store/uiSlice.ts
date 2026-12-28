import {
  applyTheme,
  readTheme,
  saveTheme,
  type ThemePrefs,
} from "../lib/theme";
import { pageFromHash, type SliceCreator, type UiSlice } from "./types";

const SIDEBAR_KEY = "creeper-sidebar-collapsed";
let toastSeq = 0;

function readSidebarCollapsed(): boolean {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_KEY);
    if (stored === "1") return true;
    if (stored === "0") return false;
    return window.innerWidth < 920;
  } catch {
    return false;
  }
}

const initialTheme = readTheme();
applyTheme(initialTheme);

export const createUiSlice: SliceCreator<UiSlice> = (set, get) => ({
  route: pageFromHash(),
  downloadSection: "game",
  downloadQuery: "",
  settingsSection: "appearance",
  toasts: [],
  confirmDialog: null,
  accountDialogOpen: false,
  paletteOpen: false,
  instanceDrawerId: null,
  diagnosticsOpen: false,
  theme: initialTheme,
  sidebarCollapsed: readSidebarCollapsed(),

  setTheme: (patch) => {
    const theme: ThemePrefs = { ...get().theme, ...patch };
    saveTheme(theme);
    set({ theme });
  },

  setSidebarCollapsed: (collapsed) => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
    } catch {
      // preference-only
    }
    set({ sidebarCollapsed: collapsed });
  },

  navigate: (page) => {
    if (get().route === page) return;
    window.location.hash = `#/${page}`;
    set({ route: page });
  },

  setDownloadSection: (section) => set({ downloadSection: section }),
  setDownloadQuery: (query) => set({ downloadQuery: query }),

  openDownloads: (section, query) => {
    set({
      downloadSection: section,
      downloadQuery: typeof query === "string" ? query : "",
    });
    get().navigate("downloads");
  },

  setSettingsSection: (section) => set({ settingsSection: section }),
  openSettings: (section) => {
    if (section) set({ settingsSection: section });
    get().navigate("settings");
  },

  toast: (kind, title, detail) => {
    const id = ++toastSeq;
    set((state) => ({
      toasts: [...state.toasts.slice(-3), { id, kind, title, detail }],
    }));
    window.setTimeout(
      () => {
        set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
      },
      kind === "error" ? 6500 : 4200,
    );
  },

  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
  },

  askConfirm: (options) =>
    new Promise<boolean>((resolve) => {
      set({ confirmDialog: { ...options, resolve } });
    }),

  finishConfirm: (value) => {
    const dialog = get().confirmDialog;
    if (dialog) dialog.resolve(value);
    set({ confirmDialog: null });
  },

  setAccountDialogOpen: (open) => set({ accountDialogOpen: open }),
  setPaletteOpen: (open) => set({ paletteOpen: open }),
  openInstanceDrawer: (versionId) => set({ instanceDrawerId: versionId }),
  closeInstanceDrawer: () => set({ instanceDrawerId: null }),
  setDiagnosticsOpen: (open) => set({ diagnosticsOpen: open }),
});
