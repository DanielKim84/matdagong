import { useAppData } from "../../app/AppData";
import Icon from "../../components/Icon";
import TasteTagPicker from "../../components/TasteTagPicker";
import { tagLimitOf } from "../../models/tasteTags";
import type { TagRequestKind } from "../TasteTagRequestScreen";
import EditNotice from "./EditNotice";
import type { ProfileForm } from "./useProfileForm";

/**
 * 피하고 싶은 조건(#profile-edit/avoid)입니다. 취향 태그(공개)와 달리 나만 보는 설정이라 화면을 따로 둡니다.
 * 매장 이용 태그 중 피하는 이유가 될 수 있는 것(태그 사전 visitRole AVOID·BOTH)만 고릅니다. 기록하기 3단계·맛집 상세의
 * "매장 이용"과 같은 태그라(그래야 기록의 매장 이용 정보와 이름으로 맞춰 볼 수 있음, 서버 AvoidedPlaces) 고른 조건을 맛객
 * 대부분이 고른 맛집은 목록·지도에서 빠집니다(기준 안내는 서버가 운영 설정 값으로 만든 avoidRuleText). 다만 이 화면에서는 분류 이름 대신 보드 15-04처럼 금지 표시와 "피하고 싶은 조건"으로 보여 줍니다.
 * 자물쇠 안내 → 금지 표시 "피하고 싶은 조건 N/한도"(한도는 관리자가 정하는 매장 이용 분류의 profileMax)와 한 줄 설명 → 칩(흰 카드 안, 누르면 바로 고름) → "조건 제안하기"입니다.
 */

export default function AvoidTagsTab({
  form,
  onRequestTag,
}: {
  form: ProfileForm;
  onRequestTag: (kind: TagRequestKind) => void;
}) {
  const { tagLimits, avoidRuleText } = useAppData();
  const limit = tagLimitOf(tagLimits, "VISIT", "profile");
  return (
    <section className="settings-panel taste-settings-panel" aria-label="피하고 싶은 조건 설정">
      <EditNotice
        icon="lock"
        title="나만 보는 설정입니다"
        message={`${avoidRuleText ? `${avoidRuleText} ` : ""}다른 사람에게는 보이지 않아요.`}
      />
      <section className="taste-settings-block" aria-labelledby="avoid-visit-title">
        <h2 id="avoid-visit-title" className="taste-section-heading">
          {/* 제목 앞 금지 표시(보드 15-04): 매장 이용 분류 아이콘(가게) 대신 이 화면의 뜻을 보여 주고, 공개 프로필 편집 줄과 같은 그림 · 회청입니다. */}
          <Icon name="ban" className="r-tone--slate" />
          피하고 싶은 조건{" "}
          <small>
            {form.excludedTags.length} / {limit}
          </small>
        </h2>
        <p>가기 싫은 조건을 골라 주세요. 예를 들어 웨이팅이 싫다면 "웨이팅 있는 곳"을 골라요.</p>
        <div className="taste-settings-avoid">
          <TasteTagPicker
            options={form.avoidOptions}
            value={form.excludedTags}
            groups={["VISIT"]}
            limitOf={() => limit}
            onChange={form.changeExcludedTags}
          />
        </div>
        <div className="taste-settings-block__actions">
          <button type="button" className="profile-edit-pill" onClick={() => onRequestTag("PLACE_INFO")}>
            <Icon name="tag" />
            조건 제안하기
          </button>
        </div>
      </section>
    </section>
  );
}
