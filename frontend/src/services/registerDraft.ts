/**
 * 맛집 등록 화면에서 로그인이 만료됐을 때 작성 중이던 입력을 탭 저장소(sessionStorage)에 잠시 보관합니다.
 * 재로그인 뒤 등록 화면으로 돌아오면 한 번 복원하고 지웁니다.
 */
import { RECORD_RULES } from "../models/appRules";
import type { RecordVisibility } from "../models/place";
import { STORAGE_KEYS, readStorage, removeStorage, stringList, writeStorage } from "../utils/storage";

const REGISTER_DRAFT_KEY = STORAGE_KEYS.registerDraft;
// 2: 공개 범위를 서버 값(PUBLIC · PRIVATE)으로 보관합니다. 다른 판의 입력은 되살리지 않습니다.
const REGISTER_DRAFT_VERSION = 2;
// 오래된 입력이 뒤늦게 나타나지 않도록 보관 시간을 제한합니다.
const REGISTER_DRAFT_TTL_MS = 6 * 60 * 60 * 1000;
// 재로그인에 필요한 state/verifier/토큰을 쓸 공간을 남겨 두지 못하면 사진 없이 저장합니다.
const STORAGE_HEADROOM_PROBE_KEY = STORAGE_KEYS.registerDraftProbe;
const STORAGE_HEADROOM_BYTES = 16 * 1024;
// 복원할 때 받는 최대 개수입니다. 기록 화면과 같은 규칙입니다(shared/app-rules.json).
const MAX_RESTORED_MENUS = RECORD_RULES.menusMax;
const MAX_RESTORED_PHOTOS = RECORD_RULES.photosMax;

type RegisterDraftMenu = { name: string; price: string; photo?: string };

export type RegisterDraftForm = {
  /** 수정 중인 맛집 ID입니다. 새 등록이면 null입니다. */
  editPlaceId: string | null;
  selectedPlace: KakaoPlaceResult | null;
  name: string;
  address: string;
  coordinates: { latitude: number; longitude: number } | null;
  reason: string;
  menus: RegisterDraftMenu[];
  tags: string[];
  visitConditions: string[];
  visibility: RecordVisibility;
  photos: string[];
  visitedConfirmed: boolean;
};

type StoredRegisterDraft = RegisterDraftForm & {
  version: number;
  accountId: string | null;
  savedAt: number;
  photosOmitted: boolean;
};

type RestoredRegisterDraft = { form: RegisterDraftForm; hasOmittedPhotos: boolean };

type RegisterDraftSaveResult = "saved" | "saved-without-photos" | "failed";

/** 사용자가 이번에 새로 고른 사진은 data URL이고, 이미 저장된 사진은 /media/... 주소입니다. */
function isNewPhoto(source: string): boolean {
  return source.startsWith("data:");
}

export function clearRegisterDraft(): void {
  removeStorage(REGISTER_DRAFT_KEY, "session");
}

/**
 * 입력을 저장하고 남은 공간을 확인합니다. 저장하지 못했거나 여유 공간이 없으면 false를 돌려주어
 * 호출한 쪽(saveRegisterDraft)이 사진을 빼고 다시 저장하게 합니다.
 */
function writeWithHeadroom(value: string): boolean {
  if (!writeStorage(REGISTER_DRAFT_KEY, value, "session")) return false;
  const hasHeadroom = writeStorage(STORAGE_HEADROOM_PROBE_KEY, "x".repeat(STORAGE_HEADROOM_BYTES), "session");
  removeStorage(STORAGE_HEADROOM_PROBE_KEY, "session");
  return hasHeadroom;
}

/** 입력 내용을 저장합니다. 사진 때문에 저장 공간이 부족하면 새 사진만 빼고 다시 저장합니다. */
export function saveRegisterDraft(form: RegisterDraftForm, accountId: string | null): RegisterDraftSaveResult {
  const stored: StoredRegisterDraft = {
    ...form,
    version: REGISTER_DRAFT_VERSION,
    accountId,
    savedAt: Date.now(),
    photosOmitted: false,
  };
  if (writeWithHeadroom(JSON.stringify(stored))) return "saved";

  // QuotaExceededError 등으로 실패하면 큰 data URL 사진을 제외하고 다시 시도합니다.
  const photos = form.photos.filter((photo) => !isNewPhoto(photo));
  const menus = form.menus.map((menu) =>
    menu.photo && isNewPhoto(menu.photo) ? { name: menu.name, price: menu.price } : menu,
  );
  const photosOmitted =
    photos.length !== form.photos.length || menus.some((menu, index) => menu.photo !== form.menus[index]?.photo);
  clearRegisterDraft();
  if (writeWithHeadroom(JSON.stringify({ ...stored, photos, menus, photosOmitted }))) return "saved-without-photos";
  clearRegisterDraft();
  return "failed";
}

/**
 * 복원할 사진은 새로 고른 이미지 data URL과 이미 저장된 사진의 같은 출처 상대 경로(/media/..., 서버 PlaceMediaUrls)만 받습니다.
 */
function isRestorablePhoto(value: unknown): value is string {
  return (
    typeof value === "string" && (value.startsWith("data:image/") || (value.startsWith("/") && !value.startsWith("//")))
  );
}

function stringOrEmpty(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseSelectedPlace(value: unknown): KakaoPlaceResult | null {
  if (!value || typeof value !== "object") return null;
  const place = value as Partial<Record<keyof KakaoPlaceResult, unknown>>;
  if (
    typeof place.id !== "string" ||
    typeof place.place_name !== "string" ||
    typeof place.x !== "string" ||
    typeof place.y !== "string"
  )
    return null;
  return {
    id: place.id,
    place_name: place.place_name,
    category_name: stringOrEmpty(place.category_name),
    phone: stringOrEmpty(place.phone),
    address_name: stringOrEmpty(place.address_name),
    road_address_name: stringOrEmpty(place.road_address_name),
    x: place.x,
    y: place.y,
    place_url: stringOrEmpty(place.place_url),
  };
}

/**
 * 같은 계정, 같은 등록/수정 대상의 저장된 입력이 있으면 돌려줍니다.
 * 다른 계정이거나 오래되거나 손상된 값은 지우고, 대상만 다르면 그대로 둡니다.
 */
export function readRegisterDraft(accountId: string | null, editPlaceId: string | null): RestoredRegisterDraft | null {
  const raw = readStorage(REGISTER_DRAFT_KEY, "session");
  if (!raw) return null;

  let value: Partial<StoredRegisterDraft>;
  try {
    value = JSON.parse(raw) as Partial<StoredRegisterDraft>;
  } catch {
    clearRegisterDraft();
    return null;
  }
  if (
    !value ||
    typeof value !== "object" ||
    value.version !== REGISTER_DRAFT_VERSION ||
    typeof value.savedAt !== "number" ||
    Date.now() - value.savedAt > REGISTER_DRAFT_TTL_MS ||
    (value.accountId && accountId && value.accountId !== accountId)
  ) {
    clearRegisterDraft();
    return null;
  }
  if ((value.editPlaceId ?? null) !== editPlaceId) return null;

  const coordinates =
    value.coordinates && Number.isFinite(value.coordinates.latitude) && Number.isFinite(value.coordinates.longitude)
      ? { latitude: value.coordinates.latitude, longitude: value.coordinates.longitude }
      : null;
  const menus = Array.isArray(value.menus)
    ? value.menus
        .filter(
          (menu): menu is RegisterDraftMenu => !!menu && typeof menu === "object" && typeof menu.name === "string",
        )
        .slice(0, MAX_RESTORED_MENUS)
        .map((menu) => ({
          name: menu.name,
          price: stringOrEmpty(menu.price),
          ...(isRestorablePhoto(menu.photo) ? { photo: menu.photo } : {}),
        }))
    : [];

  return {
    hasOmittedPhotos: value.photosOmitted === true,
    form: {
      editPlaceId,
      selectedPlace: parseSelectedPlace(value.selectedPlace),
      name: stringOrEmpty(value.name),
      address: stringOrEmpty(value.address),
      coordinates,
      reason: stringOrEmpty(value.reason),
      menus: menus.length ? menus : [{ name: "", price: "" }],
      tags: stringList(value.tags),
      visitConditions: stringList(value.visitConditions),
      visibility: value.visibility === "PUBLIC" ? "PUBLIC" : "PRIVATE",
      photos: (Array.isArray(value.photos) ? value.photos.filter(isRestorablePhoto) : []).slice(0, MAX_RESTORED_PHOTOS),
      visitedConfirmed: value.visitedConfirmed === true,
    },
  };
}
