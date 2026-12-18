import { useState } from "react";
import { go } from "../../app/navigation";
import GroupIcon, { type GroupLook, type GroupTone } from "../../components/GroupIcon";
import Icon, { type IconName } from "../../components/Icon";
import NicknameCheckNote from "../../components/NicknameCheckNote";
import {
  DEFAULT_INTRO,
  HIDDEN_BY_REPORTS_NOTICE,
  MAX_ACTIVITY_REGIONS,
  MAX_NICKNAME_LENGTH,
  type ActivityScope,
} from "../../models/community";
import { regionLabel } from "../../models/region";
import { MAX_COVER_COUNT } from "../../utils/profileImages";
import AvatarEditor from "./AvatarEditor";
import EditNotice from "./EditNotice";
import RegionAddSheet from "./RegionAddSheet";
import { MAX_INTRO_LENGTH, type ProfileForm, type ProfileView } from "./useProfileForm";

// 칩 아이콘은 작은 색 원 하나(지역 중심 청록 핀 · 여행·드라이브 파랑 차, 취향 태그 여행·나들이 분류와 같은 그림 · 색),
// 둘 다는 지역과 여행을 아우르는 지도 하나입니다(2026-12-04: 두 아이콘을 한 원에 넣으면 어색했음).
const ACTIVITY_SCOPE_OPTIONS: { value: ActivityScope; label: string; look: GroupLook }[] = [
  { value: "LOCAL", label: "지역 중심", look: { icon: "pin", tone: "teal" } },
  { value: "TRAVEL", label: "여행·드라이브", look: { icon: "car", tone: "blue" } },
  { value: "BOTH", label: "둘 다", look: { icon: "map", tone: "teal" } },
];

/**
 * 공개 프로필 편집(보드 15-01): 공개 안내 → 큰 프로필 사진 → 닉네임 · 소개 → 활동 지역("활동 지역 (i) · 최대 3개 선택" 제목,
 * 고른 지역 칩 한 줄과 끝의 +(지역 추가 시트), 그 아래 작게 활동 범위 칩) → 배경 사진 · 취향 태그 · 피하고 싶은 조건(나만 보기) 화면으로 가는 줄입니다.
 * 고른 지역 칩 안의 작은 ×를 누르면 빠집니다(칩 전체를 누르면 빠지게 하지 않음, 아래 칩 줄 주석). (i)를 누르면 그 방법을 알려 줍니다.
 */
export default function PublicProfileTab({ form }: { form: ProfileForm }) {
  const [isRegionAddOpen, setIsRegionAddOpen] = useState(false);
  const [isRegionHelpOpen, setIsRegionHelpOpen] = useState(false);
  const coverCount = form.cover.gallery.length;
  const canAddRegion = form.activityRegions.length < MAX_ACTIVITY_REGIONS;
  // 줄 앞 아이콘은 나 탭 · 설정 메뉴와 같은 연한 색 원(GroupIcon)이고, 들어간 화면의 제목 아이콘과 같은 그림 · 색입니다(2026-12-04).
  const rows: { view: ProfileView; icon: IconName; tone: GroupTone; label: string; meta: string }[] = [
    { view: "cover", icon: "image", tone: "blue", label: "배경 사진", meta: `${coverCount}/${MAX_COVER_COUNT}` },
    {
      view: "taste",
      icon: "heart",
      tone: "brand",
      label: "취향 태그",
      meta: form.tasteTags.length ? `${form.tasteTags.length}개` : "선택",
    },
    {
      view: "avoid",
      icon: "ban",
      tone: "slate",
      label: "피하고 싶은 조건",
      meta: form.excludedTags.length ? `나만 보기 · ${form.excludedTags.length}개` : "나만 보기",
    },
  ];

  return (
    <section className="settings-panel profile-edit-basics" aria-label="공개 프로필 설정">
      <EditNotice
        icon="globe"
        title="공개 프로필입니다"
        message="닉네임, 사진, 소개, 활동 지역이 다른 맛다공 사용자에게 보여요."
      >
        {/* 신고로 가려진 동안에는 공개라는 안내만으로는 틀리므로 나 탭 맨 위와 같은 가려짐 안내를 덧붙입니다. */}
        {form.profile.hiddenByReports && (
          <span role="status">
            <b>{HIDDEN_BY_REPORTS_NOTICE.title}</b>
            <small>{HIDDEN_BY_REPORTS_NOTICE.message}</small>
          </span>
        )}
      </EditNotice>
      <AvatarEditor form={form} />

      <label className="profile-edit-field">
        <span>닉네임</span>
        <span className="profile-edit-input">
          <input
            value={form.nickname}
            onChange={(event) => form.changeNickname(event.target.value)}
            maxLength={MAX_NICKNAME_LENGTH}
            required
            placeholder="맛다공에서 사용할 이름"
            aria-invalid={form.nicknameCheck === "taken"}
          />
          <small aria-label={`${form.nickname.length}자, 최대 ${MAX_NICKNAME_LENGTH}자`}>
            {form.nickname.length}/{MAX_NICKNAME_LENGTH}
          </small>
        </span>
        <NicknameCheckNote check={form.nicknameCheck} />
      </label>

      <label className="profile-edit-field">
        <span>소개</span>
        <span className="profile-edit-input is-multiline">
          <textarea
            value={form.intro}
            onChange={(event) => form.changeIntro(event.target.value)}
            maxLength={MAX_INTRO_LENGTH}
            rows={3}
            // 비워 두면 다른 맛객에게 이 기본 소개가 보이므로 예시로 그대로 보여 줍니다(models/community DEFAULT_INTRO).
            placeholder={DEFAULT_INTRO}
          />
          <small aria-label={`${form.intro.length}자, 최대 ${MAX_INTRO_LENGTH}자`}>
            {form.intro.length}/{MAX_INTRO_LENGTH}
          </small>
        </span>
      </label>

      <fieldset className="profile-edit-field activity-scope-chips">
        <legend>
          활동 지역
          <button
            type="button"
            className="activity-region-help"
            aria-label="활동 지역 도움말"
            aria-expanded={isRegionHelpOpen}
            onClick={() => setIsRegionHelpOpen((current) => !current)}
          >
            <Icon name="info" />
          </button>
          <small>최대 {MAX_ACTIVITY_REGIONS}개 선택</small>
        </legend>
        {isRegionHelpOpen && (
          <p className="activity-region-help__text" role="status">
            고른 지역 칩의 x를 누르면 빠지고, + 로 지역을 더해요. 여행·드라이브를 고르면 지역 없이 공개돼요.
          </p>
        )}
        {/*
         * 여행·드라이브는 한 지역에 묶이지 않아 지역을 고르지 않습니다. 고른 지역은 이름표 칩과 끝의 작은 + 버튼입니다.
         * 칩 줄은 옆으로 넘기는 곳이라 칩 전체를 누르면 빠지게 두면 넘기다 잘못 눌러 자꾸 빠져서, 칩 안의 작은 x만 빼기입니다(2026-12-04).
         */}
        {form.activityScope !== "TRAVEL" && (
          <div className="activity-region-row">
            <div className="r-chips activity-region-chips" aria-label="고른 활동 지역">
              {form.activityRegions.map((region) => (
                <span key={region} className="r-chip is-on activity-region-chip" title={region}>
                  {regionLabel(region)}
                  <button
                    type="button"
                    className="activity-region-chip__remove"
                    onClick={() => form.removeActivityRegion(region)}
                    aria-label={`${region} 빼기`}
                  >
                    <Icon name="close" />
                  </button>
                </span>
              ))}
              {!form.activityRegions.length && <span className="activity-region-row__empty">지역을 골라 주세요</span>}
            </div>
            <button
              type="button"
              className="activity-region-row__add"
              aria-label="활동 지역 추가"
              disabled={!canAddRegion}
              onClick={() => setIsRegionAddOpen(true)}
            >
              <Icon name="plus" />
            </button>
          </div>
        )}
        <div className="r-chips r-chips--wrap activity-scope-chips__range" role="radiogroup" aria-label="활동 범위">
          {ACTIVITY_SCOPE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={form.activityScope === option.value}
              className={`r-chip ${form.activityScope === option.value ? "is-on" : ""}`}
              onClick={() => form.changeActivityScope(option.value)}
            >
              <GroupIcon look={option.look} />
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>
      {isRegionAddOpen && (
        <RegionAddSheet
          regions={form.regions}
          hasCatalogError={form.hasCatalogError}
          onRetryCatalog={form.retryRegions}
          onAdd={form.addActivityRegion}
          onClose={() => setIsRegionAddOpen(false)}
        />
      )}

      {/*
       * 배경 사진·취향 태그·피하고 싶은 조건은 각자 화면에서 고칩니다. 그 화면에서 저장하면 폼 전체를 저장하고 이 화면으로 돌아오고,
       * 저장하지 않고 나오면 그 화면에서 고친 것은 되돌립니다(useProfileForm.discardView).
       */}
      <ul className="r-card profile-edit-links">
        {rows.map((row) => (
          <li key={row.view}>
            <button type="button" onClick={() => go("profile-edit", row.view)}>
              <GroupIcon look={row} />
              <b>{row.label}</b>
              <small>{row.meta}</small>
              <Icon name="chevron" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
