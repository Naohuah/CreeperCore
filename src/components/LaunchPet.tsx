import { useEffect, useRef, useState } from "react";
import { Palette } from "lucide-react";
import type { AccountProfile, PageId } from "../lib/types";
import { readCape } from "../lib/skins";
import { SKIN_CHANGED_EVENT } from "../lib/useAccountSkin";
import { SkinDialog } from "./SkinDialog";
import { CreeperMark } from "./CreeperMark";

interface LaunchPetProps {
  account: AccountProfile;
  skin: string | null;
  route: PageId;
}

type PetMood = "idle" | "walk" | "wave" | "rest";

/**
 * Sidebar-docked 3D skin companion. It behaves as a small state machine:
 * idle → short walk → occasional wave / rest. The walk loop writes transform
 * directly, so movement does not force React renders.
 */
export function LaunchPet({ account, skin, route }: LaunchPetProps) {
  const petRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<import("skinview3d").SkinViewer | null>(null);
  const classesRef = useRef<{
    Idle: new () => import("skinview3d").PlayerAnimation;
    Walking: new () => import("skinview3d").PlayerAnimation;
    Wave: new (arm?: "left" | "right") => import("skinview3d").PlayerAnimation;
    Crouch: new () => import("skinview3d").PlayerAnimation;
  } | null>(null);
  const moodRef = useRef<PetMood>("idle");
  const [ready, setReady] = useState(false);
  const [mood, setMood] = useState<PetMood>("idle");
  const [skinOpen, setSkinOpen] = useState(false);
  const [cape, setCape] = useState(() => readCape(account));
  const [hopping, setHopping] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [petting, setPetting] = useState(0);
  const [reacting, setReacting] = useState(false);
  const reactionTimer = useRef(0);
  const positionRef = useRef(0);
  const directionRef = useRef(1);

  useEffect(() => {
    moodRef.current = mood;
  }, [mood]);

  useEffect(() => {
    const refresh = () => setCape(readCape(account));
    window.addEventListener(SKIN_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(SKIN_CHANGED_EVENT, refresh);
  }, [account]);

  useEffect(() => {
    let disposed = false;
    let timer = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const startViewer = () => {
      void import("skinview3d").then(
      ({ SkinViewer, IdleAnimation, WalkingAnimation, WaveAnimation, CrouchAnimation }) => {
        if (disposed) return;
        const viewer = new SkinViewer({
          canvas,
          width: 124,
          height: 190,
          model: "auto-detect",
          enableControls: false,
          zoom: 0.8,
        });
        viewer.autoRotate = false;
        viewer.background = null;
        viewer.cameraLight.intensity = 0.65;
        viewer.globalLight.intensity = 2.25;
        viewer.animation = new IdleAnimation();
        viewer.animation.speed = 0.72;
        viewerRef.current = viewer;
        classesRef.current = {
          Idle: IdleAnimation,
          Walking: WalkingAnimation,
          Wave: WaveAnimation,
          Crouch: CrouchAnimation,
        };
        setReady(true);
      },
    );
    };
    // Keep the 3D chunk off the critical startup path.
    timer = window.setTimeout(startViewer, 450);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      viewerRef.current?.dispose();
      viewerRef.current = null;
      classesRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const viewer = viewerRef.current;
    if (!viewer) return;
    if (skin) {
      void viewer.loadSkin(skin, { model: "auto-detect" }).catch(() => {});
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
    const classes = classesRef.current;
    if (!viewer || !classes) return;
    let next: import("skinview3d").PlayerAnimation;
    if (mood === "walk") {
      const animation = new classes.Walking();
      animation.speed = 0.9;
      next = animation;
    } else if (mood === "wave") {
      const animation = new classes.Wave("right");
      animation.speed = 0.8;
      next = animation;
    } else if (mood === "rest") {
      const animation = new classes.Crouch();
      animation.speed = 0.65;
      next = animation;
    } else {
      const animation = new classes.Idle();
      animation.speed = 0.72;
      next = animation;
    }
    viewer.animation = next;
  }, [ready, mood]);

  // A small behavior loop gives the pet a rhythm instead of a permanent walk.
  useEffect(() => {
    if (skinOpen) return;
    let cancelled = false;
    let timer = 0;
    const choose = () => {
      if (cancelled) return;
      const roll = Math.random();
      if (roll < 0.42) {
        setMood("walk");
        timer = window.setTimeout(choose, 6200);
      } else if (roll < 0.68) {
        setMood("idle");
        timer = window.setTimeout(choose, 4200);
      } else if (roll < 0.86) {
        setMood("wave");
        timer = window.setTimeout(() => {
          setMood("idle");
          choose();
        }, 2800);
      } else {
        setMood("rest");
        timer = window.setTimeout(() => {
          setMood("idle");
          choose();
        }, 4600);
      }
    };
    choose();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [skinOpen]);

  useEffect(() => {
    setHopping(true);
    const hopTimer = window.setTimeout(() => setHopping(false), 620);
    return () => window.clearTimeout(hopTimer);
  }, [route]);

  useEffect(() => {
    const element = petRef.current;
    if (!element) return;
    const applyPosition = () => {
      element.style.transform = `translateX(${-positionRef.current}px) scaleX(${directionRef.current})`;
    };
    if (skinOpen || mood !== "walk") {
      applyPosition();
      return;
    }
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = Math.min(64, now - last);
      last = now;
      if (!document.hidden) {
        positionRef.current += directionRef.current * 0.006 * delta;
        if (positionRef.current >= 16) {
          positionRef.current = 16;
          directionRef.current = -1;
        } else if (positionRef.current <= 0) {
          positionRef.current = 0;
          directionRef.current = 1;
        }
      }
      applyPosition();
      frame = window.requestAnimationFrame(tick);
    };
    applyPosition();
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [mood, skinOpen]);

  useEffect(() => {
    return () => window.clearTimeout(reactionTimer.current);
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (viewer) viewer.renderPaused = skinOpen;
  }, [skinOpen]);

  const petIt = () => {
    setMood("idle");
    setPetting((value) => value + 1);
    setReacting(true);
    window.clearTimeout(reactionTimer.current);
    reactionTimer.current = window.setTimeout(() => setReacting(false), 720);
  };

  return (
    <>
      <button
        ref={petRef}
        type="button"
        className={`launch-pet mood-${mood}${hopping ? " is-hopping" : ""}${
          hovering ? " is-hovering" : ""
        }${reacting ? " is-reacting" : ""}`}
        onClick={petIt}
        onMouseEnter={() => {
          setHovering(true);
          if (mood !== "rest") setMood("idle");
        }}
        onMouseLeave={() => setHovering(false)}
        title="摸摸宠物 · 右上角换皮肤"
        aria-label={`${account.username} 的皮肤宠物，点击摸摸`}
      >
        <span className="launch-pet-platform" aria-hidden="true" />
        <span className="launch-pet-beta">BETA</span>
        <span className="launch-pet-shadow" aria-hidden="true" />
        <span className="launch-pet-canvas">
          <canvas ref={canvasRef} />
        </span>
        {(!ready || !skin) && (
          <span className="launch-pet-fallback" aria-hidden="true">
            <CreeperMark size={72} muted />
          </span>
        )}
        {mood === "rest" && <span className="launch-pet-rest">Z z</span>}
        {reacting && (
          <span className="launch-pet-hearts" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <i key={`${petting}-${index}`} style={{ animationDelay: `${index * 90}ms` }}>
                ♥
              </i>
            ))}
          </span>
        )}
      </button>
      <button
        type="button"
        className="launch-pet-manage"
        onClick={() => setSkinOpen(true)}
        title="皮肤、披风和皮肤库"
        aria-label="管理皮肤、披风和皮肤库"
      >
        <Palette size={12} />
      </button>
      <SkinDialog
        open={skinOpen}
        account={account}
        onClose={() => setSkinOpen(false)}
      />
    </>
  );
}
