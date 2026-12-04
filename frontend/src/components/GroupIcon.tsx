import { isTasteTagGroup, type TasteTagGroup } from "../models/tasteTags";
import Icon, { type IconName } from "./Icon";

/**
 * 연한 색 원 색입니다. ui.css의 .r-group-icon--<tone>과 짝입니다. 취향 태그 분류 말고도 뜻마다 아이콘이 붙는 메뉴 줄 · 알림
 * (나 탭 바로 가기 · 설정 · 알림 수신 설정 · 포인트 지갑 칸 · 알림함)이 같은 원을 씁니다(2026-12-04). 그곳들은 같은 뜻이면 같은 색입니다:
 * 구독자 초록 · 기록 파랑 · 소식·포인트 노랑 · 구독한 맛객 청록 · 최근 본 곳 파랑 · 별로였던 곳 회청 · 프로필 코랄.
 */
// visited · shared는 내 지도 갈래 색(다녀온 곳 탠저린 · 내 기록 스카이)입니다.
export type GroupTone =
  | "amber"
  | "green"
  | "clay"
  | "blue"
  | "teal"
  | "brand"
  | "slate"
  | "neutral"
  | "visited"
  | "shared";
export type GroupLook = { icon: IconName; tone: GroupTone };

/**
 * 취향 태그 분류마다 하나로 정한 아이콘과 색입니다. 태그 고르기, 묶음별 태그(맛집 상세·맛객 프로필), 발견 필터,
 * 맛객 취향 탭이 모두 이 값을 써서 같은 분류는 어디서나 같은 모양으로 보입니다.
 */
const TAG_GROUP_LOOKS: Record<TasteTagGroup, GroupLook> = {
  CUISINE: { icon: "fork", tone: "amber" },
  TASTE: { icon: "sparkle", tone: "green" },
  CAFE: { icon: "coffee", tone: "clay" },
  TRAVEL: { icon: "car", tone: "blue" },
  MOOD: { icon: "view", tone: "teal" },
  OCCASION: { icon: "people", tone: "brand" },
  VISIT: { icon: "store", tone: "slate" },
};
/** 분류를 모르는 묶음("기타")의 모양입니다. */
const OTHER_LOOK: GroupLook = { icon: "sparkle", tone: "neutral" };

export function tagGroupLook(group: string): GroupLook {
  return isTasteTagGroup(group) ? TAG_GROUP_LOOKS[group] : OTHER_LOOK;
}

/** 묶음 머리의 연한 색 원 안 아이콘입니다. 글자 옆 장식이라 화면 읽기 프로그램에는 읽히지 않습니다. */
export default function GroupIcon({ look }: { look: GroupLook }) {
  return (
    <span className={`r-group-icon r-group-icon--${look.tone}`} aria-hidden="true">
      <Icon name={look.icon} />
    </span>
  );
}
