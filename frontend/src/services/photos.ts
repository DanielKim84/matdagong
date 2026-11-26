const ACCEPTED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const MAX_PHOTO_EDGE_PX = 960;
const JPEG_QUALITY = 0.8;

/** 고른 사진을 긴 변 960px 이하 JPEG data URL로 줄여 등록 요청과 입력 보관 크기를 줄입니다. */
export async function loadPhoto(file: File): Promise<string> {
  if (!ACCEPTED_PHOTO_TYPES.includes(file.type)) throw new Error("JPG, PNG, WebP 사진을 선택해 주세요.");
  if (file.size > MAX_PHOTO_BYTES) throw new Error("사진 한 장은 15MB 이하로 선택해 주세요.");
  const canvas = await drawShrunk(file, MAX_PHOTO_EDGE_PX);
  return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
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
