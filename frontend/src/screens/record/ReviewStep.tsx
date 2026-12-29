import type { ReactNode } from "react";
import HashTag from "../../components/HashTag";
import Icon, { type IconName } from "../../components/Icon";
import { formatWon } from "../../utils/format";
import TasteGroups from "../tasters/TasteGroups";
import { DETAIL_MAX, HEADLINE_MAX, recordPlaceMeta, type RecordStep } from "./recordModel";
import RecordStepTitle from "./RecordStepTitle";
import type { RecordForm } from "./useRecordForm";

/** 사진 줄에 보여 줄 사진 수 */
const PREVIEW_PHOTO_LIMIT = 3;

/** 항목 카드 머리줄: 아이콘 · 이름 · 오른쪽 "수정 >" 알약 */
function CardHead({
  icon,
  title,
  badge,
  onEdit,
  editLabel = "수정",
}: {
  /** 제목 앞 아이콘. 수정 화면(보드 12-03)은 아이콘 없이 씁니다. */
  icon?: IconName;
  title: string;
  /** 제목 옆 작은 알약(기록 이유의 공개 범위) */
  badge?: ReactNode;
  onEdit?: () => void;
  editLabel?: string;
}) {
  return (
    <div className="r-record-check__head">
      {icon && <Icon name={icon} />}
      <b>{title}</b>
      {badge}
      {onEdit && (
        <button type="button" className="r-record-check__edit" onClick={onEdit} aria-label={`${title} ${editLabel}`}>
          {editLabel}
          {editLabel === "수정" && <Icon name="chevron" />}
        </button>
      )}
    </div>
  );
}

/**
 * 저장 전 확인(보드 12-01)과 내 기록 수정(보드 12-03)입니다. 항목마다 카드로 나누고 "수정 >"로 그 단계에 가서 고칩니다.
 * - 새 기록: 큰 제목 → 장소 카드(사진 · 이름 · "분류 · 동네") → 사진 N장 → 추천 메뉴 N개(이름 · 가격, 적었을 때만) → 기록 이유(제목 옆
 *   공개 범위 알약, 한 줄 추천 아래 자세한 이야기 두 줄까지) → 태그 → 저장하기. 추천 메뉴·이야기·공개 범위는 보드 12-01에 없지만 저장
 *   전에 쓴 것을 모두 확인하도록 둡니다(2026-12-28: 보드 적용 때 빠진 것을 되살림, board-gaps.md).
 * - 수정: 회색 안내 "내가 작성한 기록만 수정할 수 있어요." → 장소 카드 → 사진(N장) "사진 변경" → 메뉴 줄 → 기록 이유(글자 수) → 태그 > → 수정 저장.
 */
export default function ReviewStep({ form, onEdit }: { form: RecordForm; onEdit: (step: RecordStep) => void }) {
  const headline = form.headline.trim();
  const detail = form.detail.trim();
  const isPublic = form.visibility === "PUBLIC";
  const meta = recordPlaceMeta(form.selectedPlace?.category_name, form.address, form.selectedPlace?.address_name);
  const menus = form.menus.filter((item) => item.name.trim());
  const hasTags = form.tags.length + form.visitConditions.length > 0;
  const canEditPlace = form.steps.includes("place");

  const placeCard = (
    <div className="r-record-check r-record-check--place">
      {form.photos[0] ? (
        <img src={form.photos[0]} alt="" />
      ) : (
        <span className="r-record-check__empty" aria-hidden="true">
          <Icon name="fork" />
        </span>
      )}
      <span className="r-record-check__place">
        <b>{form.name}</b>
        {meta && <small>{meta}</small>}
      </span>
      {canEditPlace && (
        <button type="button" className="r-record-check__edit" onClick={() => onEdit("place")} aria-label="장소 수정">
          수정
          <Icon name="chevron" />
        </button>
      )}
    </div>
  );

  // 수정 화면의 한 줄 요약: 취향 태그와 매장 이용을 같은 # 칩(HashTag)으로 이어 둡니다.
  const tagChips = hasTags && (
    <div className="r-record-check__tags">
      {[...form.tags, ...form.visitConditions].map((tag) => (
        <HashTag key={tag} tag={tag} />
      ))}
    </div>
  );

  if (form.isEditing) {
    return (
      <section className="r-record-step r-record-step--edit" aria-label="내 기록 수정">
        <p className="r-info-note">
          <Icon name="info" />
          내가 작성한 기록만 수정할 수 있어요.
        </p>
        {placeCard}

        <div className="r-record-edit-part">
          <CardHead title={`사진 (${form.photos.length}장)`} onEdit={() => onEdit("media")} editLabel="사진 변경" />
          {form.photos.length > 0 && (
            <div className="r-record-check__photos is-wide">
              {form.photos.slice(0, PREVIEW_PHOTO_LIMIT).map((photo, index) => (
                <img key={`${photo.slice(-24)}-${index}`} src={photo} alt="" />
              ))}
            </div>
          )}
        </div>

        {menus.length > 0 && (
          <div className="r-record-edit-part">
            <b className="r-record-edit-part__title">메뉴</b>
            {menus.map((item, index) => (
              <button
                type="button"
                key={`${item.name}-${index}`}
                className="r-record-edit-menu"
                onClick={() => onEdit("media")}
              >
                {item.photo ? (
                  <img src={item.photo} alt="" />
                ) : (
                  <span className="r-record-check__empty" aria-hidden="true">
                    <Icon name="fork" />
                  </span>
                )}
                <span>
                  <b>{item.name}</b>
                  {item.price && <small>{formatWon(Number(item.price.replace(/\D/g, "")))}</small>}
                </span>
                <Icon name="chevron" />
              </button>
            ))}
          </div>
        )}

        <div className="r-record-edit-part">
          <b className="r-record-edit-part__title">기록 이유</b>
          <button type="button" className="r-record-edit-reason" onClick={() => onEdit("story")}>
            <span>{form.reason || "한 줄 추천을 남겨 주세요."}</span>
            {/* 4단계와 같이 한 줄 추천과 자세한 이야기를 따로 셉니다. */}
            <small>
              한 줄 {form.headline.length} / {HEADLINE_MAX} · 이야기 {form.detail.length} / {DETAIL_MAX}
            </small>
          </button>
        </div>

        <button type="button" className="r-record-edit-part r-record-edit-tags" onClick={() => onEdit("taste")}>
          <b className="r-record-edit-part__title">태그</b>
          <span>
            {tagChips || <small>고른 태그가 없어요</small>}
            <Icon name="chevron" />
          </span>
        </button>
      </section>
    );
  }

  return (
    <section className="r-record-step" aria-label="기록 확인">
      <RecordStepTitle
        lead={
          <>
            장소, 사진, 이유, 태그를 확인하고
            <br />
            필요한 내용은 각 단계에서 수정할 수 있어요.
          </>
        }
      >
        기록을 저장하기 전,
        <br />
        내용을 확인해 주세요.
      </RecordStepTitle>

      {placeCard}

      <div className="r-record-check">
        <CardHead icon="pencil" title={`사진 ${form.photos.length}장`} onEdit={() => onEdit("media")} />
        {form.photos.length > 0 && (
          <div className="r-record-check__photos">
            {form.photos.slice(0, PREVIEW_PHOTO_LIMIT).map((photo, index) => (
              <img key={`${photo.slice(-24)}-${index}`} src={photo} alt="" />
            ))}
          </div>
        )}
      </div>

      {menus.length > 0 && (
        <div className="r-record-check">
          <CardHead icon="fork" title={`추천 메뉴 ${menus.length}개`} onEdit={() => onEdit("media")} />
          <ul className="r-record-check__menus">
            {menus.map((item, index) => (
              <li key={`${item.name}-${index}`}>
                <b>{item.name.trim()}</b>
                {item.price && <span>{formatWon(Number(item.price.replace(/\D/g, "")))}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="r-record-check">
        <CardHead
          icon="pencil"
          title="기록 이유"
          // 기록 완료 화면(RecordDone)과 같은 이름·색의 공개 범위 알약입니다.
          badge={
            <span className={`r-record-done__badge is-small ${isPublic ? "is-public" : ""}`}>
              {isPublic ? "공개" : "나만 보기"}
            </span>
          }
          onEdit={() => onEdit("story")}
        />
        <p className="r-record-check__quote">
          {headline ? <>&ldquo;{headline}&rdquo;</> : "한 줄 추천을 남겨 주세요."}
        </p>
        {detail && <p className="r-record-check__detail">{detail}</p>}
      </div>

      <div className="r-record-check">
        <CardHead icon="tag" title="태그" onEdit={() => onEdit("taste")} />
        {/* 최종 확인은 칩을 한데 늘어놓지 않고 맛객 프로필의 취향 태그처럼 분류별 줄(매장 이용은 맨 아래)로 묶습니다. */}
        {hasTags ? (
          <TasteGroups tags={[...form.tags, ...form.visitConditions]} />
        ) : (
          <p className="r-record-check__quote">고른 태그가 없어요.</p>
        )}
      </div>
    </section>
  );
}
