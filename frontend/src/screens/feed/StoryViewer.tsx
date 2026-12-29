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
import TasterReportSheet from "../tasters/TasterReportSheet";
import { type FeedRecord, type StoryGroup } from "./feedRecords";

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
 * 화면 왼쪽을 누르면 이전, 오른쪽을 누르면 다음 기록입니다. 받은 마지막 맛객 다음엔 서버에서 다음 묶음을 받아 이어 보고(hasMore),
 * 더 없으면 닫힙니다. groups는 피드 화면이 받아 둔 스토리 줄(넘겨 볼 기록이 있는 맛객)이고 보는 동안에는 뒤에 붙기만 합니다.
 */
export default function StoryViewer({
  groups,
  startGroup,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onSeen,
  onClose,
}: {
  groups: StoryGroup[];
  startGroup: number;
  /** 서버에 넘겨 볼 맛객이 더 있을 수 있는지(FeedScreen hasMorePlayable) */
  hasMore: boolean;
  isLoadingMore: boolean;
  /** 다음 묶음(20명)을 받아 groups 뒤에 붙입니다(useStoryGroups loadMore). */
  onLoadMore: () => void;
  /** 기록을 띄울 때마다 한 번 부릅니다(서버에 본 기록으로 남김). */
  onSeen: (record: FeedRecord) => void;
  onClose: () => void;
}) {
  const { likedPlaceIds, reportedTasterIds, isMyTasterId, actions } = useAppData();
  // 신고 시트를 연 기록(연 동안 넘김을 멈추고, 그 사이 다른 기록으로 바뀌지 않게 대상을 잡아 둠)
  const [reportTarget, setReportTarget] = useState<{ tasterId: string; tasterName: string; placeId: string } | null>(
    null,
  );
  const myRecordIds = useMyRecordIds();
  const [position, setPosition] = useState({ group: startGroup, item: 0 });
  const [isPaused, setIsPaused] = useState(false);
  // 받은 마지막 맛객을 다 봤고 다음 묶음을 기다리는 중인지
  const [isWaitingForMore, setIsWaitingForMore] = useState(false);
  // 지금 사진을 잘리지 않게 전체로 보여 줄지(shouldShowWhole). 사진을 불러온 뒤 비율로 정합니다.
  const [isPhotoWhole, setIsPhotoWhole] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pressedAt = useRef(0);
  const lastSeenKey = useRef<string | null>(null);
  const requestedAtCount = useRef(-1);
  const group = groups[position.group];
  const record = group?.records[position.item];

  function next() {
    if (!group) return onClose();
    if (position.item + 1 < group.records.length) setPosition({ group: position.group, item: position.item + 1 });
    else if (position.group + 1 < groups.length) setPosition({ group: position.group + 1, item: 0 });
    else if (hasMore) setIsWaitingForMore(true);
    else onClose();
  }

  // 받은 마지막 맛객을 열면 다음 묶음을 미리 받습니다(받은 개수마다 한 번, 실패하면 다시 묻지 않고 끝에서 닫음).
  useEffect(() => {
    if (!hasMore || position.group < groups.length - 1 || requestedAtCount.current === groups.length) return;
    requestedAtCount.current = groups.length;
    onLoadMore();
  }, [hasMore, position.group, groups.length, onLoadMore]);

  // 마지막 맛객을 다 봤을 때 다음 묶음이 붙으면 이어 보고, 받기가 끝났는데 더 볼 맛객이 없으면(실패 포함) 닫습니다.
  useEffect(() => {
    if (!isWaitingForMore) return;
    if (position.group + 1 < groups.length) {
      setIsWaitingForMore(false);
      setPosition({ group: position.group + 1, item: 0 });
    } else if (!isLoadingMore) onClose();
  }, [isWaitingForMore, position.group, groups.length, isLoadingMore, onClose]);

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

  // 띄운 기록은 서버에 본 기록으로 남깁니다. 닫으면 피드가 스토리 줄을 다시 받아, 안 본 기록만 이어서 보이고 다 보면 링이 꺼집니다.
  // 맛객 프로필이 도착해 묶음이 새로 만들어져도 같은 기록을 두 번 남기지 않게 마지막으로 남긴 기록을 기억합니다.
  useEffect(() => {
    if (!record || lastSeenKey.current === record.key) return;
    lastSeenKey.current = record.key;
    onSeen(record);
  }, [record, onSeen]);

  // 보는 동안 묶음은 뒤에 붙기만 하므로(FeedScreen) 위치가 사라지는 일은 없지만, 빈 묶음이 넘어오면 빈 화면 대신 닫습니다.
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
      await actions.chooseLike(place.id, place);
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
                className={isPaused || reportTarget ? "is-paused" : ""}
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
          {/* 신고(맛집 상세·피드 ⋯ 메뉴와 같은 신고 시트): 내 기록과 이미 신고해 확인 중인 맛객에게는 두지 않습니다(2026-12-29 사용자 결정). */}
          {!isMyTasterId(group.tasterId) && !reportedTasterIds.includes(group.tasterId) && (
            <button
              type="button"
              className="r-icon-button"
              aria-label={`${group.name} 기록 신고하기`}
              onClick={() => setReportTarget({ tasterId: group.tasterId, tasterName: group.name, placeId: place.id })}
            >
              <Icon name="alert" />
            </button>
          )}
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
      {reportTarget && <TasterReportSheet {...reportTarget} onClose={() => setReportTarget(null)} />}
    </div>,
    document.body,
  );
}
