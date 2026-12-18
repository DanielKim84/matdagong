import { useRef, useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go, useRoute } from "../../app/navigation";
import { GuestJoinBand } from "../../components/GuestJoin";
import Icon from "../../components/Icon";
import MoreText from "../../components/MoreText";
import { EmptyState, SectionHead, Skeleton, TopBar } from "../../components/ui";
import TasterAvatar from "../../components/TasterAvatar";
import { useScrolledPast } from "../../hooks/useScrolledPast";
import { incomingTotalOf } from "../../models/community";
import { isCafeCategory, type Taster } from "../../models/place";
import { hasSettledTrust } from "../../models/trust";
import { formatNumber } from "../../utils/format";
import { shareTasterWithNotice } from "../../utils/placeLinks";
import ProfileActionBar from "./ProfileActionBar";
import ProfileCoverGallery from "./ProfileCoverGallery";
import SubscriptionPlan from "./SubscriptionPlan";
import TasteGroups from "./TasteGroups";
import TasterRecords from "./TasterRecords";
import TasterRecordsScreen from "./TasterRecordsScreen";
import TasterReportButton from "./TasterReportButton";
import { useTasterPlaces } from "./useTasterPlaces";
import {
  activityLabel,
  coversOf,
  focusLabel,
  introOf,
  recordsOf,
  tagsOf,
  tasterFromProfile,
  tasterKindOf,
  tasterLoadState,
} from "./tasterData";

/**
 * 맛객 프로필(#profile/<accountId>, 보드 01-03·08-03·08-04): 둥글게 깎인 배경 사진 위 큰 얼굴 · 이름 · 소개,
 * 구독하기 버튼, 신뢰·취향·구독자 한 줄, 활동 지역·주요 분야 상자, 추천 맛집(가로 사진 칸, 제목 줄의 ›로 전체 목록 TasterRecordsScreen), 취향 태그(묶음별 태그) 순서입니다.
 */
export default function TasterProfileScreen() {
  const app = useAppData();
  const route = useRoute();
  const isOwn = app.isMyTasterId(route.id);
  const myself =
    isOwn && app.myProfile
      ? tasterFromProfile(app.myProfile, app.nickname, incomingTotalOf(app.incomingSubscriptions))
      : undefined;
  const found = app.tasterById.get(route.id);
  // 내 프로필은 맛객 목록에 없을 수 있어 내 프로필 정보로 채웁니다.
  const taster =
    found && myself
      ? { ...myself, ...found, subscriberCount: found.subscriberCount ?? myself.subscriberCount }
      : (found ?? myself);

  if (!taster) {
    const loadState = tasterLoadState(app, false);
    return (
      <main className="r-screen">
        <TopBar title="맛객 프로필" fallback="tasters" />
        {loadState.kind === "loading" ? (
          <EmptyState tone="loading" title="맛객 정보를 불러오고 있어요…" />
        ) : loadState.kind === "failed" ? (
          <EmptyState
            tone="error"
            title="맛객 정보를 불러오지 못했어요"
            message={loadState.message}
            action={{ label: "다시 불러오기", onClick: loadState.retry }}
          />
        ) : (
          <EmptyState
            icon="user"
            title="맛객 정보를 찾을 수 없어요"
            message="공개한 기록이 없거나 탈퇴한 맛객일 수 있어요."
            action={{ label: "맛객 찾기로 가기", onClick: () => go("tasters") }}
          />
        )}
      </main>
    );
  }
  return <Profile key={taster.tasterId} taster={taster} isOwn={isOwn} />;
}

function Profile({ taster, isOwn }: { taster: Taster; isOwn: boolean }) {
  const app = useAppData();
  const coverRef = useRef<HTMLDivElement>(null);
  const [isRecordsOpen, setIsRecordsOpen] = useState(false);
  // 배경 사진이 화면 위로 지나가면 위쪽 바에 맛객 이름을 보여 줍니다.
  const isScrolled = useScrolledPast(coverRef);

  // 내 프로필은 비공개 기록까지(이미 받은 내 기록), 다른 맛객은 그 맛객의 공개 기록만 서버에서 받아 보여 줍니다.
  const tasterPlaces = useTasterPlaces(app.accessToken, isOwn ? null : taster.tasterId);
  const records = isOwn
    ? recordsOf(app.myRecords, app.isMyTasterId)
    : recordsOf(app.preparePlaces(tasterPlaces.places), (id) => id === taster.tasterId);
  const isRecordsLoading = !isOwn && tasterPlaces.status === "loading";
  const isRecordsFailed = !isOwn && tasterPlaces.status === "failed";
  const subscription = app.subscriptions.find((item) => item.targetAccountId === taster.tasterId);
  const area = activityLabel(taster);
  // 주요 분야는 맛객이 고른 값이 아니라 공개 기록의 가게 분류로 정합니다(내 프로필도 비공개 기록은 빼고, 맛객 탭 거르기와 같은 기준).
  const publicRecords = records.filter(({ entry }) => entry.visibility !== "PRIVATE");
  const focus = focusLabel(
    tasterKindOf(publicRecords.filter(({ place }) => isCafeCategory(place.category)).length, publicRecords.length),
  );

  return (
    <main className="r-screen r-tasters-profile" data-scrolled={isScrolled}>
      <TopBar
        title={taster.tasterName}
        fallback="tasters"
        right={
          <button
            type="button"
            className="r-icon-button"
            onClick={() => void shareTasterWithNotice(taster, app.actions.notify)}
            aria-label="프로필 공유"
          >
            <Icon name="share" />
          </button>
        }
      />
      <ProfileCoverGallery covers={coversOf(taster)} ref={coverRef} />

      <div className="r-tasters-profile__body">
        <section className="r-tasters-hero" aria-label={`${taster.tasterName} 소개`}>
          <TasterAvatar taster={taster} className="r-tasters-avatar r-tasters-avatar--hero" />
          <h1 className="r-display">{taster.tasterName}</h1>
          {/* 소개는 한 칸뿐이라 보드처럼 아래 "소개" 칸에 한 번 더 두지 않고, 두 줄 넘으면 더 보기로 펼칩니다(2026-12-07). */}
          <MoreText text={introOf(taster)} className="r-tasters-hero__intro" />
          {/* 구독 중이면 내가 구독한 맛객 목록과 같은 상태 줄(유료 코랄 · 무료 회색 알약, 유료는 다음 연장 날짜) */}
          {subscription && <SubscriptionPlan subscription={subscription} className="r-tasters-hero__plan" />}
        </section>

        <ProfileActionBar taster={taster} isOwn={isOwn} />

        {/*
          보드의 "신뢰 92% | 취향 78% | 함께 …" 줄을 숫자 칸으로: 나와의 취향 · 신뢰(다른 맛객이고 값이 있을 때)와 구독자 수.
          아래 활동 지역 상자와 같은 흰 테두리 상자에 두고, 취향은 노랑 · 신뢰는 초록 숫자로 맛객 목록 칩(TasteScore)과 색 뜻을 맞춥니다(2026-12-10).
          목록(primaryScore)과 같은 기준으로, 취향 0%는 비교할 취향이 없다는 뜻이라 숨기고, 함께 다녀온 곳이 5곳이 안 돼 아직 흔들리는
          신뢰 %(hasSettledTrust가 아님)도 숨깁니다 — 목록은 "취향 9%"인데 프로필만 "신뢰 55%"로 달라 보이지 않게(2026-12-10).
        */}
        <dl className="r-tasters-stats">
          {!isOwn && !!taster.matchScore && (
            <div className="is-taste">
              <dd>{taster.matchScore}%</dd>
              <dt>나와 취향</dt>
            </div>
          )}
          {/* 입맛이 다른 편은 목록 칩(TasteScore)과 같이 % 대신 회색 "다름"으로 알립니다. */}
          {!isOwn &&
            hasSettledTrust(taster) &&
            (taster.trustLevel === "DIFFERENT" ? (
              <div className="is-different">
                <dd>다름</dd>
                <dt>입맛</dt>
              </div>
            ) : (
              <div className="is-trust">
                <dd>{taster.trustScore}%</dd>
                <dt>신뢰</dt>
              </div>
            ))}
          <div>
            <dd>{formatNumber(taster.subscriberCount)}</dd>
            <dt>구독자</dt>
          </div>
        </dl>

        <dl className="r-tasters-facts">
          <div>
            <dt>
              <Icon name="pin" filled />
              활동 지역
            </dt>
            <dd>{area ?? "정하지 않았어요"}</dd>
          </div>
          {/* 공개 기록이 없으면 분야를 알 수 없어 줄을 그리지 않습니다. */}
          {focus && (
            <div>
              <dt>
                <Icon name="tag" />
                주요 분야
              </dt>
              <dd>{focus}</dd>
            </div>
          )}
        </dl>

        <section className="r-tasters-section" aria-labelledby="taster-records-title">
          <SectionHead
            title={isRecordsLoading || isRecordsFailed ? "추천 맛집" : `추천 맛집 ${formatNumber(records.length)}곳`}
            titleId="taster-records-title"
          >
            {records.length > 0 && (
              <button
                type="button"
                className="r-tasters-section__more"
                aria-label="추천 맛집 전체 보기"
                onClick={() => setIsRecordsOpen(true)}
              >
                <Icon name="chevron" />
              </button>
            )}
          </SectionHead>
          {isRecordsLoading ? (
            <Skeleton shape="row" count={2} label="추천 맛집을 불러오고 있어요…" />
          ) : isRecordsFailed ? (
            <EmptyState
              tone="error"
              title="추천 맛집을 불러오지 못했어요"
              message={RETRY_LATER_MESSAGE}
              action={{ label: "다시 불러오기", onClick: tasterPlaces.retry }}
            />
          ) : (
            <TasterRecords records={records} isOwn={isOwn} />
          )}
        </section>

        <section className="r-tasters-section" aria-labelledby="taster-style-title">
          <SectionHead title="취향 태그" titleId="taster-style-title" />
          <TasteGroups tags={tagsOf(taster)} />
        </section>

        {!isOwn && (
          <TasterReportButton
            tasterId={taster.tasterId}
            tasterName={taster.tasterName}
            className="r-tasters-profile__report"
          />
        )}
      </div>
      {/* 로그인 없이 보기(공유 링크)일 때만 맨 아래에 가입 안내 띠를 띄웁니다(2026-12-16 시안, 로그인한 앱에서는 그리지 않음). */}
      <GuestJoinBand
        name={taster.tasterName}
        tail={isRecordsLoading || isRecordsFailed ? "의 추천 맛집" : `의 추천 맛집 ${formatNumber(records.length)}곳`}
        message="가입하면 구독하고 새 기록을 받아요"
        className="r-tasters-guest-band"
      />
      {isRecordsOpen && (
        <TasterRecordsScreen
          tasterName={taster.tasterName}
          records={records}
          isOwn={isOwn}
          onClose={() => setIsRecordsOpen(false)}
        />
      )}
    </main>
  );
}
