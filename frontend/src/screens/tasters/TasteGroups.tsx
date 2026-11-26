import { useAppData } from "../../app/AppData";
import GroupIcon, { tagGroupLook } from "../../components/GroupIcon";
import HashTag from "../../components/HashTag";
import { EmptyState } from "../../components/ui";
import type { TasteTag } from "../../models/community";
import { regionLabel } from "../../models/region";
import { groupTagsByDictionary } from "../../models/tasteTags";

/** 활동 지역 줄의 분류 아이콘(취향 분류가 아니라 위치 핀 · 회색)입니다. */
const REGION_LOOK = { icon: "pin", tone: "slate" } as const;

/**
 * 맛객 프로필 맨 아래 "취향 태그"(보드 08-04): 테두리 없는 줄마다 분류 색 원 아이콘(GroupIcon) · 묶음 이름(음식 종류 · 맛·특징 …),
 * 그 아래 공용 태그 칩(HashTag: 흰 바탕 회색 테두리 · 코랄 #, 가입·프로필 편집의 고르는 칩과 같은 모양)을 두고 줄 사이를 옅은 선으로
 * 나눕니다. 마지막 줄은 활동 지역(위치 핀, 태그가 아니라 # 없음)입니다.
 */
export default function TasteGroups({ tags, regions }: { tags: string[]; regions: string[] }) {
  const app = useAppData();
  return <TasteGroupRows tags={tags} regions={regions} tasteTags={app.tasteTags} />;
}

/**
 * 취향 태그 줄 묶음 자체입니다. 태그 사전(tasteTags)을 직접 받아, 앱 데이터가 없는 가입 3단계의 맛객 프로필 보기
 * (onboarding/TasterPreviewSheet)도 같은 모양을 씁니다.
 */
export function TasteGroupRows({
  tags,
  regions,
  tasteTags,
}: {
  tags: string[];
  regions: string[];
  tasteTags: TasteTag[];
}) {
  // 태그 사전을 못 받았거나 사전에서 빠진 이름도 버리지 않고 "기타" 묶음으로 맨 뒤에 둡니다.
  const groups = groupTagsByDictionary(tags, (tag) => tasteTags.find((option) => option.name === tag)?.tagGroup);
  if (!groups.length && !regions.length) {
    return <EmptyState icon="heart" title="아직 공개한 취향이 없어요" className="r-card" />;
  }

  return (
    <dl className="r-tasters-style">
      {groups.map((group) => (
        <div key={group.key}>
          <dt>
            <GroupIcon look={tagGroupLook(group.key)} />
            {group.label}
          </dt>
          <dd>
            {group.tags.map((tag) =>
              // 매장 이용 조건(주차 편리 등)은 태그가 아니라 기록하기 확인 카드처럼 # 없이 둡니다.
              group.key === "VISIT" ? (
                <span key={tag} className="r-hashtag">
                  {tag}
                </span>
              ) : (
                <HashTag key={tag} tag={tag} />
              ),
            )}
          </dd>
        </div>
      ))}
      {regions.length > 0 && (
        <div>
          <dt>
            <GroupIcon look={REGION_LOOK} />
            활동 지역
          </dt>
          <dd>
            {regions.map((region) => (
              <span key={region} className="r-hashtag">
                {regionLabel(region)}
              </span>
            ))}
          </dd>
        </div>
      )}
    </dl>
  );
}
