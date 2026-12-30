import { useState } from "react";
import { useAppData } from "../../app/AppData";
import SubScreen from "../../components/SubScreen";
import { useDiscardGuard } from "../../hooks/useDiscardGuard";
import { sendAppeal } from "../../services/community";
import { MODERATION_RULES } from "../../models/appRules";
import { reportReasonShort, type ModerationStatus } from "../../models/community";
import { errorMessage, retryLaterMessage } from "../../utils/errorMessage";
import { formatDotDate, formatNumber } from "../../utils/format";

/**
 * 이의 신청 최대 글자 수입니다(shared/app-rules.json moderation.appealMessageMax). 커뮤니티 TasterAppealController.AppealRequest,
 * DB taster_appeals.message(VARCHAR(300))와 같습니다.
 */
const MESSAGE_MAX = MODERATION_RULES.appealMessageMax;

/**
 * 이의 신청(나 탭 안내의 "억울해요 · 이의 신청", 전체 화면). 가게 정보 제보(PlaceReportScreen)와 같은 틀로, 받은 신고를 이유별 건수로만
 * 보여 주고(누가 신고했는지는 알리지 않음) 억울한 이유를 받습니다. 운영팀이 해명된 신고를 지우면 남은 신고로 다시 세어 가림이 풀립니다.
 * 글을 쓰다 닫으면(뒤로 버튼 · 휴대폰 뒤로가기) "이의 신청을 그만둘까요?"를 묻고, 보낸 뒤에는 묻지 않습니다(hooks/useDiscardGuard).
 */
export default function AppealScreen({
  status,
  onClose,
  onSent,
}: {
  status: ModerationStatus;
  onClose: () => void;
  onSent: () => void;
}) {
  const app = useAppData();
  const [message, setMessage] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const canSend = message.trim().length > 0 && !isSending;
  const guard = useDiscardGuard(message.trim().length > 0, onClose, "이의 신청을 그만둘까요?");
  const total = status.reports.reduce((sum, item) => sum + item.count, 0);

  async function submit() {
    if (!canSend) return;
    setIsSending(true);
    setError("");
    try {
      await sendAppeal(app.accessToken, message);
      app.actions.notify({
        kind: "success",
        title: "이의 신청을 보냈어요",
        message: "운영팀이 확인하고 결과를 알림으로 알려 드릴게요.",
      });
      guard.finish(onSent);
    } catch (cause) {
      setError(errorMessage(cause, retryLaterMessage("이의 신청을 보내지 못했어요.")));
      setIsSending(false);
    }
  }

  return (
    <SubScreen
      title="이의 신청"
      onClose={guard.close}
      className="r-report-screen"
      intro={
        <>
          신고로 가려진 내 프로필을
          <br />
          운영팀이 다시 확인해요.
        </>
      }
      footer={
        <button type="button" className="r-button r-button--primary" disabled={!canSend} onClick={() => void submit()}>
          {isSending ? "보내는 중…" : "이의 신청하기"}
        </button>
      }
    >
      <div className="r-appeal-reports">
        <b>받은 신고 {formatNumber(total)}건</b>
        <span className="r-appeal-reports__chips">
          {status.reports.map((item) => (
            <span key={item.reason}>
              {reportReasonShort(item.reason)} {formatNumber(item.count)}건
            </span>
          ))}
        </span>
        <small>
          {status.hiddenAt ? `${formatDotDate(status.hiddenAt)}부터 · ` : ""}누가 신고했는지는 알려 드리지 않아요.
        </small>
      </div>
      <label className="r-report-sheet__memo">
        <span className="visually-hidden">억울한 이유</span>
        <textarea
          value={message}
          maxLength={MESSAGE_MAX}
          rows={5}
          placeholder="왜 억울한지 자세히 알려 주세요."
          onChange={(event) => setMessage(event.target.value)}
          disabled={isSending}
        />
        <small>
          {message.length}/{MESSAGE_MAX}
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
