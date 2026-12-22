/**
 * 화면과 서버가 함께 지키는 고정 규칙입니다(저장소 루트 shared/app-rules.json). 서버는 같은 파일로 빌드 때 AppRules 상수를 만들므로
 * 화면 코드에 같은 숫자·목록을 따로 적지 않고 여기서 읽습니다. 관리자가 운영 중에 바꾸는 값(신고 기준·고를 수 있는 태그 수 등)은
 * 여기가 아니라 서버 공개 API로 받습니다(services/publicInfo).
 */
import rules from "../../../shared/app-rules.json";

export const PROFILE_RULES = rules.profile;
export const RECORD_RULES = rules.record;
export const TAG_RULES = rules.tag;
export const PHOTO_RULES = rules.photo;
export const PLACE_RULES = rules.place;
export const REGION_RULES = rules.region;
export const STORY_RULES = rules.story;
export const LIST_RULES = rules.list;
export const MODERATION_RULES = rules.moderation;
