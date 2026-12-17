import { MAX_ORIGINAL_PHOTO_MB, isAllowedOriginalSize } from "../services/photos";
import { PHOTO_RULES, PROFILE_RULES } from "../models/appRules";

/** 프로필 사진·배경 파일 검사(가입 화면·프로필 편집)와 배경 사진 주소의 id 읽기입니다. */

// 형식(JPG·PNG·WEBP), 배경 사진 10장은 커뮤니티 모듈(common ImageFiles, ProfileImageService, ProfileCoverService)과
// DB 형식 CHECK가 같은 값으로 다시 확인합니다. 함께 바꿉니다. 고르는 원본은 15MB까지 받고(services/photos MAX_ORIGINAL_PHOTO_MB)
// 올리기 전에 줄이며, 줄인 파일은 서버가 한 장 5MB로 다시 봅니다(ProfileImageService.MAX_IMAGE_MEGABYTES).
export const IMAGE_ACCEPT = PHOTO_RULES.imageTypes.join(",");
export const MAX_COVER_COUNT = PROFILE_RULES.coverPhotosMax;

/** 안내 문구는 이 값을 써서 한도를 바꿀 때 문구가 따로 남지 않게 합니다. */
export const MAX_IMAGE_SIZE_LABEL = `${MAX_ORIGINAL_PHOTO_MB}MB`;
// 배경 사진 주소 형식(/media/profiles/<계정>/covers/<사진 ID>)은 커뮤니티 모듈 ProfileMediaUrls가 만듭니다. 함께 바꿉니다.
const COVER_PHOTO_ID_PATTERN = /\/covers\/([0-9a-f-]{36})(?:$|[?#])/i;

export const DEFAULT_COVER_URL = "/assets/content/covers/profile-cover.jpg";

export function isAllowedImageType(file: File): boolean {
  return PHOTO_RULES.imageTypes.includes(file.type);
}

export function isAllowedImageSize(file: File): boolean {
  return isAllowedOriginalSize(file);
}

/** 서버 배경 사진 주소(/media/profiles/<계정>/covers/<id>)에서 사진 id를 꺼냅니다. 형식이 다르면 undefined입니다. */
export function coverPhotoId(url: string): string | undefined {
  return url.match(COVER_PHOTO_ID_PATTERN)?.[1];
}
