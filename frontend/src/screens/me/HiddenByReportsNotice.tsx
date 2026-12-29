import { useCallback, useEffect, useState } from "react";
import { useAppData } from "../../app/AppData";
import { getMyModeration } from "../../services/community";
import { HIDDEN_BY_REPORTS_NOTICE, reportReasonShort, type ModerationStatus } from "../../models/community";
import { formatDotDate, formatNumber } from "../../utils/format";
import AppealScreen from "./AppealScreen";

/**
 * 나 탭 맨 위의 "신고로 가려짐" 안내입니다(내 프로필 hiddenByReports일 때만). 받은 신고를 이유별 건수로 알리고 이의 신청을 엽니다.
 * - 신청할 수 있음: "억울해요 · 이의 신청" 버튼
 * - 확인 중: "이의 신청을 받았어요." 안내와 막힌 "확인 중 · 신청한 날" 버튼
 * - 처리됐는데 아직 가려짐: 운영팀 답변을 보여 주고, 다시 신청할 수 있는 날(서버가 운영 설정 날 수로 정함) 전에는 그 날을 알립니다.
 * 가림이 풀리면 서버가 알림을 보내고, 내 프로필을 다시 읽으면 이 안내가 사라집니다.
 */
export default function HiddenByReportsNotice() {
  const app = useAppData();
  const [status, setStatus] = useState<ModerationStatus | null>(null);
  const [isAppealOpen, setIsAppealOpen] = useState(false);
  // 신고 내용·이의 신청 상태를 못 받았는지. 못 받으면 이의 신청 버튼 자리에 "다시 불러오기"를 둡니다(버튼이 말없이 사라지지 않게).
  const [isFailed, setIsFailed] = useState(false);

  const load = useCallback(() => {
    setIsFailed(false);
    getMyModeration(app.accessToken)
      .then(setStatus)
      .catch(() => {
        setStatus(null);
        setIsFailed(true);
      });
  }, [app.accessToken]);

  useEffect(load, [load]);

  const appeal = status?.appeal ?? null;
  const isPending = appeal?.status === "PENDING";
  const reportLine =
    status && status.reports.length > 0
      ? `받은 신고: ${status.reports
          .map((item) => `${reportReasonShort(item.reason)} ${formatNumber(item.count)}건`)
          .join(" · ")}`
      : null;

  return (
    <>
      <div className="r-me-hidden-notice" role="status">
        {isPending ? (
          <>
            <b>이의 신청을 받았어요.</b>
            운영팀이 확인하고 결과를 알림으로 알려 드릴게요. 그동안 내 프로필은 가려져 있지만, 맛집 보기 · 하트 · 구독
            같은 다른 기능은 그대로 쓸 수 있어요.
          </>
        ) : (
          <>
            <b>{HIDDEN_BY_REPORTS_NOTICE.title}</b>
            {HIDDEN_BY_REPORTS_NOTICE.message}
            {reportLine && (
              <>
                <br />
                {reportLine}
              </>
            )}
          </>
        )}
        {!isPending && appeal?.reply && (
          <p className="r-me-hidden-notice__reply">
            <small>운영팀 답변 · {formatDotDate(appeal.handledAt)}</small>
            {appeal.reply}
          </p>
        )}
        {isFailed && (
          <div className="r-me-hidden-notice__actions r-me-hidden-notice__actions--failed" role="alert">
            <span>신고 내용과 이의 신청을 불러오지 못했어요.</span>
            <button type="button" className="r-button r-button--secondary" onClick={load}>
              다시 불러오기
            </button>
          </div>
        )}
        {status && (
          <div className="r-me-hidden-notice__actions">
            {isPending ? (
              <button type="button" className="r-button r-button--secondary" disabled>
                확인 중 · {formatDotDate(appeal?.requestedAt)} 신청
              </button>
            ) : status.canAppeal ? (
              <button
                type="button"
                className="r-button r-button--secondary r-me-hidden-notice__appeal"
                onClick={() => setIsAppealOpen(true)}
              >
                억울해요 · 이의 신청
              </button>
            ) : (
              <button type="button" className="r-button r-button--secondary" disabled>
                {formatDotDate(status.nextAppealAt)}부터 다시 신청할 수 있어요
              </button>
            )}
          </div>
        )}
      </div>
      {isAppealOpen && status && (
        <AppealScreen
          status={status}
          onClose={() => setIsAppealOpen(false)}
          onSent={() => {
            setIsAppealOpen(false);
            load();
          }}
        />
      )}
    </>
  );
}
