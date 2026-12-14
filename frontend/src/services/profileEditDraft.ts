/**
 * 프로필 편집에서 저장을 눌렀는데 로그인이 만료됐을 때 적던 글 · 고른 값을 탭 저장소(sessionStorage)에 잠시 보관합니다.
 * 다시 로그인해 프로필 편집으로 돌아오면 한 번 되살리고 지웁니다(기록하기의 services/registerDraft와 같은 흐름, 2026-12-11 사용자 결정).
 * 새로 고른 사진은 보관하지 않습니다(브라우저 저장 공간이 모자라 로그인 값을 못 쓸 수 있어서). 화면이 다시 고르라고 안내합니다.
 */
import type { ActivityScope } from "../models/community";
import { STORAGE_KEYS, isRecord, readStorageJson, removeStorage, stringList, writeStorageJson } from "../utils/storage";

const PROFILE_EDIT_DRAFT_KEY = STORAGE_KEYS.profileEditDraft;
// 오래된 입력이 뒤늦게 나타나지 않도록 보관 시간을 기록 입력과 같게 제한합니다.
const PROFILE_EDIT_DRAFT_TTL_MS = 6 * 60 * 60 * 1000;
const ACTIVITY_SCOPES: ActivityScope[] = ["LOCAL", "TRAVEL", "BOTH"];

type ProfileEditDraft = {
  nickname: string;
  intro: string;
  profileTags: string[];
  excludedTags: string[];
  activityScope: ActivityScope;
  activityRegions: string[];
};

export function saveProfileEditDraft(accountId: string, draft: ProfileEditDraft): void {
  writeStorageJson(PROFILE_EDIT_DRAFT_KEY, { ...draft, accountId, savedAt: Date.now() }, "session");
}

/** 같은 계정이 보관 시간 안에 남긴 입력이면 돌려주고, 어느 경우든 지웁니다(한 번만 되살림). */
export function takeProfileEditDraft(accountId: string): ProfileEditDraft | null {
  const stored = readStorageJson(PROFILE_EDIT_DRAFT_KEY, "session");
  removeStorage(PROFILE_EDIT_DRAFT_KEY, "session");
  if (!isRecord(stored) || stored.accountId !== accountId) return null;
  if (typeof stored.savedAt !== "number" || Date.now() - stored.savedAt > PROFILE_EDIT_DRAFT_TTL_MS) return null;
  if (typeof stored.nickname !== "string" || typeof stored.intro !== "string") return null;
  const scope = ACTIVITY_SCOPES.find((item) => item === stored.activityScope);
  if (!scope) return null;
  return {
    nickname: stored.nickname,
    intro: stored.intro,
    profileTags: stringList(stored.profileTags),
    excludedTags: stringList(stored.excludedTags),
    activityScope: scope,
    activityRegions: stringList(stored.activityRegions),
  };
}
