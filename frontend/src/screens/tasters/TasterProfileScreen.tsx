import { useEffect, useMemo, useRef, useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go, useRoute } from "../../app/navigation";
import { GuestJoinBand } from "../../components/GuestJoin";
import Icon from "../../components/Icon";
import MoreText from "../../components/MoreText";
import RetryNote from "../../components/RetryNote";
import { EmptyState, SectionHead, Skeleton, TopBar } from "../../components/ui";
import TasterAvatar from "../../components/TasterAvatar";
import HashTag from "../../components/HashTag";
import { useScrolledPast } from "../../hooks/useScrolledPast";
import { useMyPlaceList } from "../../hooks/useMyPlaceList";
import type { MyPlaceQuery } from "../../services/places";
import { incomingTotalOf } from "../../models/community";
import type { Taster } from "../../models/place";
import { hasSettledTrust, TRUST_LEVEL_GUIDE } from "../../models/trust";
import { formatNumber, formatRelativeTime } from "../../utils/format";
import { shareTasterWithNotice } from "../../utils/placeLinks";
import ProfileActionBar from "./ProfileActionBar";
import ProfileCoverGallery from "./ProfileCoverGallery";
import SubscriptionPlan from "./SubscriptionPlan";
import TasteGroups from "./TasteGroups";
import TasterRecords from "./TasterRecords";
import TasterRecordsScreen from "./TasterRecordsScreen";
import TasterBlockButton from "./TasterBlockButton";
import TasterReportButton from "./TasterReportButton";
import TasterMapCard from "./TasterMapCard";
import { useTasterPlaces } from "./useTasterPlaces";
import { useTasterSubscription } from "./useTasterSubscription";
import {
  activityLabel,
  coversOf,
  focusLabel,
  introOf,
  myRecordsOf,
  tagsOf,
  tasterFromProfile,
  tasterRecordsOf,
} from "./tasterData";

type ProfileLoad = "loading" | "loaded" | "missing" | "failed";

/**
 * 맛객 프로필 주인을 서버에서 한 명 받습니다(로그인한 앱 GET /tasters/{id}, 둘러보기는 공개 주소, actions.loadTaster). 받은 값은 받아 둔
 * 프로필(tasterById)에 담겨 화면이 그것을 그립니다. 맛객 전체 명단에서 찾지 않으므로 "찾을 수 없어요"는 서버가 없다고(탈퇴·가려짐)
 * 할 때만 뜹니다(2026-12-18 점검 2번). 신뢰·구독자 수가 바뀌어 받아 둔 프로필을 다시 받게 되면(loadTaster가 새 함수) 다시 받습니다.
 */
function useProfileLoad(tasterId: string | null) {
  const { loadTaster } = useAppData().actions;
  const [state, setState] = useState<{ id: string; status: ProfileLoad } | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!tasterId) return;
    let active = true;
    setState((current) => (current?.id === tasterId ? current : { id: tasterId, status: "loading" }));
    loadTaster(tasterId)
      .then((taster) => {
        if (active) setState({ id: tasterId, status: taster ? "loaded" : "missing" });
      })
      .catch(() => {
        if (active)
          setState((current) =>
            current?.id === tasterId && current.status === "loaded" ? current : { id: tasterId, status: "failed" },
          );
      });
    return () => {
      active = false;
    };
  }, [tasterId, round, loadTaster]);

  return {
    status: state?.id === tasterId ? state.status : "loading",
    retry: () => setRound((value) => value + 1),
  };
}

/**
 * 맛객 프로필(#profile/<accountId>, 보드 01-03·08-03·08-04): 둥글게 깎인 배경 사진 위 큰 얼굴 · 이름 · 소개,
 * 구독하기 버튼, 신뢰·취향·구독자 한 줄, 활동 지역·주요 분야 상자, 추천 맛집(가로 사진 칸, 제목 줄의 ›로 전체 목록 TasterRecordsScreen), 취향 태그(묶음별 태그) 순서입니다.
 */
export default function TasterProfileScreen() {
  const app = useAppData();
  const route = useRoute();
  const isOwn = app.isMyTasterId(route.id);
  // 내 프로필도 서버에서 받아 분야(공개 기록으로 서버가 정함)를 맛객 탭과 같은 값으로 보여 줍니다.
  const accountId = isOwn ? (app.myProfile?.accountId ?? null) : route.id;
  const load = useProfileLoad(accountId);
  const myself =
    isOwn && app.myProfile
      ? tasterFromProfile(app.myProfile, app.nickname, incomingTotalOf(app.incomingSubscriptions))
      : undefined;
  const found = accountId ? app.tasterById.get(accountId) : undefined;
  // 내 프로필은 맛객 정보를 받기 전에도 내 프로필 정보로 채웁니다.
  const taster =
    found && myself
      ? { ...myself, ...found, subscriberCount: found.subscriberCount ?? myself.subscriberCount }
      : (found ?? myself);

  if (!taster) {
    // 내 프로필인데 앱을 열 때 내 정보를 못 받았으면(accountId를 몰라 맛객 정보도 묻지 못함) 커뮤니티 정보 상태로 실패를 알리고 다시 받습니다.
    const isMineMissing = isOwn && !app.myProfile;
    const status = isMineMissing ? (app.communityStatus === "failed" ? "failed" : "loading") : load.status;
    const retry = isMineMissing ? () => void app.actions.refreshCommunity().catch(() => undefined) : load.retry;
    return (
      <main className="r-screen">
        <TopBar title="맛객 프로필" fallback="tasters" />
        {status === "loading" || status === "loaded" ? (
          <EmptyState tone="loading" title="맛객 정보를 불러오고 있어요…" />
        ) : status === "failed" ? (
          <EmptyState
            tone="error"
            title="맛객 정보를 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{ label: "다시 불러오기", onClick: retry }}
          />
        ) : (
          <EmptyState
            icon="user"
            title="맛객 정보를 찾을 수 없어요"
            message="탈퇴했거나 신고가 쌓여 잠시 가려진 맛객, 또는 내가 차단한 맛객일 수 있어요."
            action={{ label: "맛객 둘러보기", onClick: () => go("tasters") }}
          />
        )}
      </main>
    );
  }
  return <Profile key={taster.tasterId} taster={taster} isOwn={isOwn} />;
}

/** 내 프로필 추천 맛집: 내 기록(나만 보기 포함) 목록입니다. */
const MY_RECORDS_QUERY: MyPlaceQuery = { kind: "RECORD" };

function Profile({ taster, isOwn }: { taster: Taster; isOwn: boolean }) {
  const app = useAppData();
  const coverRef = useRef<HTMLDivElement>(null);
  const [isRecordsOpen, setIsRecordsOpen] = useState(false);
  // 배경 사진이 화면 위로 지나가면 위쪽 바에 맛객 이름을 보여 줍니다.
  const isScrolled = useScrolledPast(coverRef);

  // 다른 맛객은 그 맛객 공개 기록을, 내 프로필은 내 기록(나만 보기 포함)을 서버에서 20곳씩 이어 받습니다.
  const tasterPlaces = useTasterPlaces(app.accessToken, isOwn ? null : taster.tasterId);
  const myRecords = useMyPlaceList(isOwn ? MY_RECORDS_QUERY : null);
  const myRecordItems = myRecords.items;
  const records = useMemo(
    () => (isOwn ? myRecordsOf(myRecordItems.map((item) => item.place)) : tasterRecordsOf(tasterPlaces.places)),
    [isOwn, myRecordItems, tasterPlaces.places],
  );
  const list = isOwn ? myRecords : tasterPlaces;
  // "추천 맛집 N곳"은 받은 묶음 수가 아니라 전체 수입니다: 다른 맛객은 프로필의 공개 기록 수(서버 TasterView.recordCount), 나는
  // 내 기록 목록 첫 묶음의 전체 수입니다.
  const recordCount = isOwn
    ? (myRecords.first?.totalCount ?? records.length)
    : (taster.publicRecordCount ?? records.length);
  // 목록은 서버가 최신순으로 주므로 첫 줄이 가장 나중 기록입니다.
  const latestRecorded = formatRelativeTime(records[0]?.entry.recordedAt);
  // 신뢰 등급 설명은 신뢰 숫자 칸과 같은 기준(hasSettledTrust)일 때만, 겹치는 취향은 내가 고른 취향 태그와 이 맛객 태그가 겹칠 때만 보입니다.
  const trustGuide = hasSettledTrust(taster) && taster.trustLevel ? TRUST_LEVEL_GUIDE[taster.trustLevel] : undefined;
  const myTags = app.myProfile?.profileTags ?? [];
  const sharedTags = tagsOf(taster).filter((tag) => myTags.includes(tag));
  const isRecordsLoading = list.status === "loading";
  const isRecordsFailed = list.status === "failed";
  // 구독 상태 줄·구독 버튼은 그 맛객 한 건만 물어 씁니다(구독 전체를 받지 않음).
  const tasterSubscription = useTasterSubscription(isOwn ? null : taster.tasterId);
  const { subscription } = tasterSubscription;
  const area = activityLabel(taster);
  // 주요 분야는 맛객이 고른 값이 아니라 서버가 공개 기록의 가게 분류로 정한 값입니다(맛객 탭 분야 거르기와 같은 값, 점검 12번).
  const focus = focusLabel(taster.kind);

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

        {/* 구독 중인데 그 구독을 못 받았으면 상태 줄·구독 관리가 비므로, 버튼 위에서 알리고 다시 받게 합니다. */}
        {tasterSubscription.isFailed && (
          <RetryNote message="내 구독 정보를 불러오지 못했어요." onRetry={tasterSubscription.retry} />
        )}
        <ProfileActionBar
          taster={taster}
          isOwn={isOwn}
          isSubscribed={tasterSubscription.isSubscribed}
          subscription={subscription}
        />

        {/*
          보드의 "신뢰 92% | 취향 78% | 함께 …" 줄을 숫자 칸으로: 나와의 취향 · 신뢰(다른 맛객이고 값이 있을 때)와 구독자 수.
          아래 활동 지역 상자와 같은 흰 테두리 상자에 두고, 취향은 노랑 · 신뢰는 초록 숫자로 맛객 목록 칩(TasteScore)과 색 뜻을 맞춥니다(2026-12-10).
          목록(primaryScore)과 같은 기준으로, 취향 0%는 비교할 취향이 없다는 뜻이라 숨기고, 함께 다녀온 곳이 기준(운영 설정)만큼 안 돼 아직 흔들리는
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

        {/* 나와의 비교: 신뢰 등급 이름표(한 줄 고정) · 그 아래 설명, "나와 겹치는 취향" 태그. 보드 08-03에는 없지만 숫자의 뜻을 알 수 있게
            되살렸습니다(2026-12-28, board-gaps.md). 보여 줄 것이 없으면 상자를 그리지 않습니다. */}
        {!isOwn && (trustGuide || sharedTags.length > 0) && (
          <section className="r-tasters-compare" aria-label="나와의 비교">
            {trustGuide && (
              <p className="r-tasters-compare__trust">
                {trustGuide.label && (
                  <em className={taster.trustLevel === "DIFFERENT" ? "is-different" : ""}>{trustGuide.label}</em>
                )}
                {trustGuide.hint}
              </p>
            )}
            {sharedTags.length > 0 && (
              <div className="r-tasters-compare__tags">
                <b>나와 겹치는 취향</b>
                <span>
                  {sharedTags.map((tag) => (
                    <HashTag key={tag} tag={tag} />
                  ))}
                </span>
              </div>
            )}
          </section>
        )}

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
          {/* 가장 나중 공개 기록을 남긴 때("어제", "3일 전", 일주일이 지나면 날짜). 기록 목록을 받은 뒤에 보입니다. */}
          {latestRecorded && (
            <div>
              <dt>
                <Icon name="clock" />
                최근 기록
              </dt>
              <dd>{latestRecorded}</dd>
            </div>
          )}
        </dl>

        <TasterMapCard
          taster={taster}
          tasterId={isOwn ? (app.myProfile?.accountId ?? null) : taster.tasterId}
          isOwn={isOwn}
        />

        <section className="r-tasters-section" aria-labelledby="taster-records-title">
          <SectionHead
            title={isRecordsLoading || isRecordsFailed ? "추천 맛집" : `추천 맛집 ${formatNumber(recordCount)}곳`}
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
              action={{ label: "다시 불러오기", onClick: list.retry }}
            />
          ) : (
            <TasterRecords records={records} isOwn={isOwn} />
          )}
        </section>

        <section className="r-tasters-section" aria-labelledby="taster-style-title">
          <SectionHead title="취향 태그" titleId="taster-style-title" />
          <TasteGroups tags={tagsOf(taster)} />
        </section>

        {/* 맨 아래 회색 글자 버튼 줄: 차단하기 · 신고하기(자주 누르는 동작이 아니라 눈에 덜 띄게) */}
        {!isOwn && (
          <div className="r-tasters-profile__report">
            <TasterBlockButton tasterId={taster.tasterId} tasterName={taster.tasterName} />
            <TasterReportButton tasterId={taster.tasterId} tasterName={taster.tasterName} />
          </div>
        )}
      </div>
      {/* 로그인 없이 보기(공유 링크)일 때만 맨 아래에 가입 안내 띠를 띄웁니다(2026-12-16 시안, 로그인한 앱에서는 그리지 않음). */}
      <GuestJoinBand
        name={taster.tasterName}
        tail={isRecordsLoading || isRecordsFailed ? "의 추천 맛집" : `의 추천 맛집 ${formatNumber(recordCount)}곳`}
        message="가입하면 구독하고 새 기록을 받아요"
        className="r-tasters-guest-band"
      />
      {isRecordsOpen && (
        <TasterRecordsScreen
          tasterName={taster.tasterName}
          records={records}
          isOwn={isOwn}
          paging={list}
          onClose={() => setIsRecordsOpen(false)}
        />
      )}
    </main>
  );
}
