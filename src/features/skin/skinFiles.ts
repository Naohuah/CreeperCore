const MAX_SKIN_BYTES = 1.5 * 1024 * 1024;

/** 皮肤库容量，与 lib/skinLibrary 的 MAX_SKINS 保持一致。 */
export const MAX_LIBRARY_SKINS = 24;

const SKIN_SIZE_HINT = "64×64、64×32 或 128×128";

export type SkinVariant = "classic" | "slim";

export interface SkinFileInfo {
  dataUrl: string;
  width: number;
  height: number;
  variant: SkinVariant;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("无法读取文件"));
    reader.readAsDataURL(file);
  });
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("皮肤图片无法解析，请确认文件没有损坏"));
    image.src = dataUrl;
  });
}

function validSize(width: number, height: number): boolean {
  return (
    (width === 64 && height === 64) ||
    (width === 64 && height === 32) ||
    (width === 128 && height === 128)
  );
}

/**
 * 判断宽臂 / 细臂。细臂皮肤在右臂与左臂的贴图里各留有两块透明区域，
 * 旧版 64×32 皮肤一律按宽臂处理（与 skinview-utils 的推断规则一致）。
 */
function detectVariant(image: HTMLImageElement): SkinVariant {
  if (image.width !== image.height) return "classic";
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return "classic";
    context.imageSmoothingEnabled = false;
    context.drawImage(image, 0, 0, 64, 64);
    const transparent = (x: number, y: number, width: number, height: number): boolean => {
      const data = context.getImageData(x, y, width, height).data;
      for (let index = 3; index < data.length; index += 4) {
        if (data[index] !== 255) return true;
      }
      return false;
    };
    const slim =
      transparent(50, 16, 2, 4) ||
      transparent(54, 20, 2, 12) ||
      transparent(42, 48, 2, 4) ||
      transparent(46, 52, 2, 12);
    return slim ? "slim" : "classic";
  } catch {
    return "classic";
  }
}

export async function readSkinFile(file: File): Promise<SkinFileInfo> {
  const name = file.name.toLowerCase();
  if (!name.endsWith(".png") && file.type !== "image/png") {
    throw new Error("皮肤必须是 PNG 格式的图片");
  }
  if (file.size > MAX_SKIN_BYTES) {
    throw new Error("皮肤文件不能超过 1.5 MB");
  }
  const dataUrl = await readAsDataUrl(file);
  const image = await loadImage(dataUrl);
  if (!validSize(image.width, image.height)) {
    throw new Error(
      `皮肤尺寸需要为 ${SKIN_SIZE_HINT}，当前为 ${image.width}×${image.height}`,
    );
  }
  return {
    dataUrl,
    width: image.width,
    height: image.height,
    variant: detectVariant(image),
  };
}

export function skinLabelFromFile(file: File): string {
  const base = file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
  return (base || "导入的皮肤").slice(0, 32);
}