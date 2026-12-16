/**
 * 로그인 없이 보기의 가입 안내 띠와 가입 안내 시트입니다(2026-12-16 사용자 승인 시안: 맛집 상세 · 맛객 프로필 아래 띠, 하트 · 구독 ·
 * 신고를 누르면 시트). 둘러보기(app/GuestApp) 안에서만 그립니다.
 */
import { createPortal } from "react-dom";
import { useGuest } from "../app/guestAccess";
import { withObjectParticle } from "../utils/format";
import MascotArt from "./MascotArt";
import Sheet from "./Sheet";

/** 띠·시트 마스코트 자세(components/MascotArt 그림판 번호): 띠는 인사하는 1번, 시트는 하트를 든 4번입니다. */
const BAND_POSE = 1;
const SHEET_POSE = 4;

/**
 * 화면 아래에 뜨는 가입 안내 띠입니다. 맛집 상세는 바로가기 · 길찾기 줄 위에, 맛객 프로필은 맨 아래에 붙습니다(위치는 place.css ·
 * tasters.css). 제목은 맛객 닉네임(name)과 "의 추천이에요"(tail)로 나눠, 긴 닉네임이면 이름 쪽만 한 줄에서 …로 줄이고 뒷말은 남깁니다.
 * 안내는 두 줄까지 두고 넘치면 …로 줄입니다.
 */
export function GuestJoinBand({
  name,
  tail,
  message,
  className = "",
}: {
  name: string;
  tail: string;
  message: string;
  className?: string;
}) {
  const guest = useGuest();
  if (!guest) return null;
  return (
    <aside className={`r-guest-band ${className}`} aria-label="맛다공 가입 안내">
      <MascotArt pose={BAND_POSE} className="r-guest-band__art" />
      <p className="r-guest-band__copy">
        <b>
          <span className="r-guest-band__name">{name}</span>
          <span className="r-guest-band__tail">{tail}</span>
        </b>
        <span>{message}</span>
      </p>
      <button type="button" className="r-button r-button--primary r-guest-band__join" onClick={guest.openJoin}>
        가입하기
      </button>
    </aside>
  );
}

/**
 * 가입 안내 시트입니다. "가입하고 시작하기"는 지금 보던 주소를 기억하고 공통 로그인으로 보내, 가입을 마치면 그 화면으로
 * 돌아옵니다(app/signIn rememberReturnHash · readReturnHash). "계속 둘러보기"는 시트만 닫습니다.
 */
export function GuestJoinSheet({
  tasterName,
  onJoin,
  onClose,
}: {
  /** 지금 보는 맛객(맛집 상세는 첫 추천 맛객) 닉네임. 없으면 "맛객"이라고만 씁니다. */
  tasterName?: string;
  onJoin: () => void;
  onClose: () => void;
}) {
  return createPortal(
    <Sheet title="맛다공에 가입하고 이어서 보세요" onClose={onClose} className="r-join-sheet" header={<span />}>
      <MascotArt pose={SHEET_POSE} className="r-join-sheet__art" />
      <h2 className="r-join-sheet__title">맛다공에 가입하고 이어서 보세요</h2>
      <p className="r-join-sheet__lead">
        가입하면 맛집을 하트로 저장하고
        <br />
        {withObjectParticle(tasterName ?? "맛객")} 구독할 수 있어요.
        <br />
        가입이 끝나면 보던 화면으로 돌아와요.
      </p>
      <div className="r-join-sheet__actions">
        <button type="button" className="r-button r-button--primary r-button--block" onClick={onJoin}>
          가입하고 시작하기
        </button>
        <button type="button" className="r-button r-button--secondary r-button--block" onClick={onClose}>
          계속 둘러보기
        </button>
      </div>
    </Sheet>,
    document.body,
  );
}
