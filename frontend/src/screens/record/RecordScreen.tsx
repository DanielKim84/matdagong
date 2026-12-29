import { useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { back, useRoute } from "../../app/navigation";
import { EmptyState, TopBar } from "../../components/ui";
import { HIDDEN_BY_REPORTS_NOTICE } from "../../models/community";
import { isMyTaster } from "../../models/place";
import RecordDone, { type RecordDoneInfo } from "./RecordDone";
import RecordFlow from "./RecordFlow";
import ResumeDraftGate from "./ResumeDraftGate";
import { useEditablePlace } from "./useEditablePlace";

/** 기록하기(#register, 수정은 #register/<id>). */
export default function RecordScreen() {
  const app = useAppData();
  const route = useRoute();
  const editable = useEditablePlace(route.id);
  const editPlace = editable.place;
  const [done, setDone] = useState<RecordDoneInfo | null>(null);
  const [round, setRound] = useState(0);
  if (done && !route.id) {
    return (
      <RecordDone
        info={done}
        onMore={() => {
          setDone(null);
          setRound((current) => current + 1);
        }}
      />
    );
  }

  // 신고로 가려진 동안에는 서버(AuthorProfiles)가 새 기록 · 수정 저장을 403으로 막으므로, 다 쓴 뒤에 막히지 않게 입구에서 알립니다
  // (2026-12-11 사용자 결정). 빠른 저장은 나만 보는 목록이라 그대로 둡니다.
  if (app.myProfile?.hiddenByReports) {
    return (
      <main className="r-screen r-record">
        <TopBar title={route.id ? "기록 수정" : "기록 작성"} fallback="my" />
        <EmptyState
          icon="lock"
          title="지금은 기록을 남기거나 고칠 수 없어요"
          message={HIDDEN_BY_REPORTS_NOTICE.message}
          action={{ label: "돌아가기", onClick: () => back("my") }}
        />
      </main>
    );
  }

  if (route.id && !editPlace?.tasters.some(isMyTaster)) {
    return (
      <main className="r-screen r-record">
        <TopBar title="기록 수정" fallback="my" />
        {/* 수정할 기록은 맛집 상세로 받습니다(useEditablePlace: 목록 줄에는 메뉴·태그가 없음). */}
        {editable.status === "loading" ? (
          <EmptyState tone="loading" title="기록을 불러오고 있어요…" />
        ) : editable.status === "failed" ? (
          <EmptyState
            tone="error"
            title="수정할 기록을 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{ label: "다시 불러오기", onClick: editable.retry }}
          />
        ) : (
          <EmptyState
            icon="pencil"
            title="수정할 기록을 찾지 못했어요"
            message="지워졌거나 내 기록이 아닐 수 있어요."
            action={{ label: "돌아가기", onClick: () => back("my") }}
          />
        )}
      </main>
    );
  }

  const flowKey = route.id ? `edit:${route.id}` : `new:${round}`;
  return (
    <ResumeDraftGate key={flowKey} editPlaceId={route.id || null}>
      <RecordFlow editPlace={editPlace} onSaved={setDone} />
    </ResumeDraftGate>
  );
}
