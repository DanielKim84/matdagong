/** 프로필·사진 저장 API입니다. 가입과 프로필 편집이 같은 저장 흐름을 사용합니다. */
import type { ActivityScope, MyProfile, ProfileChanges } from "../models/community";
import { errorMessage } from "../utils/errorMessage";
import { communityRequest as request } from "./communityRequest";
import { shrinkImageFile } from "./photos";

/** 닉네임을 쓸 수 있는지 미리 묻습니다(지금 내 닉네임은 쓸 수 있음). 응답은 커뮤니티 모듈 ProfileModels.NicknameAvailability입니다. */
export async function checkNicknameAvailable(
  accessToken: string,
  nickname: string,
  signal?: AbortSignal,
): Promise<boolean> {
  const response = await request<{ available: boolean }>(
    `/users/me/profile/nickname-availability?nickname=${encodeURIComponent(nickname)}`,
    accessToken,
    { signal },
  );
  return response.available;
}

/** 내 프로필을 받습니다. 아직 없으면(가입 직후) 서버가 이 닉네임으로 만들어 돌려줍니다(POST라 "없으면 만들기"). */
export function ensureMyProfile(accessToken: string, nickname: string): Promise<MyProfile> {
  return request("/users/me/profile", accessToken, {
    method: "POST",
    body: JSON.stringify({ nickname }),
  });
}

export function updateMyProfile(
  accessToken: string,
  profile: {
    nickname: string;
    intro: string;
    profileTags: string[];
    excludedTags: string[];
    activityScope: ActivityScope;
    activityRegions: string[];
  },
): Promise<MyProfile> {
  return request("/users/me/profile", accessToken, {
    method: "PUT",
    body: JSON.stringify(profile),
  });
}

/**
 * 올리기 전 줄이는 크기(긴 변 px). 프로필 사진은 가장 크게 보여도 프로필 화면의 큰 원(약 100px)이라 고해상도 화면까지 넉넉히 512,
 * 배경 사진은 앱 너비(최대 약 480px)의 큰 미리보기·넘겨 보기라 1440입니다.
 */
const AVATAR_EDGE_PX = 512;
const COVER_EDGE_PX = 1440;

/**
 * 프로필 사진 한 장을 교체하고 새 사진 주소를 돌려줍니다(프로필 편집 저장, 가입 1단계에서 고른 사진). 사진마다 번호가 있어
 * 바꾸면 주소도 바뀝니다(커뮤니티 모듈 ProfileImageService.saveAvatar).
 */
export async function uploadProfileImage(accessToken: string, file: File): Promise<string> {
  const form = new FormData();
  form.append("file", await shrinkImageFile(file, AVATAR_EDGE_PX));
  const saved = await request<{ profileImgUrl: string }>("/users/me/profile/avatar", accessToken, {
    method: "PUT",
    body: form,
    errorMessage: "프로필 이미지를 저장하지 못했어요.",
  });
  return saved.profileImgUrl;
}

/** 배경 사진 여러 장을 기존 갤러리에 추가하고, 저장된 배경 사진 주소 목록을 돌려줍니다. */
async function uploadProfileCovers(accessToken: string, files: File[]): Promise<string[]> {
  const form = new FormData();
  const shrunk = await Promise.all(files.map((file) => shrinkImageFile(file, COVER_EDGE_PX)));
  shrunk.forEach((file) => form.append("files", file));
  return request<string[]>("/users/me/profile/covers", accessToken, {
    method: "POST",
    body: form,
    errorMessage: "배경 사진을 저장하지 못했어요.",
  });
}

/**
 * 가입할 때 카카오·네이버 프로필 사진을 맛객 프로필 사진으로 가져옵니다. 커뮤니티 모듈이 그 주소에서 내려받아 저장하고,
 * 이미 프로필 사진이 있으면 그대로 둡니다(UserProfileController.importSocialAvatar).
 */
export async function importSocialAvatar(accessToken: string, imageUrl: string): Promise<void> {
  await request<void>("/users/me/profile/avatar/social", accessToken, {
    method: "PUT",
    body: JSON.stringify({ imageUrl }),
    errorMessage: "프로필 사진을 가져오지 못했어요.",
  });
}

async function removeProfileAvatar(accessToken: string): Promise<void> {
  await request<void>("/users/me/profile/avatar", accessToken, {
    method: "DELETE",
    errorMessage: "프로필 사진을 지우지 못했어요.",
  });
}

async function removeProfileCoverPhoto(accessToken: string, photoId: string): Promise<void> {
  await request<void>(`/users/me/profile/covers/${encodeURIComponent(photoId)}`, accessToken, {
    method: "DELETE",
    errorMessage: "배경 사진을 지우지 못했어요.",
  });
}

/**
 * 프로필 글·태그는 저장했지만 뒤의 사진 단계(프로필 사진·배경 사진)에서 실패했을 때 던집니다. message는 실패한 단계의 문구입니다.
 * 화면은 이 오류면 "일부만 저장했어요"로 안내합니다(useProfileForm). 사진 단계는 다시 저장해도 안전합니다(이미 지운 배경 사진 삭제도 성공, ProfileCoverService.removeCover).
 */
export class ProfilePartlySavedError extends Error {}

/**
 * 프로필 설정 화면의 변경 내용을 순서대로 저장하고, 화면 상태에 바로 쓸 프로필을 돌려줍니다.
 * 사진 업로드 응답에는 프로필 전체가 없으므로 서버가 돌려준 새 사진 주소로 바꿔 끼웁니다(프로필 사진 · 배경 사진 모두 사진마다
 * 번호가 있는 주소, 커뮤니티 모듈 ProfileMediaUrls).
 * 첫 단계(글·태그) 뒤에서 실패하면 ProfilePartlySavedError를 던집니다. 어느 단계에서 실패하든 서버 값은 부른 쪽이 다시 받아 맞춥니다(useCommunity.saveProfile).
 */
export async function saveMyProfile(accessToken: string, changes: ProfileChanges): Promise<MyProfile> {
  const savedProfile = await updateMyProfile(accessToken, {
    nickname: changes.nickname,
    intro: changes.intro,
    profileTags: changes.profileTags,
    excludedTags: changes.excludedTags,
    activityScope: changes.activityScope,
    activityRegions: changes.activityRegions,
  });
  let savedCoverUrls: string[] | undefined;
  let savedAvatarUrl: string | undefined;
  try {
    if (changes.avatarFile) savedAvatarUrl = await uploadProfileImage(accessToken, changes.avatarFile);
    else if (changes.shouldRemoveAvatar) await removeProfileAvatar(accessToken);
    // 지울 배경 사진은 한 장씩 기다리지 않고 함께 보냅니다(원격 DB라 한 장마다 기다리면 느림).
    await Promise.all(changes.removedCoverPhotoIds.map((photoId) => removeProfileCoverPhoto(accessToken, photoId)));
    savedCoverUrls = changes.coverFiles?.length
      ? await uploadProfileCovers(accessToken, changes.coverFiles)
      : undefined;
  } catch (cause) {
    throw new ProfilePartlySavedError(errorMessage(cause, "사진을 저장하지 못했어요."), { cause });
  }
  const remainingCoverUrls = savedProfile.profileCoverUrls.filter(
    (url) => !changes.removedCoverPhotoIds.some((photoId) => url.includes(`/covers/${photoId}`)),
  );
  const updatedCoverUrls = savedCoverUrls ?? remainingCoverUrls;
  return {
    ...savedProfile,
    profileImgUrl: changes.shouldRemoveAvatar ? null : (savedAvatarUrl ?? savedProfile.profileImgUrl),
    profileCoverUrls: updatedCoverUrls,
  };
}
