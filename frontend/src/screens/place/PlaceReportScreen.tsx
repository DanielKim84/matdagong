import { useState } from "react";
import { useAppData } from "../../app/AppData";
import SubScreen from "../../components/SubScreen";
import { useDiscardGuard } from "../../hooks/useDiscardGuard";
import { reportPlace, type PlaceReportReason } from "../../services/places";
import type { Place } from "../../models/place";
import { errorMessage, retryLaterMessage } from "../../utils/errorMessage";

/**
 * 제보 설명 최대 글자 수(보드 10-04 "0/300"). 장소 모듈 PlaceReportModels.PlaceReportRequest와
 * DB place_reports.memo(VARCHAR(500))는 500자까지 받으므로 화면이 더 짧게 받는 것은 괜찮습니다.
 */
const MEMO_MAX = 300;

// 보드 10-04처럼 굵은 이름과 한 줄 설명을 둔 고르기 줄입니다. "전화번호"는 보드에 없지만 맛집 상세 위치 칸에
// 전화번호와 전화 걸기가 있어 넣었습니다(2026-12-08, 서버 PlaceReportReason.WRONG_PHONE). "이전"·"메뉴"·"가격"도 보드에 없는
// 정보 제보 넓히기입니다(2026-12-18 사용자 결정). 메뉴·가격은 대표 메뉴가 보일 때만 나오고(menuTaster), 관리자가 아니라 그
// 메뉴를 남긴 맛객에게 바로 알립니다(서버 PlaceReportService). 관리자 화면 이유 이름(dagong-admin PlaceReportsView)도 함께 맞춥니다.
const REASONS: { value: PlaceReportReason; label: string; description: string; menu?: true }[] = [
  { value: "CLOSED", label: "폐업", description: "더 이상 운영하지 않아요." },
  { value: "MOVED", label: "이전", description: "다른 곳으로 옮겼어요." },
  { value: "WRONG_NAME", label: "이름", description: "가게 이름이 달라요." },
  { value: "WRONG_ADDRESS", label: "주소", description: "주소 정보가 올바르지 않아요." },
  { value: "WRONG_PHONE", label: "전화번호", description: "전화번호가 달라요." },
  { value: "WRONG_LOCATION", label: "위치", description: "지도상 위치가 맞지 않아요." },
  { value: "MENU_CHANGED", label: "메뉴", description: "대표 메뉴가 없어졌거나 바뀌었어요.", menu: true },
  { value: "WRONG_PRICE", label: "가격", description: "대표 메뉴 가격이 달라요.", menu: true },
  { value: "OTHER", label: "기타", description: "위 항목에 해당하지 않는 제보예요." },
];

/** 메뉴·가격 제보를 받을 맛객입니다. 맛집 상세에 지금 대표 메뉴가 보이는 맛객이고, 내 기록이면 넘기지 않습니다. */
export type MenuTaster = { tasterId: string; tasterName: string };

/**
 * 맛집 상세 "정보 제보"(보드 10-04, 전체 화면): 큰 제목 "가게 정보 제보"와 설명, 제보 이유 고르기 줄, 설명 칸(0/300), 아래 "제보하기".
 * 설명은 "기타"일 때만 필수입니다(보드 10-04 설명, 서버 PlaceReportService와 같은 규칙). 폐업·위치처럼 이유만으로 뜻이 분명하면 바로 보냅니다.
 * 기본 정보는 모두가 함께 보는 가게 정보라 관리자가 확인해 고치고, 메뉴·가격은 그 맛객의 기록이라 맛객에게 알려 본인이 고칩니다.
 * 메뉴·가격 제보의 설명은 맛객에게 보내지 않고 관리자만 봅니다.
 * 설명을 쓰다 닫으면(뒤로 버튼 · 휴대폰 뒤로가기) "제보를 그만둘까요?"를 묻고, 보낸 뒤에는 묻지 않습니다(hooks/useDiscardGuard).
 */
export default function PlaceReportScreen({
  place,
  menuTaster,
  onClose,
}: {
  place: Place;
  menuTaster: MenuTaster | null;
  onClose: () => void;
}) {
  const app = useAppData();
  const [reason, setReason] = useState<PlaceReportReason | null>(null);
  const [memo, setMemo] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const needsMemo = reason === "OTHER";
  const canSend = !!reason && (!needsMemo || memo.trim().length > 0) && !isSending;
  const guard = useDiscardGuard(memo.trim().length > 0, onClose, "제보를 그만둘까요?");
  const memoHint = needsMemo ? "(필수)" : "(선택)";

  async function submit() {
    if (!reason || !canSend) return;
    setIsSending(true);
    setError("");
    try {
      const isMenu = reason === "MENU_CHANGED" || reason === "WRONG_PRICE";
      const result = await reportPlace(
        app.accessToken,
        place.id,
        reason,
        memo,
        isMenu ? (menuTaster?.tasterId ?? null) : null,
      );
      app.actions.notify(
        isMenu
          ? {
              kind: "success",
              title: result.duplicate ? "이미 맛객에게 알렸어요" : "맛객에게 알려 드렸어요",
              message: `${menuTaster?.tasterName ?? "맛객"}님이 확인하고 메뉴를 고칠 수 있게 알렸어요.`,
            }
          : result.memoUpdated
            ? { kind: "success", title: "제보 내용을 새로 바꿨어요", message: "새로 적어 주신 설명으로 확인할게요." }
            : {
                kind: "success",
                title: result.duplicate ? "이미 받은 제보예요" : "제보해 주셔서 고마워요",
                message: result.duplicate
                  ? "같은 내용을 확인하고 있어요. 확인되면 가게 정보를 고칠게요."
                  : "확인한 뒤 가게 정보를 고칠게요.",
              },
      );
      guard.finish();
    } catch (cause) {
      setError(errorMessage(cause, retryLaterMessage("제보를 보내지 못했어요.")));
      setIsSending(false);
    }
  }

  return (
    <SubScreen
      title="가게 정보 제보"
      onClose={guard.close}
      className="r-report-screen"
      intro={
        <>
          가게의 기본 정보가 잘못되었나요?
          <br />
          확인 후 반영할게요.
        </>
      }
      footer={
        <button type="button" className="r-button r-button--primary" disabled={!canSend} onClick={() => void submit()}>
          {isSending ? "보내는 중…" : "제보하기"}
        </button>
      }
    >
      <div className="r-options" role="radiogroup" aria-label="제보 이유">
        {REASONS.filter((option) => !option.menu || menuTaster).map((option) => (
          <button
            type="button"
            key={option.value}
            role="radio"
            aria-checked={reason === option.value}
            className={`r-option ${reason === option.value ? "is-on" : ""}`}
            onClick={() => setReason(option.value)}
            disabled={isSending}
          >
            <span className="r-option__radio" aria-hidden="true" />
            <b>{option.label}</b>
            <small>{option.description}</small>
          </button>
        ))}
      </div>
      <label className="r-report-sheet__memo">
        <span className="visually-hidden">잘못된 내용 {memoHint}</span>
        <textarea
          value={memo}
          maxLength={MEMO_MAX}
          rows={5}
          placeholder={`잘못된 내용을 자세히 알려주세요. ${memoHint}`}
          onChange={(event) => setMemo(event.target.value)}
          disabled={isSending}
        />
        <small>
          {memo.length}/{MEMO_MAX}
        </small>
      </label>
      {error && (
        <p className="r-error-text" role="alert">
          {error}
        </p>
      )}
    </SubScreen>
  );
}
