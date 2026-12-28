import { api } from "../lib/bridge";
import { errorMessage } from "../lib/format";
import type { SliceCreator, TaskSlice } from "./types";

export const createTaskSlice: SliceCreator<TaskSlice> = (set, get) => ({
  install: null,
  contentTask: null,

  setContentTask: (task) => set({ contentTask: task }),

  startInstall: async (versionId, loader, loaderVersion = null) => {
    const current = get().install;
    if (current?.running) {
      get().toast("warning", "已有任务正在进行", "请等待当前安装或修复完成");
      return;
    }
    set({
      install: {
        taskId: null,
        versionId,
        loader,
        progress: null,
        running: true,
        error: null,
      },
    });
    try {
      await api.installGame(versionId, loader, true, loaderVersion);
      set((state) => ({
        install: state.install
          ? { ...state.install, running: false, progress: state.install.progress }
          : null,
      }));
      await get().refresh(true);
    } catch (error) {
      const message = errorMessage(error);
      const cancelled = message.includes("已取消") || /cancel/i.test(message);
      if (cancelled) {
        set((state) => ({
          install: state.install
            ? { ...state.install, running: false, error: null, progress: null }
            : null,
        }));
        get().toast("info", "已取消安装", "未完成的文件会在下次安装时自动断点续传");
        return;
      }
      const alreadyNotified = get().install?.error === message;
      set((state) => ({
        install: state.install
          ? { ...state.install, running: false, error: message }
          : null,
      }));
      if (!alreadyNotified) {
        get().toast("error", "安装失败", message);
      }
    }
  },

  cancelInstall: async () => {
    try {
      await api.cancelInstall();
    } catch (error) {
      get().toast("error", "取消失败", errorMessage(error));
    }
  },

  repair: async (versionId) => {
    const boot = get().boot;
    const target = versionId ?? boot?.config.selectedVersion;
    if (!target) {
      get().toast("warning", "还没有选择实例", "先安装或选择一个实例再修复");
      return;
    }
    if (get().install?.running) {
      get().toast("warning", "已有任务正在进行");
      return;
    }
    set({
      install: {
        taskId: null,
        versionId: target,
        loader: "repair",
        progress: null,
        running: true,
        error: null,
      },
    });
    try {
      await api.repairGame(target);
      await get().refresh(true);
      get().toast("success", "文件校验完成", "缺失文件已补全，索引已刷新");
    } catch (error) {
      const message = errorMessage(error);
      set((state) => ({
        install: state.install
          ? { ...state.install, running: false, error: message }
          : null,
      }));
      get().toast("error", "修复未完成", message);
    }
  },
});
