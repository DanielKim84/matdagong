import Icon from "./Icon";

/**
 * 내 기록의 공개 범위 알약입니다. 앱 뱃지 색 표(docs/ui/current-design.md)대로 공개는 스카이 + 지구, 나만 보기는 회색 + 자물쇠이고,
 * 크기는 카드 안 알약 표준(26px, ui.css "카드 안 알약")입니다. 기록 달력·맛객 추천 맛집(내 기록) 카드의 4줄이 함께 씁니다.
 * 내 기록 목록은 같은 색의 고르기 칩(CollectionsScreen의 공개 범위 SelectChip)이라 그 자리에서 바로 바꿀 수 있습니다.
 */
export default function VisibilityPill({ isPublic }: { isPublic: boolean }) {
  return (
    <span className={`r-visibility-pill ${isPublic ? "is-public" : "is-private"}`}>
      <Icon name={isPublic ? "globe" : "lock"} />
      {isPublic ? "공개" : "나만 보기"}
    </span>
  );
}
