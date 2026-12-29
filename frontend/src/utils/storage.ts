/**
 * 브라우저 저장소(sessionStorage·localStorage)의 키와 안전한 읽기·쓰기입니다.
 * 사생활 보호 모드·저장 공간 부족·차단된 사이트 데이터에서는 저장소 접근 자체가 예외를 던지므로,
 * 화면은 저장소를 직접 부르지 않고 이 함수를 씁니다. 실패하면 읽기는 null, 쓰기는 false입니다.
 */

/**
 * 앱 전체 저장소 키입니다. 키는 `matdagong.<영역>.<이름>` 형식이고 이름은 소문자·하이픈(kebab)으로 씁니다.
 * 출시 전이라 옛 키를 읽어 주는 호환 코드는 두지 않습니다(키를 바꾸면 그 값은 새로 시작).
 */
export const STORAGE_KEYS = {
  /** session: 로그인 토큰과 만료 시각(ms) */
  accessToken: "matdagong.auth.access-token",
  tokenExpiry: "matdagong.auth.expires-at",
  /** session: 로그인(PKCE) 진행 중 값과 로그인 뒤 돌아갈 주소 */
  oauthState: "matdagong.auth.oauth-state",
  pkceVerifier: "matdagong.auth.pkce-verifier",
  returnHash: "matdagong.auth.return-hash",
  /** local: 가입 전 서비스 소개를 보거나 건너뛰었는지. 가입 완료 여부는 서버 응답으로 판단합니다. */
  onboardingCompleted: "matdagong.onboarding.completed",
  /**
   * local: 이 기기에서 맛다공에 로그인한 적이 있는지(app/signIn이 로그인 때 쓰고 로그아웃 때 지움). 있으면 공유 링크로 와도
   * 둘러보기 대신 바로 로그인으로 보냅니다(공통 로그인 세션이 남아 있으면 화면 없이 돌아오므로). main.tsx가 읽습니다.
   */
  signedInBefore: "matdagong.auth.signed-in-before",
  /** session: 다른 화면이 기록 화면을 열면서 넘기는 일회성 장소 값 */
  quickPlaceHandoff: "matdagong.quick-place.selected-place",
  placeDetailHandoff: "matdagong.place-detail.record-place",
  /** session: 내 지도 장소 검색 · 발견 검색 끝에서 고른, 맛다공에 아직 없는 카카오 가게(상세로 열기, useKakaoResultOpener) */
  kakaoPlaceDetail: "matdagong.place-detail.kakao-place",
  /** session: 로그인 만료 때 보관한 기록 입력과 남은 공간 확인용 값 */
  registerDraft: "matdagong.register.form-draft",
  registerDraftProbe: "matdagong.register.form-draft.probe",
  /** session: 로그인 만료 때 보관한 프로필 편집 입력(사진 제외) */
  profileEditDraft: "matdagong.profile-edit.form-draft",
  /** session: 발견 화면의 조건·정렬 */
  discoverState: "matdagong.discover.state",
  /** session: 화면 이동 뒤 복원할 지도 중심·배율 */
  mapCamera: "matdagong.map.camera",
  /** session: 맛집 상세에서 돌아올 때 복원할 지도 카드 선택 */
  mapReturn: "matdagong.map.return",
  /** session: 화면 파일을 못 받아 새로 고친 시각(ms). 새로 고침이 되풀이되지 않게 봅니다(main.tsx). */
  chunkReloadedAt: "matdagong.app.chunk-reloaded-at",
} as const;

/** 로그인 만료 때 보관한 입력(기록하기 services/registerDraft · 프로필 편집 services/profileEditDraft)을 되살리는 기한입니다. 지나면 버립니다. */
export const FORM_DRAFT_TTL_MS = 6 * 60 * 60 * 1000;

/** local: 계정별 첫 소개·가입 완료 표시 */
export function onboardingCompletedKey(accountId?: string | null): string {
  return accountId ? `${STORAGE_KEYS.onboardingCompleted}:${accountId}` : STORAGE_KEYS.onboardingCompleted;
}

/** session은 탭을 닫으면 지워지는 값, local은 브라우저에 남는 값입니다. */
type StorageArea = "session" | "local";

function storageOf(area: StorageArea): Storage {
  return area === "session" ? window.sessionStorage : window.localStorage;
}

export function readStorage(key: string, area: StorageArea): string | null {
  try {
    return storageOf(area).getItem(key);
  } catch {
    return null;
  }
}

/** 저장했으면 true, 저장소를 쓸 수 없거나 공간이 부족하면 false입니다. */
export function writeStorage(key: string, value: string, area: StorageArea): boolean {
  try {
    storageOf(area).setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStorage(key: string, area: StorageArea): void {
  try {
    storageOf(area).removeItem(key);
  } catch {
    // 저장소를 쓸 수 없어도 화면 동작은 이어갑니다.
  }
}

/** JSON으로 저장한 값을 읽습니다. 없거나 깨진 값은 null입니다. 결과는 unknown이므로 쓰는 쪽에서 모양을 확인합니다. */
export function readStorageJson(key: string, area: StorageArea): unknown {
  const raw = readStorage(key, area);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function writeStorageJson(key: string, value: unknown, area: StorageArea): boolean {
  let raw: string;
  try {
    raw = JSON.stringify(value);
  } catch {
    return false;
  }
  return writeStorage(key, raw, area);
}

/** 저장했던 값이 객체 모양인지 확인합니다. 그 뒤 필드마다 모양을 다시 확인해 씁니다. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** 저장했던 값이 지도에서 고를 수 있는 카카오 장소인지(ID·이름·좌표가 있는지) 확인합니다. */
export function isKakaoPlace(value: unknown): value is KakaoPlaceResult {
  return isRecord(value) && !!value.id && !!value.place_name && !!value.x && !!value.y;
}

/** 저장했던 값에서 문자열 항목만 골라 목록으로 돌려줍니다. 배열이 아니면 빈 목록입니다. */
export function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}
