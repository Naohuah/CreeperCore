import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { AlertTriangle, Box } from "lucide-react";

import { errorMessage } from "../../lib/format";
import { Button, Spinner } from "../../ui";
import type { SkinViewer as SkinViewerInstance } from "skinview3d";
import styles from "./SkinPreview.module.css";

export interface SkinViewerHandle {
  resetCamera: () => void;
}

type ViewerState = "loading" | "ready" | "error" | "unsupported";

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * skinview3d 的懒加载包装：只在真的有皮肤要展示时才动态 import，
 * WebGL 不可用、贴图损坏时都退回到可读的占位说明，绝不白屏。
 */
export function SkinViewer3D({
  skin,
  cape,
  autoRotate,
  reducedMotion,
  handleRef,
}: {
  skin: string;
  cape: string | null;
  autoRotate: boolean;
  reducedMotion: boolean;
  handleRef: MutableRefObject<SkinViewerHandle | null>;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<SkinViewerInstance | null>(null);
  const skinRef = useRef(skin);
  const capeRef = useRef(cape);
  const autoRotateRef = useRef(autoRotate);
  const reducedMotionRef = useRef(reducedMotion);
  skinRef.current = skin;
  capeRef.current = cape;
  autoRotateRef.current = autoRotate;
  reducedMotionRef.current = reducedMotion;

  const [state, setState] = useState<ViewerState>("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    let disposed = false;
    let resizeObserver: ResizeObserver | null = null;
    setState("loading");
    setMessage(null);
    if (!supportsWebGL()) {
      setState("unsupported");
      return () => {
        disposed = true;
      };
    }
    void import("skinview3d")
      .then(({ IdleAnimation, SkinViewer }) => {
        if (disposed) return;
        const box = wrap.getBoundingClientRect();
        const width = Math.max(240, Math.round(box.width || 360));
        const height = Math.max(280, Math.round(box.height || 420));
        let viewer: SkinViewerInstance;
        try {
          viewer = new SkinViewer({
            canvas,
            width,
            height,
            enableControls: true,
            zoom: 0.9,
          });
        } catch (error) {
          setState("error");
          setMessage(errorMessage(error));
          return;
        }
        viewerRef.current = viewer;
        if (!reducedMotionRef.current) viewer.animation = new IdleAnimation();
        viewer.autoRotate = autoRotateRef.current;
        handleRef.current = { resetCamera: () => viewer.resetCameraPose() };
        if (capeRef.current) {
          void viewer
            .loadCape(capeRef.current, { backEquipment: "cape" })
            .catch(() => undefined);
        }
        void viewer
          .loadSkin(skinRef.current, { model: "auto-detect" })
          .then(() => {
            if (!disposed) setState("ready");
          })
          .catch(() => {
            if (!disposed) {
              setState("error");
              setMessage("皮肤贴图无法加载，请重新导入 PNG 后再试。");
            }
          });
        resizeObserver = new ResizeObserver(() => {
          const rect = wrap.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0 && !viewer.disposed) {
            viewer.setSize(Math.round(rect.width), Math.round(rect.height));
          }
        });
        resizeObserver.observe(wrap);
      })
      .catch((error) => {
        if (disposed) return;
        setState("error");
        setMessage(errorMessage(error));
      });
    return () => {
      disposed = true;
      resizeObserver?.disconnect();
      handleRef.current = null;
      const viewer = viewerRef.current;
      viewerRef.current = null;
      viewer?.dispose();
    };
  }, [attempt, handleRef]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    void viewer.loadSkin(skin, { model: "auto-detect" }).catch(() => {
      setState("error");
      setMessage("皮肤贴图无法加载，请重新导入 PNG 后再试。");
    });
  }, [skin]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    if (cape) {
      void viewer.loadCape(cape, { backEquipment: "cape" }).catch(() => undefined);
    } else {
      viewer.resetCape();
    }
  }, [cape]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (viewer) viewer.autoRotate = autoRotate;
  }, [autoRotate]);

  return (
    <div ref={wrapRef} className={styles.viewer}>
      <canvas
        key={attempt}
        ref={canvasRef}
        className={styles.viewerCanvas}
        aria-label="皮肤 3D 预览"
      />
      {state === "loading" && (
        <div className={styles.viewerOverlay}>
          <Spinner size={20} />
          <p className={styles.viewerOverlayText}>正在准备 3D 预览…</p>
        </div>
      )}
      {state === "unsupported" && (
        <div className={styles.viewerOverlay}>
          <span className={styles.stageEmptyArt}>
            <span className={styles.stageEmptyHalo} aria-hidden="true" />
            <span className={styles.stageEmptyBadge}>
              <Box size={32} strokeWidth={1.7} />
            </span>
          </span>
          <p className={styles.stageEmptyTitle}>当前环境不支持 3D 预览</p>
          <p className={styles.stageEmptyText}>
            没有检测到可用的 WebGL。更新显卡驱动或改用桌面版启动器后即可拖拽查看皮肤；皮肤导入、皮肤库与披风管理都不受影响。
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setAttempt((value) => value + 1)}
          >
            重试
          </Button>
        </div>
      )}
      {state === "error" && (
        <div className={styles.viewerOverlay}>
          <span className={styles.viewerErrorIcon}>
            <AlertTriangle size={22} />
          </span>
          <p className={styles.stageEmptyTitle}>无法显示 3D 预览</p>
          <p className={styles.stageEmptyText}>{message ?? "未知错误"}</p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setAttempt((value) => value + 1)}
          >
            重试
          </Button>
        </div>
      )}
    </div>
  );
}
