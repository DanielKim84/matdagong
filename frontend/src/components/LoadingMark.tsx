import MascotArt from "./MascotArt";

/** 불러오는 중 표시에 쓰는 캐릭터 칸(MascotArt의 pose)입니다. 그림을 바꾸려면 여기와 ui.css .r-loading-mark만 고칩니다. */
const LOADING_POSE = 9;

/**
 * 앱 공통 "불러오는 중" 표시입니다: 둥근 흰 배지 안에 웃는 캐릭터, 둘레에 코랄 고리가 돕니다(모양은 ui.css .r-loading-mark).
 * 불러오는 중 그림을 바꿀 때 이 부품 하나만 고치면 되도록, 글자만 띄우던 자리(빈 화면의 불러오는 중 EmptyState tone="loading",
 * 발견의 LoadingOverlay 등)가 모두 이 부품을 씁니다(2026-12-23 사용자 결정). 목록 자리의 뼈대(Skeleton)와 목록 끝 이어 받기(ListMore)는
 * 자리 표시라 따로입니다. 꾸밈 그림이라 화면 읽기 프로그램에는 읽히지 않으므로, 쓰는 쪽이 role="status"와 문구를 둡니다.
 */
export default function LoadingMark() {
  return (
    <span className="r-loading-mark" aria-hidden="true">
      <span className="r-loading-mark__ring" />
      <MascotArt pose={LOADING_POSE} className="r-loading-mark__mascot" />
    </span>
  );
}

/**
 * 화면 한가운데에 띄우는 불러오는 중 표시입니다. 화면을 아주 옅게 덮되 배치를 밀지 않고 누르기도 막지 않습니다. 이미 보여 주던 내용을
 * 새로 받는 일이 오래 걸릴 때 씁니다(발견 목록).
 */
export function LoadingOverlay({ label }: { label: string }) {
  return (
    <div className="r-loading-overlay" role="status" aria-label={label}>
      <LoadingMark />
    </div>
  );
}
