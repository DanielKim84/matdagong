import { useEffect, useRef, useState } from "react";
import Icon from "../../components/Icon";
import PaginationDots from "../../components/PaginationDots";
import { MAX_ORIGINAL_PHOTO_MB } from "../../services/photos";
import { PHOTO_RULES } from "../../models/appRules";
import { MAX_MENUS, MAX_PHOTOS, MENU_NAME_MAX, formatPriceInput, isMenuStarted } from "./recordModel";
import RecordStepTitle from "./RecordStepTitle";
import type { RecordForm } from "./useRecordForm";

const PHOTO_ACCEPT = PHOTO_RULES.imageTypes.join(",");

/**
 * 2단계 · 사진과 메뉴(보드 11-02): 위쪽 큰 사진 넘기기(첫 장에 코랄 "대표 사진", 나머지 장은 오른쪽 아래 "대표로 지정"),
 * 그 아래 페이지 점과 작은 미리보기 줄(삭제 x · 끝에 + 추가), 연한 코랄 상자 "대표 메뉴 (최대 5개 · 추천하고 싶은 것만)"와
 * "+ 메뉴 추가", 메뉴마다 왼쪽 사진 한 장 · 메뉴명 · 가격입니다.
 * 보드에는 없는 미리보기 줄을 점 아래에 더 둡니다. 사진을 올린 뒤에도 큰 칸에 "사진 더 추가"만 남아 올라가지 않은 것처럼
 * 보였기 때문입니다(2026-11-30). 사진을 새로 올리면 큰 사진이 첫 새 사진으로 넘어갑니다.
 * 사진이 있어도 처음 큰 추가 칸처럼 큰 사진을 누르면 사진을 더 고르고, 오른쪽 위 흰 알약 "+ 사진 추가 N/10"으로 알립니다.
 * 메뉴는 이름·가격·사진 중 하나라도 채우면 셋 다 있어야 합니다(recordValidation menuStepError, 서버 MenuInput과 같은 규칙).
 * 그래서 메뉴 사진은 지우는 버튼 없이 사진 칸을 다시 눌러 바꾸고, 빠진 칸은 코랄로 표시합니다.
 */
export default function MediaStep({ form }: { form: RecordForm }) {
  const { photos, menus } = form;
  const track = useRef<HTMLDivElement>(null);
  const [slide, setSlide] = useState(0);
  const canAddPhoto = photos.length < MAX_PHOTOS;
  const activeSlide = Math.min(slide, Math.max(photos.length - 1, 0));
  const shownPhotoCount = useRef(photos.length);

  // 사진이 늘면(새로 올림) 첫 새 사진으로 넘깁니다. 지울 때와 대표 지정 때는 장수가 같거나 줄어 넘기지 않습니다.
  useEffect(() => {
    if (photos.length > shownPhotoCount.current) scrollToSlide(shownPhotoCount.current);
    shownPhotoCount.current = photos.length;
  }, [photos.length]);

  function syncSlide() {
    const element = track.current;
    if (element?.clientWidth) setSlide(Math.round(element.scrollLeft / element.clientWidth));
  }
  function scrollToSlide(index: number) {
    const element = track.current;
    if (element) element.scrollTo({ left: index * element.clientWidth, behavior: "smooth" });
    // 점·미리보기 표시는 넘기기가 끝나기를 기다리지 않고 바로 옮깁니다(넘기는 중 scroll 이벤트가 다시 맞춤).
    setSlide(index);
  }

  const addPhotoInput = (
    <input
      className="visually-hidden"
      type="file"
      accept={PHOTO_ACCEPT}
      multiple
      disabled={form.isBusy || form.isSaving}
      onChange={(event) => void form.addPhotos(event)}
    />
  );

  return (
    <section className="r-record-step" aria-label="사진과 메뉴">
      <RecordStepTitle lead="이곳을 잘 보여주는 사진과 추천하고 싶은 대표 메뉴를 남겨 주세요.">
        2 · 사진과 메뉴
      </RecordStepTitle>

      <div className="r-record-cover">
        <div
          className="r-record-cover__track"
          ref={track}
          onScroll={syncSlide}
          aria-label={`사진 ${photos.length}/${MAX_PHOTOS}장`}
        >
          {photos.map((photo, index) => (
            <div className="r-record-cover__slide" key={`${photo.slice(-24)}-${index}`}>
              {/* 큰 사진을 누르면 사진을 더 고릅니다. 안의 "대표로 지정" 버튼은 label이 가로채지 않습니다. */}
              {canAddPhoto ? (
                <label className={`r-record-cover__pick ${form.isBusy ? "is-busy" : ""}`}>
                  <img className="r-record-cover__image" src={photo} alt={`사진 ${index + 1}`} loading="lazy" />
                  <span className="r-record-cover__more" aria-hidden="true">
                    <Icon name="plus" />
                    {form.isBusy ? "준비 중" : `사진 추가 ${photos.length}/${MAX_PHOTOS}`}
                  </span>
                  {addPhotoInput}
                </label>
              ) : (
                <img className="r-record-cover__image" src={photo} alt={`사진 ${index + 1}`} loading="lazy" />
              )}
              {index === 0 ? (
                <span className="r-record-cover__badge">대표 사진</span>
              ) : (
                <button
                  type="button"
                  className="r-record-cover__make-cover"
                  aria-label={`사진 ${index + 1}을 대표 사진으로 지정`}
                  onClick={() => {
                    form.makeCoverPhoto(index);
                    scrollToSlide(0);
                  }}
                >
                  <Icon name="crown" />
                  대표로 지정
                </button>
              )}
            </div>
          ))}
          {!photos.length && (
            <label className={`r-record-cover__slide r-record-cover__add ${form.isBusy ? "is-busy" : ""}`}>
              <Icon name="camera" />
              <b>{form.isBusy ? "사진 준비 중…" : "사진 추가"}</b>
              {/* 장수·용량 한도를 고르기 전에 알립니다(넘으면 그 사진만 빼고 올림, useRecordPhotos). */}
              <small>
                최대 {MAX_PHOTOS}장 · 한 장 {MAX_ORIGINAL_PHOTO_MB}MB 이하
              </small>
              <small>첫 사진이 대표 사진이 돼요</small>
              {addPhotoInput}
            </label>
          )}
        </div>
        {photos.length > 1 && (
          <PaginationDots activeIndex={activeSlide} total={photos.length} onSelect={scrollToSlide} label="사진" />
        )}
        {photos.length > 0 && (
          <div className="r-record-cover__thumbs" aria-label={`올린 사진 ${photos.length}/${MAX_PHOTOS}장`}>
            {photos.map((photo, index) => (
              <div
                className={`r-record-cover__thumb ${index === activeSlide ? "is-active" : ""}`}
                key={`${photo.slice(-24)}-${index}`}
              >
                <button
                  type="button"
                  className="r-record-cover__thumb-image"
                  aria-label={`사진 ${index + 1} 보기`}
                  aria-pressed={index === activeSlide}
                  onClick={() => scrollToSlide(index)}
                >
                  <img src={photo} alt="" loading="lazy" />
                  {index === 0 && <span className="r-record-cover__thumb-badge">대표</span>}
                </button>
                <button
                  type="button"
                  className="r-record-cover__thumb-remove"
                  aria-label={`사진 ${index + 1} 지우기`}
                  disabled={form.isBusy || form.isSaving}
                  onClick={() => void form.removePhotoAt(index)}
                >
                  <Icon name="close" />
                </button>
              </div>
            ))}
            {canAddPhoto && (
              <label className={`r-record-cover__thumb-add ${form.isBusy ? "is-busy" : ""}`}>
                <Icon name="plus" />
                <small>{form.isBusy ? "준비 중" : `${photos.length}/${MAX_PHOTOS}`}</small>
                {addPhotoInput}
              </label>
            )}
          </div>
        )}
      </div>

      <div className="r-record-menus">
        <div className="r-record-menus__head">
          <b>
            대표 메뉴 <small>(최대 {MAX_MENUS}개 · 추천하고 싶은 것만)</small>
          </b>
          {menus.length < MAX_MENUS && (
            // 지금 줄에 메뉴 이름을 적어야 새 줄을 더할 수 있어, 그 전에는 흐리게 막습니다(useRecordMenus.canAddMenu).
            <button type="button" className="r-record-menus__add" onClick={form.addMenu} disabled={!form.canAddMenu}>
              <Icon name="plus" />
              메뉴 추가
            </button>
          )}
        </div>
        {menus.map((item, index) => {
          const photoInput = (
            <input
              className="visually-hidden"
              type="file"
              accept={PHOTO_ACCEPT}
              aria-label={`메뉴 ${index + 1} 사진`}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void form.setMenuPhoto(index, file);
              }}
            />
          );
          // 채우기 시작한 줄에서 빠진 칸을 코랄로 표시합니다(다음 단계로 넘어갈 때 menuStepError가 막음).
          const isStarted = isMenuStarted(item);
          const isNameMissing = isStarted && !item.name.trim();
          const isPriceMissing = isStarted && !item.price;
          // 사진을 읽는 동안은 "준비 중"으로 두고 빠진 칸 표시를 하지 않습니다(그동안 "다음"은 막힘, useRecordMenus).
          const isPhotoLoading = form.loadingPhotoIndexes.includes(index);
          const isPhotoMissing = isStarted && !item.photo && !isPhotoLoading;
          return (
            <div className="r-record-dish" key={index}>
              <label
                className={`r-record-dish__photo ${isPhotoMissing ? "is-missing" : ""} ${isPhotoLoading ? "is-busy" : ""}`}
              >
                {item.photo ? (
                  <>
                    <img src={item.photo} alt="" />
                    <span className="r-record-dish__photo-change">{isPhotoLoading ? "준비 중" : "바꾸기"}</span>
                  </>
                ) : (
                  <>
                    <Icon name="camera" />
                    <small>{isPhotoLoading ? "준비 중" : "사진"}</small>
                  </>
                )}
                {photoInput}
              </label>
              <div className="r-record-dish__fields">
                <label>
                  <span>메뉴명</span>
                  <input
                    className={isNameMissing ? "is-missing" : ""}
                    aria-invalid={isNameMissing}
                    value={item.name}
                    maxLength={MENU_NAME_MAX}
                    placeholder="예: 들기름국수"
                    onChange={(event) => form.updateMenu(index, { name: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && index === menus.length - 1 && form.canAddMenu) {
                        event.preventDefault();
                        form.addMenu();
                      }
                    }}
                  />
                </label>
                <label>
                  <span>가격</span>
                  <span className="r-record-dish__price">
                    <input
                      className={isPriceMissing ? "is-missing" : ""}
                      aria-invalid={isPriceMissing}
                      type="text"
                      inputMode="numeric"
                      value={item.price}
                      placeholder="예: 8,500"
                      onChange={(event) => form.updateMenu(index, { price: formatPriceInput(event.target.value) })}
                    />
                    <i>원</i>
                  </span>
                </label>
              </div>
              {(menus.length > 1 || item.name || item.price || item.photo) && (
                <button
                  type="button"
                  className="r-icon-button r-record-dish__remove"
                  aria-label={`메뉴 ${index + 1} 지우기`}
                  onClick={() => void form.removeMenu(index)}
                >
                  <Icon name="close" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
