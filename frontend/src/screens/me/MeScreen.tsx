import { useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import { Avatar } from "../../components/BrandAssets";
import GroupIcon, { type GroupTone } from "../../components/GroupIcon";
import Icon, { type IconName } from "../../components/Icon";
import { HIDDEN_BY_REPORTS_NOTICE } from "../../models/community";
import { formatNumber } from "../../utils/format";
import {
  MY_PLACE_CATEGORY_ICONS,
  MY_PLACE_CATEGORY_LABELS,
  openCategoryList,
  type MyPlaceCategory,
} from "../mymap/myMapModel";
import { dayKey, isSameMonth, WEEKDAYS } from "./diary";
import { useMyPlaceEntries } from "./myPlaceCollection";
import { useDiaryEntries } from "./useDiaryEntries";

/** 바로 가기 한 줄. meta는 이름 오른쪽 회색 글자(예: 나를 구독한 사람 "3명")입니다. */
type MeLink = { icon: IconName; tone: GroupTone; label: string; onClick: () => void; meta?: string };

/**
 * 숫자 칸 세 개: 가볼 곳 · 기록할 곳 · 내 기록. 내 지도의 세 갈래(가볼 곳 · 다녀온 곳 · 내 기록)와 같은 아이콘·색이고, 다녀온 곳만
 * 나 탭에서는 할 일 목록 이름인 "기록할 곳"으로 부릅니다(누르면 #drafts). 다녀온 곳은 이 셋과 별로였던 곳 가운데 한 곳에만 있습니다.
 */
const STAT_CATEGORIES: MyPlaceCategory[] = ["wish", "visited", "record"];
const STAT_LABELS: Record<MyPlaceCategory, string> = { ...MY_PLACE_CATEGORY_LABELS, visited: "기록할 곳" };

/**
 * 바로 가기 줄(보드 13-01 다섯 줄 + 나를 구독한 사람). 나를 구독한 사람은 수익과 바로 이어져 내가 구독한 맛객 안에서 한 번 더
 * 들어가지 않고 바로 열도록 그 아래 따로 둡니다(보드 16-02 화면). 포인트 지갑은 포인트 서버를 붙이기 전까지
 * "준비 중" 화면이고, 공개 범위는 내 기록에서 바꿉니다. 빠른 장소 기록은 위 숫자 칸의 "기록할 곳"이 대신합니다.
 * 줄 앞 아이콘은 취향 태그 분류와 같은 연한 색 원(GroupIcon, 뜻별 색은 그 파일 주석)이고, 줄마다 오른쪽에 수를 둡니다(나를 구독한 사람만 있으면 들쭉날쭉해 보여서, 2026-11-30). 이미 받아 둔 값이라 서버를 더 부르지 않고,
 * 포인트는 아직 없어 "준비 중"입니다.
 */
function linksOf(counts: { subscribed: number; incoming: number; recent: number; disliked: number }): MeLink[] {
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
 * 나 탭(#my, 보드 13-01): 프로필 머리(큰 사진 · "나의 맛다공"과 설명 · 프로필 편집 · 공개 프로필, 오른쪽 위 설정),
 * 가볼 곳 · 기록할 곳 · 내 기록 흰 숫자 칸 세 개(누르면 그 목록), 바로 가기 다섯 줄(나를 구독한 사람 포함), 이번 주 기록 달력 순서입니다.
 */
export default function MeScreen() {
  const app = useAppData();
  const entries = useDiaryEntries();
  const places = useMyPlaceEntries();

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
          <h1 className="r-display">나의 맛다공</h1>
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

      {app.myProfile?.hiddenByReports && (
        <p className="r-me-hidden-notice" role="status">
          <b>{HIDDEN_BY_REPORTS_NOTICE.title}</b>
          {HIDDEN_BY_REPORTS_NOTICE.message}
        </p>
      )}

      <div className="r-me-body">
        <ul className="r-me-stats">
          {STAT_CATEGORIES.map((category) => (
            <li key={category}>
              <button type="button" className={`is-${category}`} onClick={() => openCategoryList(category)}>
                <Icon name={MY_PLACE_CATEGORY_ICONS[category]} />
                <b>{STAT_LABELS[category]}</b>
                <span>
                  {formatNumber(places.filter((entry) => entry.group === category).length)}곳
                  <Icon name="chevron" />
                </span>
              </button>
            </li>
          ))}
        </ul>

        <ul className="r-me-links">
          {linksOf({
            subscribed: app.subscriptionIds.length,
            incoming: app.incomingSubscriptions.length,
            recent: app.recentPlaces.length,
            disliked: app.dislikedPlaceIds.length,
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

        <WeekDiary dates={entries.map((entry) => entry.date)} />
      </div>
    </main>
  );
}

/** 보드 13-01의 "기록 달력": 이번 주 일~토와 기록한 날의 점. 누르면 맛집 다이어리(#diary)로 갑니다. */
function WeekDiary({ dates }: { dates: (Date | null)[] }) {
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());
  const days = Array.from(
    { length: 7 },
    (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index),
  );
  const recorded = new Set(dates.filter((date): date is Date => !!date).map(dayKey));
  const monthCount = dates.filter((date) => date && isSameMonth(date, today.getFullYear(), today.getMonth())).length;
  const todayKey = dayKey(today);

  return (
    <button type="button" className="r-me-week" onClick={() => go("diary")}>
      <span className="r-me-week__head">
        <b>기록 달력</b>
        <small>이번 달 {monthCount}곳 기록</small>
        <Icon name="chevron" />
      </span>
      <span className="r-me-week__days" aria-hidden="true">
        {days.map((day) => (
          <span key={dayKey(day)} className={dayKey(day) === todayKey ? "is-today" : ""}>
            <small className={day.getDay() === 0 ? "is-sunday" : ""}>{WEEKDAYS[day.getDay()]}</small>
            <b>{day.getDate()}</b>
            <i className={recorded.has(dayKey(day)) ? "is-on" : ""} />
          </span>
        ))}
      </span>
    </button>
  );
}
