import { useState } from "react";
import { useAppData } from "../../app/AppData";
import { useGuest } from "../../app/guestAccess";
import HashTag from "../../components/HashTag";
import Icon from "../../components/Icon";
import type { Place } from "../../models/place";
import PlaceMiniMap from "./PlaceMiniMap";
import { avoidedConditionCounts } from "./placeRecords";
import { isKakaoOnlyPlaceId } from "./kakaoPlaceDetail";
import PlaceReportScreen, { type MenuTaster } from "./PlaceReportScreen";

/**
 * 모든 맛객이 함께 보는 가게 "위치"(보드 09-04): 주소와 복사, 전화와 코랄 동그라미 걸기 버튼, 작은 위치 지도,
 * 고른 맛객이 남긴 이용 정보 칩과 그 아래 내 피하고 싶은 조건 안내, 맨 아래 전체 폭 "정보 제보"입니다. 보드의
 * "카카오맵에서 보기 | 길찾기"는 아래 고정 버튼 줄(바로가기 · 길찾기, PlaceDetailScreen)과 같은 기능이라 두지 않습니다(2026-11-30).
 * 피하고 싶은 조건 안내: 내가 피하는 조건을 고른 맛객이 있는데도 빼는 기준에 못 미쳐 보이는 맛집이 "왜 보이지?" 싶지 않게,
 * 조건마다 "맛객 N명 중 M명이 골랐어요"와 빼는 기준 한 줄을 작게 보여 줍니다(2026-12-15 사용자 결정, 목록 카드에는 두지 않음:
 * 조건이 많으면 카드 모양이 깨짐). 내 지도·최근 본 곳에서 연 맛집은 기준을 넘었어도 열리므로 숫자는 그대로 보여 줍니다.
 * 맛다공에 아직 없는 카카오 가게(kakao:…)는 서버가 제보를 받을 장소가 없어(PlaceReportService 404) 공유 버튼처럼 제보도 숨깁니다.
 */
export default function PlaceInfo({
  place,
  conditions,
  menuTaster,
}: {
  place: Place;
  conditions: string[];
  /** 정보 제보의 메뉴·가격을 받을 맛객(대표 메뉴가 보이는 남의 기록일 때만) */
  menuTaster: MenuTaster | null;
}) {
  const { actions, myProfile, avoidRuleText } = useAppData();
  const guest = useGuest();
  const [isReportOpen, setIsReportOpen] = useState(false);
  const phone = place.providerPhone?.trim();
  const altAddress = [place.roadAddress, place.lotAddress].find((address) => address && address !== place.address);

  const avoided = avoidedConditionCounts(place, myProfile?.excludedTags ?? []);

  const notify = (message: string) => actions.notify({ kind: "info", title: "맛다공에서 알려드려요", message });

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(place.address);
      notify("주소를 복사했어요.");
    } catch {
      notify("주소를 길게 눌러 복사해 주세요.");
    }
  }

  return (
    <>
      <section className="r-place-section r-place-location" aria-labelledby="place-info-title">
        <h2 className="r-place-section__title" id="place-info-title">
          위치
        </h2>
        <div className="r-place-info__row">
          <Icon name="pin" />
          <span className="r-place-info__text">
            {place.address || "주소 정보가 없어요"}
            {altAddress && <small>{altAddress}</small>}
          </span>
          {place.address && (
            <button type="button" className="r-place-info__action" onClick={copyAddress} aria-label="주소 복사">
              <Icon name="copy" />
            </button>
          )}
        </div>
        <div className="r-place-info__row">
          <Icon name="phone" />
          {phone ? (
            <>
              <span className="r-place-info__text">{phone}</span>
              <a className="r-place-info__action is-call" href={`tel:${phone}`} aria-label={`전화 걸기 ${phone}`}>
                <Icon name="phone" />
              </a>
            </>
          ) : (
            <span className="r-place-info__text r-muted">전화번호 정보가 없어요</span>
          )}
        </div>

        <PlaceMiniMap place={place} className="r-place-location__map" />
      </section>

      {(conditions.length > 0 || avoided.length > 0) && (
        <section className="r-place-section" aria-labelledby="place-conditions-title">
          <h2 className="r-place-section__title" id="place-conditions-title">
            맛객이 남긴 이용 정보
          </h2>
          {conditions.length > 0 && (
            <div className="r-place-conditions">
              {/* 매장 이용 조건도 태그라 취향 태그와 같은 # 칩(HashTag)입니다. */}
              {conditions.map((condition) => (
                <HashTag key={condition} tag={condition} />
              ))}
            </div>
          )}
          {avoided.length > 0 && (
            <div className="r-place-avoided">
              <ul>
                {avoided.map((count) => (
                  <li key={count.condition}>
                    <Icon name="info" />
                    <span>
                      {/* 조건 이름마다 받침이 달라 은/는을 붙이지 않고 · 로 나눕니다. */}
                      피하고 싶은 조건 <b>{count.condition}</b> · 맛객 {count.total}명 중 {count.picked}명이 골랐어요
                    </span>
                  </li>
                ))}
              </ul>
              {avoidRuleText && <p>{avoidRuleText}</p>}
            </div>
          )}
        </section>
      )}

      {!isKakaoOnlyPlaceId(place.id) && (
        <div className="r-place-section r-place-report">
          <button
            type="button"
            className="r-button r-button--secondary r-button--block"
            // 로그인 없이 보기에서는 제보 대신 가입 안내 시트를 엽니다(app/GuestApp).
            onClick={() => (guest ? guest.openJoin() : setIsReportOpen(true))}
          >
            <Icon name="alert" />
            정보 제보
          </button>
        </div>
      )}
      {isReportOpen && (
        <PlaceReportScreen place={place} menuTaster={menuTaster} onClose={() => setIsReportOpen(false)} />
      )}
    </>
  );
}
