import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAppData } from "../../app/AppData";
import { useMyRecordIds } from "../../app/useMyRecordIds";
import { go } from "../../app/navigation";
import { Avatar } from "../../components/BrandAssets";
import Icon from "../../components/Icon";
import PlaceThumb from "../../components/PlaceThumb";
import { useModalLock } from "../../hooks/useModalLock";
import { formatRelativeTime } from "../../utils/format";
import { sharePlaceWithNotice } from "../../utils/placeLinks";
import { type StoryGroup } from "./feedRecords";

/** 사진이 화면보다 이 비율 넘게 가로로 넓으면(가로·정사각 사진) 꽉 채우지 않고 전체를 보여 줍니다. */
const WHOLE_PHOTO_RATIO = 1.25;

/** 꾹 눌러 넘김을 멈췄다가 뗀 것으로 보는 시간입니다. 이보다 오래 누르면 뗄 때 이전·다음으로 넘기지 않습니다. */
const HOLD_MS = 300;

/** 사진 가로세로 비율이 화면보다 많이 넓은지 봅니다. 화면 크기를 모르면 꽉 채웁니다. */
function shouldShowWhole(image: HTMLImageElement): boolean {
  const box = image.parentElement?.getBoundingClientRect();
  if (!box?.height || !image.naturalHeight) return false;
  return image.naturalWidth / image.naturalHeight / (box.width / box.height) > WHOLE_PHOTO_RATIO;
}

/**
 * 전체 화면 스토리 뷰어입니다. 진행 막대가 다 차면 다음 기록으로 넘어가고,
 * 화면 왼쪽을 누르면 이전, 오른쪽을 누르면 다음 기록입니다. 마지막 맛객 다음엔 닫힙니다.
 */
export default function StoryViewer({
  groups,
  startGroup,
  onSeen,
  onClose,
}: {
  groups: StoryGroup[];
  startGroup: number;
  onSeen: (tasterId: string, recordKey: string) => void;
  onClose: () => void;
}) {
  const { likedPlaceIds, actions } = useAppData();
  const myRecordIds = useMyRecordIds();
  const [position, setPosition] = useState({ group: startGroup, item: 0 });
  const [isPaused, setIsPaused] = useState(false);
  // 지금 사진을 잘리지 않게 전체로 보여 줄지(shouldShowWhole). 사진을 불러온 뒤 비율로 정합니다.
  const [isPhotoWhole, setIsPhotoWhole] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pressedAt = useRef(0);
  const group = groups[position.group];
  const record = group?.records[position.item];

  function next() {
    if (!group) return onClose();
    if (position.item + 1 < group.records.length) setPosition({ group: position.group, item: position.item + 1 });
    else if (position.group + 1 < groups.length) setPosition({ group: position.group + 1, item: 0 });
    else onClose();
  }

  function previous() {
    if (position.item > 0) setPosition({ group: position.group, item: position.item - 1 });
    else if (position.group > 0) {
      const previousGroup = groups[position.group - 1];
      setPosition({ group: position.group - 1, item: previousGroup.records.length - 1 });
    }
  }

  // 뒤 화면 스크롤 잠금·Esc 닫기·포커스 복원. 키 처리는 훅이 최신 함수를 부르므로 매번 새로 넘겨도 됩니다.
  useModalLock(onClose, {
    initialFocus: closeRef,
    onKeyDown: (event) => {
      if (event.key === "ArrowRight") next();
      else if (event.key === "ArrowLeft") previous();
    },
  });

  // 본 기록은 맛객별로 기억합니다. 다음에 열면 안 본 기록만 이어서 보이고, 다 보면 링이 꺼집니다.
  useEffect(() => {
    if (group && record) onSeen(group.tasterId, record.key);
  }, [group, record, onSeen]);

  // 묶음은 열 때 고정하므로(FeedScreen) 위치가 사라지는 일은 없지만, 빈 묶음이 넘어오면 빈 화면 대신 닫습니다.
  useEffect(() => {
    if (!record) onClose();
  }, [record, onClose]);

  // 다음 사진을 불러오기 전까지 앞 사진의 "전체 보기"가 남아 있으면 세로 사진이 잠깐 작게 보였다가 커지므로 기록마다 처음으로 돌립니다.
  useEffect(() => {
    setIsPhotoWhole(false);
  }, [record?.photo]);

  if (!group || !record) return null;
  const { place, taster } = record;
  const isLiked = likedPlaceIds.includes(place.id);
  // 내 기록이 있는 곳은 하트를 쓰지 않으므로 숨깁니다(useMyRecordIds).
  const hasMyRecord = myRecordIds.has(place.id);
  const when = formatRelativeTime(taster.recordedAt);
  // 화면 왼쪽·오른쪽을 누르고 있는 동안에는 넘김을 멈춥니다. 오래 눌렀다 떼면 이어 보던 기록에 머뭅니다(tapTo).
  const holdToPause = {
    onPointerDown: () => {
      pressedAt.current = Date.now();
      setIsPaused(true);
    },
    onPointerUp: () => setIsPaused(false),
    onPointerLeave: () => setIsPaused(false),
  };

  /** 짧게 누른 것만 넘김으로 칩니다(키보드로 누르면 pointerdown이 없어 늘 넘깁니다). */
  function tapTo(move: () => void) {
    return () => {
      const heldMs = pressedAt.current ? Date.now() - pressedAt.current : 0;
      pressedAt.current = 0;
      if (heldMs < HOLD_MS) move();
    };
  }

  async function chooseLike() {
    // 하트 선택 시트가 떠 있고 저장하는 동안에는 넘김을 멈춥니다.
    setIsPaused(true);
    try {
      await actions.chooseLike(place.id);
    } finally {
      setIsPaused(false);
    }
  }

  return createPortal(
    <div className="r-feed-story" role="dialog" aria-modal="true" aria-label={`${group.name}의 기록 스토리`}>
      <div className="r-feed-story__media" aria-hidden="true">
        {record.photo ? (
          // 같은 사진을 흐리게 깔고 그 위에 사진을 둡니다. 화면 비율과 비슷한 세로 사진은 보드 07-02처럼 꽉 채우고,
          // 가로·정사각 사진은 꽉 채우면 가운데만 크게 남아 무슨 사진인지 모르게 되므로 잘리지 않게 전체를 보여 줍니다(2026-11-30).
          <>
            <img className="r-feed-story__backdrop" src={record.photo} alt="" decoding="async" />
            <img
              key={record.photo}
              className={`r-feed-story__photo ${isPhotoWhole ? "is-whole" : ""}`}
              src={record.photo}
              alt=""
              decoding="async"
              onLoad={(event) => setIsPhotoWhole(shouldShowWhole(event.currentTarget))}
            />
          </>
        ) : (
          <PlaceThumb place={place} fallback="icon" />
        )}
      </div>
      <div className="r-feed-story__scrim-top" aria-hidden="true" />
      <div className="r-feed-story__scrim-bottom" aria-hidden="true" />

      <div className="r-feed-story__bars" aria-hidden="true">
        {group.records.map((item, index) => (
          <span key={item.key} className={index < position.item ? "is-done" : ""}>
            {index === position.item && (
              <i
                key={`${position.group}-${position.item}`}
                className={isPaused ? "is-paused" : ""}
                onAnimationEnd={next}
              />
            )}
          </span>
        ))}
      </div>

      <header className="r-feed-story__head">
        <button
          type="button"
          className="r-feed-story__author"
          onClick={() => {
            onClose();
            go("profile", group.tasterId);
          }}
        >
          <Avatar src={group.avatar} name={group.name} variant={group.variant} />
          <span>
            <b>{group.name}</b>
            {when && <small>{when}</small>}
          </span>
        </button>
        <span className="r-feed-story__tools">
          {!hasMyRecord && (
            <button
              type="button"
              className={`r-icon-button r-feed-story__like${isLiked ? " is-on" : ""}`}
              aria-label={isLiked ? "하트 풀기" : "가볼 곳에 저장"}
              aria-pressed={isLiked}
              onClick={() => void chooseLike()}
            >
              <Icon name="heart" filled={isLiked} />
            </button>
          )}
          <button
            type="button"
            className="r-icon-button"
            aria-label={`${place.name} 공유`}
            onClick={() => void sharePlaceWithNotice(place, actions.notify)}
          >
            <Icon name="share" />
          </button>
          <button
            type="button"
            ref={closeRef}
            className="r-icon-button r-feed-story__close"
            aria-label="스토리 닫기"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </span>
      </header>

      <button
        type="button"
        className="r-feed-story__tap r-feed-story__tap--prev"
        aria-label="이전 기록"
        onClick={tapTo(previous)}
        {...holdToPause}
      >
        <span className="r-feed-story__arrow" aria-hidden="true">
          <Icon name="back" />
        </span>
      </button>
      <button
        type="button"
        className="r-feed-story__tap r-feed-story__tap--next"
        aria-label="다음 기록"
        onClick={tapTo(next)}
        {...holdToPause}
      >
        <span className="r-feed-story__arrow" aria-hidden="true">
          <Icon name="chevron" />
        </span>
      </button>

      {/* 아래: 큰 가게 이름과 맛객이 남긴 이야기, "맛집 보기" 한 버튼(보드 07-02) */}
      <div className="r-feed-story__panel">
        <h2 className="r-feed-story__place">{place.name}</h2>
        {taster.note && <p className="r-feed-story__quote">{taster.note}</p>}
        <button
          type="button"
          className="r-button r-button--primary r-button--block"
          onClick={() => {
            onClose();
            go("place", place.id);
          }}
        >
          <Icon name="utensils" />
          맛집 보기
        </button>
      </div>
    </div>,
    document.body,
  );
}
