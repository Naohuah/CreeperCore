import { useEffect, useRef } from "react";
import { Flag, RefreshCw, ShieldOff, TriangleAlert } from "lucide-react";

import { Badge, Button, EmptyState, Skeleton } from "../../ui";
import type { SkinStudio } from "./useSkinStudio";
import styles from "./SkinPage.module.css";

export function CapesPanel({ studio }: { studio: SkinStudio }) {
  const { isMsa, profile, profileLoading, profileError, busy } = studio;
  const hasBusy = busy !== null;

  if (!isMsa) {
    return (
      <div className={styles.panel}>
        <header className={styles.panelHead}>
          <div className={styles.panelHeadCopy}>
            <h2 className={styles.panelTitle}>披风</h2>
            <p className={styles.panelDesc}>披风跟随 Microsoft 账户，离线账户无法使用。</p>
          </div>
        </header>
        <div className={styles.panelEmpty}>
          <EmptyState
            compact
            art={<Flag size={20} />}
            title="离线账户没有披风"
            description="披风绑定在 Microsoft 账户上；离线账户只能使用本地皮肤。切换到正版账户后即可查看并切换披风。"
            action={
              <Button size="sm" variant="secondary" onClick={studio.switchAccount}>
                切换账户
              </Button>
            }
          />
        </div>
        <p className={styles.panelNote}>披风由 Mojang 发放，启动器不能上传或购买，只能切换账户已有的披风。</p>
      </div>
    );
  }

  const capes = profile?.capes ?? [];
  const activeCape = capes.find((item) => item.active) ?? null;

  return (
    <div className={styles.panel}>
      <header className={styles.panelHead}>
        <div className={styles.panelHeadCopy}>
          <h2 className={styles.panelTitle}>披风</h2>
          <p className={styles.panelDesc}>披风由 Mojang 发放，这里只切换账户已有的披风。</p>
        </div>
        <div className={styles.panelActions}>
          {activeCape && (
            <Button
              size="sm"
              variant="ghost"
              icon={<ShieldOff size={14} />}
              onClick={() => void studio.useCape(null)}
              loading={busy === "cape:hide"}
              disabled={hasBusy && busy !== "cape:hide"}
            >
              隐藏披风
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            icon={<RefreshCw size={14} />}
            onClick={studio.reloadProfile}
            loading={profileLoading}
            disabled={hasBusy}
          >
            刷新
          </Button>
        </div>
      </header>

      {profileError ? (
        <div className={styles.errorBox}>
          <TriangleAlert size={16} />
          <div className={styles.errorCopy}>
            <strong>无法读取 Microsoft 资料</strong>
            <p>{profileError}</p>
            <Button
              size="sm"
              variant="secondary"
              onClick={studio.reloadProfile}
              loading={profileLoading}
            >
              重试
            </Button>
          </div>
        </div>
      ) : profileLoading && !profile ? (
        <div className={styles.capeList} aria-busy="true" aria-label="正在读取披风">
          {[0, 1, 2].map((index) => (
            <div key={index} className={styles.capeRowSkeleton}>
              <Skeleton width={36} height={56} radius={6} />
              <div className={styles.capeSkeletonCopy}>
                <Skeleton width="42%" height={13} />
                <Skeleton width="64%" height={11} />
              </div>
              <Skeleton width={60} height={28} radius={8} />
            </div>
          ))}
        </div>
      ) : capes.length === 0 ? (
        <div className={styles.panelEmpty}>
          <EmptyState
            compact
            art={<Flag size={20} />}
            title="这个账户没有可用披风"
            description="披风由 Mojang 发放，启动器不能上传或购买。账户获得披风后，点右上角「刷新」即可看到。"
          />
        </div>
      ) : (
        <div className={styles.capeList}>
          {capes.map((item) => (
            <div key={item.id} className={styles.capeRow}>
              <span className={styles.capePreview}>
                <CapePreview dataUrl={item.dataUrl ?? null} label={item.alias} />
              </span>
              <div className={styles.capeCopy}>
                <span className={styles.capeName}>{item.alias}</span>
                <span className={styles.capeMeta}>
                  {item.active ? "当前正在使用" : "账户已拥有的披风"}
                </span>
              </div>
              {item.active ? (
                <Badge tone="accent" dot>
                  当前
                </Badge>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void studio.useCape(item.id)}
                  loading={busy === `cape:${item.id}`}
                  disabled={hasBusy && busy !== `cape:${item.id}`}
                >
                  使用
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <p className={styles.panelNote}>
        切换只影响当前 Microsoft 账户；进入游戏后会自动使用所选披风。
      </p>
    </div>
  );
}

/** 从 64×32 披风贴图中裁出背面（10×16）作为预览。 */
function CapePreview({ dataUrl, label }: { dataUrl: string | null; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !dataUrl) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, canvas.width, canvas.height);
    const image = new Image();
    image.onload = () => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      const aspect = image.width / image.height;
      if (Math.abs(aspect - 2) < 0.01) {
        const scale = image.width / 64;
        context.drawImage(
          image,
          1 * scale,
          1 * scale,
          10 * scale,
          16 * scale,
          0,
          0,
          canvas.width,
          canvas.height,
        );
      } else {
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
      }
    };
    image.src = dataUrl;
    return () => {
      image.onload = null;
    };
  }, [dataUrl]);

  if (!dataUrl) {
    return (
      <span className={styles.capeFallback} aria-hidden="true">
        <Flag size={15} />
      </span>
    );
  }
  return (
    <canvas
      ref={canvasRef}
      width={40}
      height={64}
      role="img"
      aria-label={`披风 ${label} 的预览`}
    />
  );
}