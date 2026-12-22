/** 피드 탭(FeedScreen)과 스토리 뷰어가 쓰는 기록 펼치기입니다. 스토리 순서·안 본 기록은 서버가 정합니다(PlaceBrowseService.stories). */
import { STORY_RULES } from "../../models/appRules";
import type { PlaceSummary, RecordSummary, Taster } from "../../models/place";
import type { TrustTaster } from "../../models/trust";
import { DAY_MS, parseTime } from "../../utils/format";
import { avatarSource } from "../../utils/profileMedia";

/** 피드에 보일 기록 한 건(장소 + 그 카드의 기록). */
export type FeedRecord = {
  key: string;
  place: PlaceSummary;
  /** 카드의 기록(서버 목록 줄의 lead: 그 맛객의 한마디·사진·시각) */
  taster: RecordSummary;
  /** 작성자 이름·사진·취향·신뢰 점수는 커뮤니티 프로필을 우선합니다. */
  author: { id: string; name: string; avatar?: string; variant: number } & TrustTaster;
  /** recordedAt 을 숫자로 바꾼 값. 시각이 없으면 0 */
  time: number;
  photo?: string;
};

/** 같은 맛객의 기록 묶음(스토리 한 사람분, 서버 StoryGroupView에 이름·사진을 채운 것). */
export type StoryGroup = {
  tasterId: string;
  name: string;
  avatar?: string;
  variant: number;
  /**
   * 스토리로 넘겨 볼 기록. 안 본 최근 기록이 있으면 그것만(오래된 것부터, 최대 story.limit개), 없으면 가장 최근 기록 몇 개(최신부터)이고
   * 서버가 골라 보냅니다. 기록이 하나도 없으면 비어 있고 링을 누르면 프로필로 갑니다.
   */
  records: FeedRecord[];
  /** 아직 보지 않은 최근 기록 수(서버가 셈). 1 이상이면 링을 코랄로 켭니다. */
  unseenCount: number;
};

/**
 * 안 본 새 기록으로 치는 기간(일, shared/app-rules.json story.windowDays). 기간 안 기록을 가리고 세는 일은 서버가 서버 시각으로 하므로
 * (PlaceBrowseService.stories) 화면은 링 안내 문구("최근 14일 새 기록 없음")에만 씁니다.
 */
export const STORY_WINDOW_DAYS = STORY_RULES.windowDays;
/** 카드에 "새 기록" 표시를 붙이는 기간 */
export const NEW_BADGE_MS = DAY_MS;

/**
 * 서버가 보낸 피드·스토리 카드(목록 줄, lead가 그 카드의 기록)를 받은 순서대로 카드 모양으로 바꿉니다. 피하고 싶은 조건이 있는 장소와
 * 나만 보기 기록은 서버가 이미 뺐습니다. 작성자 이름·사진·취향·신뢰 점수는 받아 둔 맛객 프로필(tasterById)로 채우고, 아직 받지
 * 못했으면 기록에 남은 이름과 기본 캐릭터입니다.
 */
export function feedRecordsOf(items: PlaceSummary[], tasterById: ReadonlyMap<string, Taster>): FeedRecord[] {
  return items.flatMap((place) => {
    const taster = place.lead;
    if (!taster) return [];
    const profile = tasterById.get(taster.tasterId);
    return [
      {
        key: `${place.id}:${taster.tasterId}`,
        place,
        taster,
        author: {
          id: taster.tasterId,
          name: profile?.tasterName || taster.tasterName || "맛객",
          avatar: avatarSource(profile?.avatar),
          variant: profile?.avatarVariant ?? 1,
          matchScore: profile?.matchScore,
          trustScore: profile?.trustScore,
          trustLevel: profile?.trustLevel,
        },
        time: parseTime(taster.recordedAt) ?? 0,
        photo: taster.photo ?? undefined,
      },
    ];
  });
}
