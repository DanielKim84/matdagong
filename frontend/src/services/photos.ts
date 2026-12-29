import { PHOTO_RULES } from "../models/appRules";
/**
 * 고를 수 있는 원본 사진 한 장의 크기입니다. 휴대폰 원본은 5MB를 자주 넘으므로 넉넉히 받고, 올리기 전에 줄입니다(맛집 기록 사진 ·
 * 프로필 · 배경 사진이 같은 한도, 2026-12-11 사용자 결정). 서버는 줄인 뒤의 파일을 따로 봅니다(프로필 5MB, 기록 사진 전체 20MB).
 */
export const MAX_ORIGINAL_PHOTO_MB = 15;
const MAX_ORIGINAL_PHOTO_BYTES = MAX_ORIGINAL_PHOTO_MB * 1024 * 1024;
/** 고를 수 있는 사진 형식의 안내 이름입니다(형식 자체는 PHOTO_RULES.imageTypes). 기록 사진 · 프로필 · 배경 사진 안내가 같이 씁니다. */
export const IMAGE_TYPE_LABEL = "JPG, PNG, WebP";
const MAX_PHOTO_EDGE_PX = 960;
const JPEG_QUALITY = 0.8;

/** 고른 사진을 긴 변 960px 이하 JPEG data URL로 줄여 등록 요청과 입력 보관 크기를 줄입니다. */
export async function loadPhoto(file: File): Promise<string> {
  if (!PHOTO_RULES.imageTypes.includes(file.type)) throw new Error(`${IMAGE_TYPE_LABEL} 사진을 선택해 주세요.`);
  if (!isAllowedOriginalSize(file)) throw new Error(`사진 한 장은 ${MAX_ORIGINAL_PHOTO_MB}MB 이하로 선택해 주세요.`);
  const canvas = await drawShrunk(file, MAX_PHOTO_EDGE_PX);
  return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
}

export function isAllowedOriginalSize(file: File): boolean {
  return file.size <= MAX_ORIGINAL_PHOTO_BYTES;
}

/**
 * 프로필 사진·배경 사진을 올리기 전에 긴 변 maxEdge 이하 JPEG 파일로 줄입니다(services/profile 업로드).
 * 사진은 서버 DB에 그대로 저장되고 볼 때마다 내려받으므로, 휴대폰 원본(수 MB)을 그대로 올리면 화면이 느려집니다.
 * 이미 작은 JPEG이면 원본을 그대로 쓰고, 줄이지 못하면(오래된 브라우저 등) 원본을 올립니다(서버가 5MB 한도를 다시 확인).
 */
export async function shrinkImageFile(file: File, maxEdge: number): Promise<File> {
  try {
    const canvas = await drawShrunk(file, maxEdge);
    const isSmallJpeg = file.type === "image/jpeg" && canvas.dataset.scaled !== "true";
    if (isSmallJpeg) return file;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** 긴 변이 maxEdge를 넘으면 줄여 캔버스에 그립니다. 줄였는지는 canvas.dataset.scaled로 알립니다. */
async function drawShrunk(file: File, maxEdge: number): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.dataset.scaled = String(scale < 1);
  const context = canvas.getContext("2d");
  if (!context) {
    image.close();
    throw new Error("사진을 처리할 수 없어요.");
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas;
}
