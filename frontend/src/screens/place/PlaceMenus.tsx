import Icon from "../../components/Icon";
import { formatAge, formatWon, monthsSince } from "../../utils/format";
import { photoIndexOf, recordMenus, type PlacePhoto, type PlaceRecord } from "./placeRecords";

/**
 * 이만큼 지난 메뉴가 있으면 목록 아래에 "가격이 바뀌었을 수 있어요" 안내를 붙입니다. 기록일은 맛객이 이름·가격을 적은
 * 날(서버 restaurant_record_menus.checked_dt)이라 공개 설정만 바꿔서는 새로워지지 않습니다.
 */
const STALE_MENU_MONTHS = 6;

/**
 * 대표 메뉴(보드 09-03): 메뉴마다 옅은 테두리 상자에 사진 · 이름 · 가격 · >. 사진이 있으면 눌러 크게 봅니다. 고른 맛객의 메뉴입니다.
 * 가격 옆 "N개월 전 기록"과 오래된 메뉴 안내는 보드에 없는 추가입니다(장소 정보 최신성 첫걸음, 2026-12-08).
 */
export default function PlaceMenus({
  record,
  photos,
  onOpenPhoto,
}: {
  record: PlaceRecord;
  /** 이 맛객의 사진(사진 보기와 같은 순서) */
  photos: PlacePhoto[];
  onOpenPhoto: (index: number) => void;
}) {
  const menus = recordMenus(record);
  if (!menus.length) return null;
  const hasStaleMenu = menus.some((menu) => (monthsSince(menu.checkedAt) ?? 0) >= STALE_MENU_MONTHS);
  return (
    <section className="r-place-section" aria-labelledby="place-menus-title">
      <h2 className="r-place-section__title" id="place-menus-title">
        대표 메뉴
      </h2>
      <ul className="r-place-record__menus">
        {menus.map((menu, index) => {
          const photoIndex = photoIndexOf(photos, menu.photo);
          const age = formatAge(menu.checkedAt);
          const label = (
            <span className="r-place-record__menu-text">
              <span>{menu.name}</span>
              {(menu.price != null || age) && (
                <span className="r-place-record__menu-meta">
                  {menu.price != null && <b>{formatWon(menu.price)}</b>}
                  {age && <small>{age} 기록</small>}
                </span>
              )}
            </span>
          );
          return (
            <li key={`${menu.name}-${index}`}>
              {photoIndex >= 0 && menu.photo ? (
                <button
                  type="button"
                  onClick={() => onOpenPhoto(photoIndex)}
                  aria-label={`${menu.name} 사진 크게 보기`}
                >
                  <img className="r-place-record__menu-photo" src={menu.photo} alt="" loading="lazy" decoding="async" />
                  {label}
                  <Icon name="chevron" />
                </button>
              ) : (
                <div>
                  <span className="r-place-record__menu-photo is-empty" aria-hidden="true">
                    <Icon name="fork" />
                  </span>
                  {label}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {hasStaleMenu && <p className="r-place-note">{STALE_MENU_MONTHS}개월이 지난 메뉴는 가격이 바뀌었을 수 있어요.</p>}
    </section>
  );
}
