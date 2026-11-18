const STORAGE_KEY = "creeper-core-cover-wall-covers";

export type CoverWallCovers = Record<string, string>;

export function readCoverWallCovers(): CoverWallCovers {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).filter(
        (entry): entry is [string, string] =>
          typeof entry[0] === "string" && typeof entry[1] === "string",
      ),
    );
  } catch {
    return {};
  }
}

export function writeCoverWallCovers(covers: CoverWallCovers): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(covers));
}

/**
 * Cover images are shown in a 2x2 tile at roughly 500x480 and as a fullscreen hero.
 * 960x540 keeps that crisp without filling localStorage after a few instances.
 */
export async function prepareCoverWallCover(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("请选择图片文件");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("封面图片不能超过 10 MB");
  }

  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("无法读取图片"));
    reader.readAsDataURL(file);
  });

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("图片无法解析"));
    element.src = raw;
  });

  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 540;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法处理图片");

  const scale = Math.max(canvas.width / image.width, canvas.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  context.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);

  let quality = 0.82;
  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  while (dataUrl.length > 900_000 && quality > 0.5) {
    quality -= 0.08;
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  if (dataUrl.length > 1_100_000) {
    throw new Error("封面压缩后仍然过大，请换一张图片");
  }
  return dataUrl;
}
