import { useAppData } from "../../app/AppData";
import GroupIcon, { tagGroupLook } from "../../components/GroupIcon";
import HashTag from "../../components/HashTag";
import { EmptyState } from "../../components/ui";
import type { TasteTag } from "../../models/community";
import { groupTagsByDictionary, type TagLimits } from "../../models/tasteTags";

/**
 * 맛객 프로필 맨 아래 "취향 태그"(보드 08-04): 테두리 없는 줄마다 분류 색 원 아이콘(GroupIcon) · 묶음 이름(음식 종류 · 맛·특징 …),
 * 그 아래 공용 태그 칩(HashTag: 흰 바탕 회색 테두리 · 코랄 #, 가입·프로필 편집의 고르는 칩과 같은 모양)을 두고 줄 사이를 옅은 선으로
 * 나눕니다. 활동 지역은 프로필 위쪽 활동 지역·주요 분야 상자에 있어 여기 다시 두지 않습니다.
 */
export default function TasteGroups({ tags }: { tags: string[] }) {
  const app = useAppData();
  return <TasteGroupRows tags={tags} tasteTags={app.tasteTags} tagLimits={app.tagLimits} />;
}

/**
 * 취향 태그 줄 묶음 자체입니다. 태그 사전(tasteTags)을 직접 받아, 앱 데이터가 없는 가입 3단계의 맛객 프로필 보기
 * (onboarding/TasterPreviewSheet)도 같은 모양을 씁니다.
 */
export function TasteGroupRows({
  tags,
  tasteTags,
  tagLimits,
}: {
  tags: string[];
  tasteTags: TasteTag[];
  /** 묶음 순서를 정할 서버 분류 순서(태그 사전과 함께 받음) */
  tagLimits: TagLimits;
}) {
  // 태그 사전을 못 받았거나 사전에서 빠진 이름도 버리지 않고 "기타" 묶음으로 맨 뒤에 둡니다.
  const groups = groupTagsByDictionary(
    tags,
    (tag) => tasteTags.find((option) => option.name === tag)?.tagGroup,
    tagLimits,
  );
  if (!groups.length) {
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
            {group.tags.map((tag) => (
              <HashTag key={tag} tag={tag} />
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
