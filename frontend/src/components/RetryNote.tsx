import Icon from "./Icon";

/**
 * 화면 한 부분만 불러오지 못했을 때 그 자리에 두는 한 줄 안내와 "다시 불러오기"입니다(회색 안내 상자 .r-info-note 모양).
 * 화면·목록 전체가 비는 실패는 EmptyState tone="error"를 쓰고, 이 부품은 나머지 화면은 그대로 보이는 곳에만 씁니다
 * (나 탭 수·기록 달력, 피드 스토리 줄, 맛객 프로필 구독 상태, 구독 시트의 유료 상품, 기록하기 1단계 근처 가게).
 */
export default function RetryNote({
  message,
  onRetry,
  className = "",
}: {
  message: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <p className={`r-info-note r-retry-note ${className}`} role="alert">
      <Icon name="alert" />
      <span>{message}</span>
      <button type="button" className="r-text-button" onClick={onRetry}>
        다시 불러오기
      </button>
    </p>
  );
}
