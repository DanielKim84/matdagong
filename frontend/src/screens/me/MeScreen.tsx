import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import { Avatar } from "../../components/BrandAssets";
import GroupIcon, { type GroupTone } from "../../components/GroupIcon";
import Icon, { type IconName } from "../../components/Icon";
import RetryNote from "../../components/RetryNote";
import { useMyPlaceCounts } from "../../hooks/useMyPlaceCounts";
import type { MyPlaceCounts } from "../../services/places";
import { incomingTotalOf } from "../../models/community";
import { MY_PLACE_CATEGORY_ICONS, MY_PLACE_CATEGORY_LABELS, type MyPlaceCategory } from "../../models/myPlace";
import { formatNumber, WEEKDAYS } from "../../utils/format";
import { openCategoryList } from "../mymap/myMapModel";
import { dayKey } from "./diary";
import HiddenByReportsNotice from "./HiddenByReportsNotice";
import { useRecordDays } from "./useRecordDays";

/** 바로 가기 한 줄. meta는 이름 오른쪽 회색 글자(예: 나를 구독한 사람 "3명")입니다. */
type MeLink = { icon: IconName; tone: GroupTone; label: string; onClick: () => void; meta?: string };

/**
 * 숫자 칸 세 개: 가볼 곳 · 기록할 곳 · 내 기록. 내 지도의 세 갈래(가볼 곳 · 다녀온 곳 · 내 기록)와 같은 아이콘·색이고, 다녀온 곳만
 * 나 탭에서는 할 일 목록 이름인 "기록할 곳"으로 부릅니다(누르면 #drafts). 다녀온 곳은 이 셋과 별로였던 곳 가운데 한 곳에만 있습니다.
 */
const STAT_CATEGORIES: MyPlaceCategory[] = ["wish", "visited", "record"];
const STAT_LABELS: Record<MyPlaceCategory, string> = { ...MY_PLACE_CATEGORY_LABELS, visited: "기록할 곳" };

/** 수를 받기 전이거나 못 받았을 때 숫자 자리에 두는 글자입니다("0곳"이면 저장한 곳이 없는 것처럼 읽혀서). */
const NO_COUNT = "–";

/** 숫자 칸의 수(서버 MyPlaceService.counts)입니다. 받기 전·실패면 "–"입니다. */
function statCount(counts: MyPlaceCounts | null, category: MyPlaceCategory): string {
  if (!counts) return NO_COUNT;
  if (category === "record") return formatNumber(counts.record);
  return formatNumber(category === "visited" ? counts.toRecord : counts.wish);
}

/**
 * 바로 가기 줄(보드 13-01 다섯 줄 + 나를 구독한 사람). 나를 구독한 사람은 수익과 바로 이어져 내가 구독한 맛객 안에서 한 번 더
 * 들어가지 않고 바로 열도록 그 아래 따로 둡니다(보드 16-02 화면). 포인트 지갑은 포인트 서버를 붙이기 전까지
 * "준비 중" 화면이고, 공개 범위는 내 기록에서 바꿉니다. 빠른 장소 기록은 위 숫자 칸의 "기록할 곳"이 대신합니다.
 * 줄 앞 아이콘은 취향 태그 분류와 같은 연한 색 원(GroupIcon, 뜻별 색은 그 파일 주석)이고, 줄마다 오른쪽에 수를 둡니다(나를 구독한 사람만 있으면 들쭉날쭉해 보여서, 2026-11-30). 구독 수는 이미 받아 둔 값,
 * 최근 본 곳·별로였던 곳 수는 숫자 칸과 함께 받는 내 장소 수(MyPlaceService.counts)이고, 포인트는 아직 없어 "준비 중"입니다.
 */
function linksOf(counts: { subscribed: number; incoming: number; recent: string; disliked: string }): MeLink[] {
  return [
    {
      icon: "people",
      tone: "teal",
      label: "내가 구독한 맛객",
      onClick: () => go("subscriptions"),
      meta: `${counts.subscribed}명`,
    },
    {
      icon: "user-plus",
      tone: "green",
      label: "나를 구독한 사람",
      onClick: () => go("subscriptions", "incoming"),
      meta: `${counts.incoming}명`,
    },
    { icon: "clock", tone: "blue", label: "최근 본 곳", onClick: () => go("recent"), meta: `${counts.recent}곳` },
    // 하트를 풀며 별로였어요를 고른 곳은 지도에서 빠지므로, 잘못 고른 곳을 되돌릴 수 있게 둡니다.
    {
      icon: "pin-off",
      tone: "slate",
      label: "별로였던 곳",
      onClick: () => go("disliked"),
      meta: `${counts.disliked}곳`,
    },
    { icon: "coins", tone: "amber", label: "포인트 지갑", onClick: () => go("wallet"), meta: "준비 중" },
  ];
}

/**
 * 나 탭(#my, 보드 13-01): 프로필 머리(큰 사진 · 작은 "나의 맛다공" 아래 큰 내 닉네임과 설명 · 프로필 편집 · 공개 프로필, 오른쪽 위 설정.
 * 보드는 큰 제목이 "나의 맛다공"이지만 내 닉네임이 어디에도 없어 2026-12-28에 닉네임을 큰 제목으로 되살림, board-gaps.md),
 * 가볼 곳 · 기록할 곳 · 내 기록 흰 숫자 칸 세 개(누르면 그 목록), 바로 가기 다섯 줄(나를 구독한 사람 포함), 이번 주 기록 달력 순서입니다.
 */
export default function MeScreen() {
  const app = useAppData();
  // 수를 못 받으면 숫자 자리는 "–"로 두고 숫자 칸 아래에서 다시 받게 합니다(0곳으로 보이지 않게).
  const { counts, status: countsStatus, retry: retryCounts } = useMyPlaceCounts();

  return (
    <main className="r-screen r-me">
      <header className="r-me-head">
        <button type="button" className="r-me-head__avatar" onClick={() => go("profile-edit")} aria-label="프로필 편집">
          <Avatar
            src={app.myProfile?.profileImgUrl ?? null}
            name={app.nickname}
            variant={app.myProfile?.avatarVariant ?? 1}
          />
        </button>
        <div className="r-me-head__copy">
          <small>나의 맛다공</small>
          <h1 className="r-display">{app.nickname}</h1>
          <p>
            내가 가본 맛집과
            <br />
            가고 싶은 곳을 기록해요.
          </p>
          <div className="r-me-head__actions">
            <button type="button" className="r-me-head__action" onClick={() => go("profile-edit")}>
              <Icon name="pencil" />
              프로필 편집
            </button>
            {app.myProfile && (
              <button
                type="button"
                className="r-me-head__action"
                onClick={() => go("profile", app.myProfile?.accountId)}
              >
                <Icon name="user" />
                공개 프로필
              </button>
            )}
          </div>
        </div>
        <button
          type="button"
          className="r-icon-button r-me-head__settings"
          onClick={() => go("settings")}
          aria-label="설정"
        >
          <Icon name="settings" />
        </button>
      </header>

      {app.myProfile?.hiddenByReports && <HiddenByReportsNotice />}

      <div className="r-me-body">
        <ul className="r-me-stats">
          {STAT_CATEGORIES.map((category) => (
            <li key={category}>
              <button type="button" className={`is-${category}`} onClick={() => openCategoryList(category)}>
                <Icon name={MY_PLACE_CATEGORY_ICONS[category]} />
                <b>{STAT_LABELS[category]}</b>
                <span>
                  {statCount(counts, category)}곳
                  <Icon name="chevron" />
                </span>
              </button>
            </li>
          ))}
        </ul>
        {countsStatus === "failed" && <RetryNote message="내 장소 수를 불러오지 못했어요." onRetry={retryCounts} />}

        <ul className="r-me-links">
          {linksOf({
            subscribed: app.subscriptionIds.length,
            incoming: incomingTotalOf(app.incomingSubscriptions),
            recent: counts ? formatNumber(counts.recent) : NO_COUNT,
            disliked: counts ? formatNumber(counts.disliked) : NO_COUNT,
          }).map((link) => (
            <li key={link.label}>
              <button type="button" onClick={link.onClick}>
                <GroupIcon look={link} />
                <b>{link.label}</b>
                {link.meta && <small>{link.meta}</small>}
                <Icon name="chevron" />
              </button>
            </li>
          ))}
        </ul>

        <WeekDiary />
      </div>
    </main>
  );
}

/**
 * 보드 13-01의 "기록 달력": 이번 주 일~토와 기록한 날의 점, 이번 달 기록 수와 지난달과 견준 말. 누르면 기록 달력(#diary)로 갑니다.
 * 이번 주와 이번 달을 모두 담는 기간(43일 안)의 날마다 기록 수를 한 번에 받고(useRecordDays), 지난달 수는 한 번에 받을 수 있는 기간
 * (45일)을 넘겨 따로 받습니다. 지난달 비교는 보드에 없지만 보드 적용 때 빠진 기능이라 되살렸습니다(2026-12-28, board-gaps.md).
 */
function WeekDiary() {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());
  const days = Array.from(
    { length: 7 },
    (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index),
  );
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 1);
  const weekEnd = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  const thisMonth = useRecordDays(start < monthStart ? start : monthStart, weekEnd > monthEnd ? weekEnd : monthEnd);
  const recordDays = thisMonth.days;
  let monthCount = 0;
  recordDays.forEach((count, key) => {
    const [year, month] = key.split("-").map(Number);
    if (year === today.getFullYear() && month === today.getMonth() + 1) monthCount += count;
  });
  const lastMonth = useRecordDays(new Date(today.getFullYear(), today.getMonth() - 1, 1), monthStart);
  let lastMonthCount = 0;
  lastMonth.days.forEach((count) => (lastMonthCount += count));
  // 한 줄 칸이라 짧게 씁니다(길면 …). 두 달 모두 기록이 없거나 지난달 수를 아직 못 받았으면 견준 말을 붙이지 않습니다.
  const compared =
    lastMonth.status !== "loaded" || monthCount + lastMonthCount === 0
      ? null
      : monthCount > lastMonthCount
        ? `지난달보다 ${monthCount - lastMonthCount}곳 많아요`
        : monthCount < lastMonthCount
          ? `지난달엔 ${lastMonthCount}곳`
          : "지난달과 같아요";
  const todayKey = dayKey(today);
  // 받기 전·실패면 "0곳 기록"이라 하지 않고 "–"로 둡니다. 실패하면 칸 아래에서 다시 받습니다(칸 전체가 버튼이라 안에 버튼을 못 둠).
  const monthLine =
    thisMonth.status !== "loaded"
      ? `이번 달 ${NO_COUNT}곳 기록`
      : compared
        ? `이번 달 ${monthCount}곳 · ${compared}`
        : `이번 달 ${monthCount}곳 기록`;

  return (
    <>
      <button type="button" className="r-me-week" onClick={() => go("diary")}>
        <span className="r-me-week__head">
          <b>기록 달력</b>
          <small>{monthLine}</small>
          <Icon name="chevron" />
        </span>
        <span className="r-me-week__days" aria-hidden="true">
          {days.map((day) => (
            <span key={dayKey(day)} className={dayKey(day) === todayKey ? "is-today" : ""}>
              <small className={day.getDay() === 0 ? "is-sunday" : ""}>{WEEKDAYS[day.getDay()]}</small>
              <b>{day.getDate()}</b>
              <i className={recordDays.has(dayKey(day)) ? "is-on" : ""} />
            </span>
          ))}
        </span>
      </button>
      {thisMonth.status === "failed" && (
        <RetryNote message="이번 달 기록을 불러오지 못했어요." onRetry={thisMonth.retry} />
      )}
    </>
  );
}
