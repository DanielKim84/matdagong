import { useEffect, useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../app/AppData";
import GroupIcon, { tagGroupLook } from "../components/GroupIcon";
import Icon from "../components/Icon";
import Sheet from "../components/Sheet";
import SubScreen from "../components/SubScreen";
import { EmptyState } from "../components/ui";
import { useDiscardGuard } from "../hooks/useDiscardGuard";
import { LIST_RULES, TAG_RULES } from "../models/appRules";
import type { TagRequest, TagRequestInput } from "../models/community";
import {
  PROFILE_TASTE_GROUPS,
  sortGroupsByCatalog,
  TASTE_TAG_GROUP_LABELS,
  type TasteTagGroup,
} from "../models/tasteTags";
import { errorMessage, retryLaterMessage } from "../utils/errorMessage";
import { formatDotDate } from "../utils/format";

// 이름 길이는 태그 사전 이름 한도입니다(shared/app-rules.json, DB tag_name VARCHAR(30)).
// 설명은 서버가 300자까지 받지만 보드 17-04처럼 화면에서는 100자까지 받습니다.
const MAX_NAME_LENGTH = TAG_RULES.nameMax;
const MAX_REASON_LENGTH = 100;
/** 내 제안에 보여 줄 최근 제안 수입니다. 서버도 종류별로 이만큼만 돌려줍니다. */
const HISTORY_LIMIT = LIST_RULES.myTagRequestsMax;

const STATUS_LABELS: Record<TagRequest["status"], string> = {
  PENDING: "검토 중",
  APPROVED: "적용 완료",
  REJECTED: "미반영",
};
/** 자세히 보기에서 관리자 메모가 없을 때 상태별로 보여 줄 안내입니다. */
const STATUS_NOTES: Record<TagRequest["status"], string> = {
  PENDING: "관리자가 확인하고 있어요. 검토가 끝나면 이곳에서 결과를 볼 수 있어요.",
  APPROVED: "태그 목록에 추가됐어요. 이제 태그 고르기에서 고를 수 있어요.",
  REJECTED: "이번에는 태그 목록에 넣지 않기로 했어요.",
};
/** 제안 종류: 취향 태그(프로필 편집의 취향 태그에서 엶) · 매장 이용 조건(피하고 싶은 조건에서 엶) */
export type TagRequestKind = TagRequestInput["requestType"];

/** 종류마다 다른 문구입니다. 매장 이용 조건은 분류가 하나(VISIT)라 분류 칩을 고르지 않습니다. */
const COPY: Record<
  TagRequestKind,
  {
    title: string;
    photo: string;
    heading: [string, string];
    lead: [string, string];
    nameLabel: string;
    namePlaceholder: string;
    reasonPlaceholder: string;
    empty: string;
    emptyTitle: string;
    noun: string;
  }
> = {
  TAG: {
    title: "태그 제안",
    photo: "/assets/content/intro/cold-noodles.jpg",
    heading: ["새로운 태그를", "제안해 주세요."],
    lead: ["더 다양한 맛집을 찾을 수 있도록", "원하는 태그를 알려주세요."],
    nameLabel: "태그명",
    namePlaceholder: "예: 막국수",
    reasonPlaceholder: "이 태그가 어떤 의미인지 간단히 알려주세요.\n(예: 메밀로 만든 시원한 면 요리)",
    empty: "추가하고 싶은 태그를 적어 주세요.",
    emptyTitle: "아직 제안한 태그가 없어요",
    noun: "태그",
  },
  PLACE_INFO: {
    title: "조건 제안",
    // 음식이 아니라 매장(자리·공간)에 관한 제안이라 빈 가게 안 사진을 둡니다.
    photo: "/assets/content/intro/room-hd.jpg",
    heading: ["새로운 매장 이용 조건을", "제안해 주세요."],
    lead: ["주차·예약·좌석처럼 가게를 고를 때", "알아 두면 좋은 조건을 알려주세요."],
    nameLabel: "조건명",
    namePlaceholder: "예: 콘센트 있음",
    reasonPlaceholder: "어떤 가게에 붙이면 좋을지 간단히 알려주세요.\n(예: 노트북을 충전하며 오래 머물 수 있는 곳)",
    empty: "추가하고 싶은 매장 이용 조건을 적어 주세요.",
    emptyTitle: "아직 제안한 조건이 없어요",
    noun: "조건",
  },
};

/**
 * 태그 제안(보드 17-04, 전체 화면): 둥근 음식 사진 카드 위 "새로운 태그를 제안해 주세요.", 분류 칩(앞에 분류 색 원 아이콘),
 * 태그명 · 설명(선택, 0/100), "태그 제안하기", 내 제안(분류 알약 · 태그명 · 검토 상태 알약 · >)입니다.
 * 내 제안 줄을 누르면 자세히 보기 시트(분류 · 상태 · 제안한 날 · 설명 · 검토 결과)가 열립니다.
 * 프로필 편집의 취향 태그에서 kind="TAG"(취향 태그)로, 피하고 싶은 조건에서 kind="PLACE_INFO"(매장 이용 조건, 분류는 매장 이용 하나)로
 * 엽니다. 종류마다 문구가 다르고 내 제안도 그 종류만 보여 줍니다. 제안은 관리자가 검토한 뒤 사전에 넣습니다(바로 등록되지 않음).
 * 이름·설명을 쓰다 닫으면(뒤로 버튼 · 휴대폰 뒤로가기) "제안을 그만둘까요?"를 묻습니다(hooks/useDiscardGuard). 보내면 칸이 비워져 묻지 않습니다.
 */
export default function TasteTagRequestScreen({
  kind,
  onClose,
  onRequest,
  onLoad,
}: {
  kind: TagRequestKind;
  onClose: () => void;
  onRequest: (input: TagRequestInput) => Promise<TagRequest>;
  /** 그 종류의 내 제안만 받습니다(서버가 종류별로 20건). */
  onLoad: (requestType: TagRequestKind) => Promise<TagRequest[]>;
}) {
  const [name, setName] = useState("");
  // 취향 태그 제안에서 고르는 분류(취향 태그 분류, 서버 분류 순서)입니다. 매장 이용(VISIT)은 매장 이용 조건 제안(PLACE_INFO)으로 따로 받습니다.
  const { tagLimits } = useAppData();
  const groups = sortGroupsByCatalog(PROFILE_TASTE_GROUPS, tagLimits);
  const [tagGroup, setTagGroup] = useState<TasteTagGroup>(groups[0]);
  const [reason, setReason] = useState("");
  const [requests, setRequests] = useState<TagRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [hasHistoryError, setHasHistoryError] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [opened, setOpened] = useState<TagRequest | null>(null);
  const copy = COPY[kind];
  const isPlaceInfo = kind === "PLACE_INFO";
  const guard = useDiscardGuard(
    name.trim().length > 0 || reason.trim().length > 0,
    onClose,
    `${copy.noun} 제안을 그만둘까요?`,
  );

  useEffect(() => {
    // 화면을 닫은 뒤 도착한 응답이 상태를 바꾸지 않게 합니다.
    let active = true;
    onLoad(kind)
      .then((items) => {
        if (active) setRequests(items);
      })
      .catch(() => {
        if (active) setHasHistoryError(true);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onLoad, kind]);

  async function reloadHistory() {
    setIsLoading(true);
    setHasHistoryError(false);
    try {
      setRequests(await onLoad(kind));
    } catch {
      setHasHistoryError(true);
    } finally {
      setIsLoading(false);
    }
  }

  async function submit() {
    if (!name.trim()) {
      setError(copy.empty);
      return;
    }
    setIsSending(true);
    setError("");
    setNotice("");
    try {
      const saved = await onRequest({
        requestType: kind,
        name: name.trim(),
        tagGroup: isPlaceInfo ? "VISIT" : tagGroup,
        reason: reason.trim(),
      });
      setRequests((current) => [saved, ...current]);
      setNotice(`#${saved.tagName} 제안을 관리자 검토 목록에 담았어요.`);
      setName("");
      setReason("");
    } catch (cause) {
      setError(errorMessage(cause, retryLaterMessage("요청을 보내지 못했어요.")));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <SubScreen title={copy.title} onClose={guard.close} className="r-tag-request">
      <div className="r-tag-request__banner">
        <img src={copy.photo} alt="" />
        <p>
          <b className="r-display">
            {copy.heading[0]}
            <br />
            {copy.heading[1]}
          </b>
          <small>
            {copy.lead[0]}
            <br />
            {copy.lead[1]}
          </small>
        </p>
      </div>

      <div className="r-tag-request__row">
        <span className="r-tag-request__label">분류</span>
        <div className="r-chips" role="radiogroup" aria-label="태그 분류">
          {(isPlaceInfo ? (["VISIT"] as const) : groups).map((group) => (
            <button
              key={group}
              type="button"
              role="radio"
              aria-checked={isPlaceInfo || tagGroup === group}
              className={`r-chip ${isPlaceInfo || tagGroup === group ? "is-on" : ""}`}
              onClick={() => setTagGroup(group)}
              disabled={isSending}
            >
              <GroupIcon look={tagGroupLook(group)} />
              {TASTE_TAG_GROUP_LABELS[group]}
            </button>
          ))}
        </div>
      </div>
      <label className="r-tag-request__row">
        <span className="r-tag-request__label">{copy.nameLabel}</span>
        <input
          value={name}
          maxLength={MAX_NAME_LENGTH}
          autoComplete="off"
          placeholder={copy.namePlaceholder}
          onChange={(event) => setName(event.target.value)}
          disabled={isSending}
        />
      </label>
      <label className="r-tag-request__field">
        <span className="r-tag-request__label">설명 (선택)</span>
        <span className="r-tag-request__area">
          <textarea
            value={reason}
            maxLength={MAX_REASON_LENGTH}
            rows={3}
            placeholder={copy.reasonPlaceholder}
            onChange={(event) => setReason(event.target.value)}
            disabled={isSending}
          />
          <small>
            {reason.length}/{MAX_REASON_LENGTH}
          </small>
        </span>
      </label>
      {error && (
        <p className="r-error-box" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="r-info-note" role="status">
          <Icon name="check" />
          {notice}
        </p>
      )}
      <button
        type="button"
        className="r-button r-button--primary r-button--block"
        disabled={isSending}
        onClick={() => void submit()}
      >
        <Icon name="pencil" />
        {isSending ? "보내는 중…" : `${copy.noun} 제안하기`}
      </button>

      <section className="r-tag-request__history" aria-labelledby="tag-request-history-title">
        <h3 id="tag-request-history-title">
          내 제안 <small>제안은 검토를 거친 뒤 사전에 들어가요.</small>
        </h3>
        {/* 불러오는 중·실패는 앱 공용 EmptyState로 둡니다. 실패해도 방금 보낸 제안(requests)은 아래 목록에 그대로 보입니다. */}
        {isLoading && !requests.length && (
          <EmptyState tone="loading" title="제안 내역을 불러오고 있어요…" className="r-card" />
        )}
        {hasHistoryError && (
          <EmptyState
            tone="error"
            title="제안 내역을 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{ label: "다시 불러오기", onClick: () => void reloadHistory() }}
            className="r-card"
          />
        )}
        {!isLoading && !hasHistoryError && !requests.length && (
          <EmptyState
            icon="tag"
            title={copy.emptyTitle}
            message={`제안한 ${copy.noun}은 이곳에서 검토 상태를 볼 수 있어요.`}
            className="r-card"
          />
        )}
        {requests.length > 0 && (
          <ul>
            {requests.slice(0, HISTORY_LIMIT).map((item) => (
              <li key={item.requestId}>
                <button type="button" onClick={() => setOpened(item)} aria-label={`${item.tagName} 제안 자세히 보기`}>
                  <em>{groupLabelOf(item)}</em>
                  <b>{item.tagName}</b>
                  <span className={`r-tag-request__status is-${item.status.toLowerCase()}`}>
                    {STATUS_LABELS[item.status]}
                  </span>
                  <Icon name="chevron" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {/* 전체 화면 바탕(.r-subscreen-backdrop, z-index 95)이 시트(90)보다 위라, body로 빼지 않고 이 화면 안에 그려 그 위에 띄웁니다. */}
      {opened && <RequestDetailSheet request={opened} onClose={() => setOpened(null)} />}
    </SubScreen>
  );
}

function groupLabelOf(request: TagRequest): string {
  return request.requestType === "TAG" ? TASTE_TAG_GROUP_LABELS[request.tagGroup] : "매장 이용";
}

/** 내 제안 자세히 보기: "#태그명" 제목 아래 분류(색 원 아이콘) · 상태 · 제안한 날, 내가 쓴 설명, 검토 결과(관리자 메모나 상태 안내) */
function RequestDetailSheet({ request, onClose }: { request: TagRequest; onClose: () => void }) {
  const reviewedAt = formatDotDate(request.reviewedAt);
  return (
    <Sheet title={`#${request.tagName}`} onClose={onClose} className="r-tag-request-detail">
      <dl>
        <div>
          <dt>분류</dt>
          <dd>
            <GroupIcon look={tagGroupLook(request.tagGroup)} />
            {groupLabelOf(request)}
          </dd>
        </div>
        <div>
          <dt>상태</dt>
          <dd>
            <span className={`r-tag-request__status is-${request.status.toLowerCase()}`}>
              {STATUS_LABELS[request.status]}
            </span>
          </dd>
        </div>
        <div>
          <dt>제안한 날</dt>
          <dd>{formatDotDate(request.requestedAt)}</dd>
        </div>
      </dl>
      <section>
        <h3>내가 쓴 설명</h3>
        <p className={request.reason ? "" : "r-muted"}>{request.reason ?? "설명을 적지 않았어요."}</p>
      </section>
      <section>
        <h3>검토 결과{reviewedAt && <small>{reviewedAt}</small>}</h3>
        <p>{request.reviewNote ?? STATUS_NOTES[request.status]}</p>
      </section>
      <button type="button" className="r-button r-button--primary r-button--block" onClick={onClose}>
        확인
      </button>
    </Sheet>
  );
}
