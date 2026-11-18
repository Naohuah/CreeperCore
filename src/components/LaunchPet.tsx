import { useEffect, useRef, useState } from "react";
import type { AccountProfile, PageId } from "../lib/types";
import { readCape } from "../lib/skins";
import { SKIN_CHANGED_EVENT } from "../lib/useAccountSkin";
import { SkinDialog } from "./SkinDialog";

interface LaunchPetProps {
  account: AccountProfile;
  skin: string | null;
  route: PageId;
}

type ViewerAnimation = {
  walking: import("skinview3d").PlayerAnimation;
  idle: import("skinview3d").PlayerAnimation;
};

/**
 * Global, clickable skin pet. A real 3D viewer handles the limb animation,
 * while a small requestAnimationFrame loop moves it between two points on the
 * right edge. Clicking opens the full skin/cape/library manager.
 */
export function LaunchPet({ account, skin, route }: LaunchPetProps) {
  const petRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<import("skinview3d").SkinViewer | null>(null);
  const animationsRef = useRef<ViewerAnimation | null>(null);
  const [ready, setReady] = useState(false);
  const [walking, setWalking] = useState(true);
  const [skinOpen, setSkinOpen] = useState(false);
  const [cape, setCape] = useState(() => readCape(account));
  const [hopping, setHopping] = useState(false);

  useEffect(() => {
    const refresh = () => setCape(readCape(account));
    window.addEventListener(SKIN_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(SKIN_CHANGED_EVENT, refresh);
  }, [account]);

  useEffect(() => {
    let disposed = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    void import("skinview3d").then(({ SkinViewer, IdleAnimation, WalkingAnimation }) => {
      if (disposed) return;
      const viewer = new SkinViewer({
        canvas,
        width: 124,
        height: 228,
        model: "auto-detect",
        enableControls: false,
        zoom: 0.84,
      });
      viewer.autoRotate = false;
      viewer.background = null;
      viewer.cameraLight.intensity = 0.65;
      viewer.globalLight.intensity = 2.25;
      viewer.animation = new IdleAnimation();
      viewer.animation.speed = 0.8;
      viewerRef.current = viewer;
      animationsRef.current = {
        walking: new WalkingAnimation(),
        idle: new IdleAnimation(),
      };
      setReady(true);
    });
    return () => {
      disposed = true;
      viewerRef.current?.dispose();
      viewerRef.current = null;
      animationsRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const viewer = viewerRef.current;
    if (!viewer) return;
    if (skin) {
      void viewer.loadSkin(skin, { model: "auto-detect" }).catch(() => {});
    } else {
      viewer.resetSkin();
    }
    if (cape) {
      void viewer.loadCape(cape, { backEquipment: "cape" }).catch(() => {
        setCape(null);
      });
    } else {
      viewer.resetCape();
    }
  }, [skin, cape, ready]);

  useEffect(() => {
    if (!ready) return;
    const viewer = viewerRef.current;
    const animations = animationsRef.current;
    if (!viewer || !animations) return;
    const next = walking ? animations.walking : animations.idle;
    next.speed = walking ? 0.95 : 0.65;
    viewer.animation = next;
  }, [ready, walking]);

  useEffect(() => {
    setHopping(true);
    const timer = window.setTimeout(() => setHopping(false), 620);
    return () => window.clearTimeout(timer);
  }, [route]);

  useEffect(() => {
    const element = petRef.current;
    if (!element) return;
    let frame = 0;
    let last = performance.now();
    let position = 0;
    let direction = 1;
    let phase = 0;
    let moving = true;

    const tick = (now: number) => {
      const delta = Math.min(64, now - last);
      last = now;
      if (!skinOpen && !document.hidden) {
        if (moving) {
          position += direction * 0.011 * delta;
          if (position >= 62) {
            position = 62;
            direction = -1;
          } else if (position <= 0) {
            position = 0;
            direction = 1;
          }
        }
        phase += delta;
        if (phase > (moving ? 9000 : 3200)) {
          moving = !moving;
          phase = 0;
          setWalking(moving);
        }
        element.style.transform = `translateX(${-position}px) scaleX(${direction})`;
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [skinOpen]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (viewer) viewer.renderPaused = skinOpen;
  }, [skinOpen]);

  return (
    <>
      <button
        ref={petRef}
        type="button"
        className={`launch-pet${walking ? " is-walking" : " is-resting"}${
          hopping ? " is-hopping" : ""
        }`}
        onClick={() => setSkinOpen(true)}
        title="管理皮肤、披风和皮肤库"
        aria-label={`${account.username} 的皮肤桌宠，点击管理皮肤`}
      >
        <span className="launch-pet-shadow" aria-hidden="true" />
        <span className="launch-pet-canvas">
          <canvas ref={canvasRef} />
        </span>
        <span className="launch-pet-zzz" aria-hidden="true">
          Z z
        </span>
      </button>
      <SkinDialog
        open={skinOpen}
        account={account}
        onClose={() => setSkinOpen(false)}
      />
    </>
  );
}
