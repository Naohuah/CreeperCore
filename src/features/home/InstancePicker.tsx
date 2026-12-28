import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check } from "lucide-react";

import { cx, instanceLabel, loaderLabel, relativeFrom } from "../../lib/format";
import { historyFor } from "../../lib/history";
import { useAppStore } from "../../store";
import { Button, InstanceIcon } from "../../ui";
import { SPRING_SNAPPY } from "../../components/MotionKit";
import styles from "./InstancePicker.module.css";

interface InstancePickerProps {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
}

interface PopoverCoords {
  left: number;
  bottom: number;
  width: number;
  maxHeight: number;
}

export function InstancePicker({ open, anchorRef, onClose }: InstancePickerProps) {
  const boot = useAppStore((state) => state.boot);
  const selectVersion = useAppStore((state) => state.selectVersion);
  const openDownloads = useAppStore((state) => state.openDownloads);
  const navigate = useAppStore((state) => state.navigate);
  const versions = boot?.versions ?? [];
  const currentId = boot?.config.selectedVersion ?? null;

  const panelRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const updatePosition = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const pad = 12;
      const maxWidth = Math.max(240, window.innerWidth - pad * 2);
      const width = Math.min(maxWidth, Math.max(Math.min(320, maxWidth), Math.min(440, rect.width)));
      const left = Math.max(pad, Math.min(rect.left, window.innerWidth - width - pad));
      const bottom = Math.max(pad, window.innerHeight - rect.top + 10);
      const maxHeight = Math.max(150, rect.top - 58);
      setCoords({ left, bottom, width, maxHeight });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, anchorRef]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, anchorRef, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && coords && (
        <motion.div
          ref={panelRef}
          className={styles.popover}
          role="listbox"
          aria-label="选择启动实例"
          style={{
            left: coords.left,
            bottom: coords.bottom,
            width: coords.width,
            maxHeight: coords.maxHeight,
          }}
          initial={{ opacity: 0, y: 8, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 6, scale: 0.985 }}
          transition={SPRING_SNAPPY}
        >
          {versions.length === 0 ? (
            <div className={styles.empty}>
              <p className={styles.emptyTitle}>还没有安装版本</p>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  onClose();
                  openDownloads("game");
                }}
              >
                安装游戏版本
              </Button>
            </div>
          ) : (
            <div className={styles.list}>
              {versions.map((version) => {
                const entry = historyFor(version.id);
                const active = version.id === currentId;
                return (
                  <button
                    key={version.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={cx(styles.item, active && styles.active)}
                    onClick={() => {
                      void selectVersion(version.id);
                      onClose();
                    }}
                  >
                    <InstanceIcon versionId={version.id} loader={version.loader} size={32} />
                    <span className={styles.copy}>
                      <span className={styles.name}>
                        {instanceLabel(version.id, version.inheritsFrom, version.loader)}
                      </span>
                      <span className={styles.meta}>
                        {loaderLabel(version.loader)} · Java {version.javaMajor ?? "自动"}
                        {entry?.lastPlayedAt
                          ? ` · ${relativeFrom(entry.lastPlayedAt)}`
                          : " · 从未启动"}
                      </span>
                    </span>
                    {active && <Check size={15} className={styles.check} />}
                  </button>
                );
              })}
            </div>
          )}

          <div className={styles.footer}>
            <button
              type="button"
              className={styles.manageBtn}
              onClick={() => {
                onClose();
                navigate("instances");
              }}
            >
              管理全部实例
            </button>
            <button
              type="button"
              className={styles.manageBtn}
              onClick={() => {
                onClose();
                openDownloads("game");
              }}
            >
              安装新版本
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
