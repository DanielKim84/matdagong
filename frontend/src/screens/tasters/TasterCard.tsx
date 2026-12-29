import type { ReactNode } from "react";
import Icon from "../../components/Icon";
import TasteScore from "../../components/TasteScore";
import TasterAvatar from "../../components/TasterAvatar";
import type { Taster } from "../../models/place";
import type { BrowseSort } from "../../models/community";
import { formatNumber } from "../../utils/format";
import { activityLabel } from "./tasterData";

/**
 * 사람 목록 카드 하나(맛객 탭 줄 08-01·08-02, 내가 구독한 맛객 16-01, 나를 구독한 사람 16-02, 설정의 차단한 맛객이 함께 씀, 2026-12-03).
 * 한 사람을 어느 화면에서 봐도 같은 사람으로 보이도록 틀은 같고 마지막 줄만 화면마다 다릅니다. 장소 카드와 같은 134px이고
 * (ui.css 목록 카드), 글이 길면 줄을 바꾸지 않고 …로 줄입니다.
 * - 1줄: 닉네임(길면 …)과 늘 오른쪽 끝의 점수 하나(신뢰가 있으면 신뢰 초록, 없으면 취향 노랑 TasteScore). 신뢰는 이 사람을
 *   믿어도 되는지 알려 주는 핵심이라 닉네임과 한 줄에 두고, 닉네임 길이에 따라 위치가 흔들리지 않게 합니다.
 * - 2줄: 옅은 회색 "구독자 N명 · 기록 N곳". 맛객 정보를 받지 못한 사람(가려진 구독자 등)은 stats 없이 "아직 공개 기록이 없어요"
 *   (차단한 맛객 목록은 statsText로 차단한 날).
 * - 3줄: 활동 지역 알약(장소 카드 설명과 같은 .r-list-meta, 혼자 한 줄).
 * - 4줄: footer — 맛객 탭은 소개 한마디, 구독 관리는 구독 알약과 날짜.
 * sort를 주면 그 기준의 수(구독자순 · 기록순)만 코랄로 강조합니다. onClick이 없으면 누를 수 없는 카드(div)입니다.
 */
export default function TasterCard({
  taster,
  stats,
  statsText = "아직 공개 기록이 없어요",
  sort,
  isSubscribed = false,
  footer,
  onClick,
  label,
}: {
  taster: Taster;
  /** 서버가 준 구독자·공개 기록 수(TasterView). 없으면 "아직 공개 기록이 없어요" */
  stats?: { subscriberCount: number; recordCount: number } | null;
  sort?: BrowseSort;
  /** stats가 없을 때 2줄에 "아직 공개 기록이 없어요" 대신 둘 글(차단한 맛객 목록의 "N에 차단"). */
  statsText?: string;
  /** 내가 구독 중인 맛객인지. 구독자·기록 수 옆에 "구독 중" 표시를 붙입니다(맛객 탭 목록, 2026-12-28: 보드 적용 때 빠진 표시를 되살림). */
  isSubscribed?: boolean;
  footer: ReactNode;
  onClick?: () => void;
  /** 누를 수 있는 카드의 읽어 주기 이름(없으면 카드 글 전체) */
  label?: string;
}) {
  const area = activityLabel(taster);
  const content = (
    <>
      <TasterAvatar taster={taster} className="r-tasters-avatar" />
      <span className="r-tasters-row__copy">
        <span className="r-tasters-row__head">
          <b className="r-tasters-row__name">{taster.tasterName}</b>
          <TasteScore taster={taster} isCompact />
        </span>
        <small className="r-tasters-row__stats">
          {stats ? (
            <>
              <span className={sort === "SUBSCRIBERS" ? "is-on" : undefined}>
                구독자 {formatNumber(stats.subscriberCount)}명
              </span>
              {" · "}
              <span className={sort === "RECORDS" ? "is-on" : undefined}>기록 {formatNumber(stats.recordCount)}곳</span>
            </>
          ) : (
            statsText
          )}
          {isSubscribed && <em className="r-tag r-subscribed-tag">구독 중</em>}
        </small>
        {area && <small className="r-list-meta">{area}</small>}
        {footer}
      </span>
      {onClick && <Icon name="chevron" />}
    </>
  );
  return onClick ? (
    <button type="button" className="r-tasters-row" onClick={onClick} aria-label={label}>
      {content}
    </button>
  ) : (
    <div className="r-tasters-row">{content}</div>
  );
}
