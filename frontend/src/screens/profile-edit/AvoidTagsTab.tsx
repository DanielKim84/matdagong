import GroupIcon, { tagGroupLook } from "../../components/GroupIcon";
import Icon from "../../components/Icon";
import TasteTagPicker from "../../components/TasteTagPicker";
import { TASTE_TAG_GROUPS } from "../../models/tasteTags";
import type { TagRequestKind } from "../TasteTagRequestScreen";
import EditNotice from "./EditNotice";
import type { ProfileForm } from "./useProfileForm";

/** 피하고 싶은 매장 이용 조건의 최대 수. 태그 사전의 매장 이용(VISIT) 분류 한도를 그대로 씁니다. */
const AVOID_LIMIT = TASTE_TAG_GROUPS.find((group) => group.id === "VISIT")?.limit ?? 5;

/**
 * 피하고 싶은 매장 이용 조건(#profile-edit/avoid)입니다. 취향 태그(공개)와 달리 나만 보는 설정이라 화면을 따로 둡니다.
 * 매장 이용 태그 중 피하는 이유가 될 수 있는 것(태그 사전 visitRole AVOID·BOTH)만 고릅니다. 기록하기 3단계·맛집 상세의
 * "매장 이용"과 같은 분류·같은 태그라(그래야 기록의 매장 이용 정보와 이름으로 맞춰 볼 수 있음, app/enrichPlaces), 분류 이름도 똑같이 "매장 이용"(같은 분류 아이콘)으로 보이고 화면 이름만 "피하고 싶은"을 붙입니다.
 * 자물쇠 안내 → "매장 이용 N/한도" 제목과 칩(흰 카드 안, 누르면 바로 고름) → "매장 이용 조건 제안하기"입니다.
 */
export default function AvoidTagsTab({
  form,
  onRequestTag,
}: {
  form: ProfileForm;
  onRequestTag: (kind: TagRequestKind) => void;
}) {
  return (
    <section className="settings-panel taste-settings-panel r-soft-chips" aria-label="피하고 싶은 매장 이용 조건 설정">
      <EditNotice
        icon="lock"
        title="나만 보는 설정입니다"
        message="고른 매장 이용 조건이 있는 맛집은 내 목록과 지도에서 빼요. 다른 사람에게는 보이지 않아요."
      />
      <section className="taste-settings-block" aria-labelledby="avoid-visit-title">
        <h2 id="avoid-visit-title" className="taste-section-heading">
          <GroupIcon look={tagGroupLook("VISIT")} />
          매장 이용{" "}
          <small>
            {form.excludedTags.length} / {AVOID_LIMIT}
          </small>
        </h2>
        <p>
          기록하기의 매장 이용 태그 중 피하는 이유가 될 만한 것만 보여요. 주차 편리처럼 찾아가는 이유는 발견 필터에서
          골라요.
        </p>
        <div className="taste-settings-avoid">
          <TasteTagPicker
            options={form.avoidOptions}
            value={form.excludedTags}
            groups={["VISIT"]}
            onChange={form.changeExcludedTags}
          />
        </div>
        <div className="taste-settings-block__actions">
          <button type="button" className="profile-edit-pill" onClick={() => onRequestTag("PLACE_INFO")}>
            <Icon name="tag" />
            매장 이용 조건 제안하기
          </button>
        </div>
      </section>
    </section>
  );
}
