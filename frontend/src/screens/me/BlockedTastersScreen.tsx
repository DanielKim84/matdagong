import { useCallback, useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import ListMore from "../../components/ListMore";
import { EmptyState, PageIntro, Skeleton, TopBar } from "../../components/ui";
import { useCursorList } from "../../hooks/useCursorList";
import { getBlockedTasters } from "../../services/community";
import type { BlockedTaster } from "../../models/community";
import type { CursorPage } from "../../utils/cursorPage";
import { errorMessage } from "../../utils/errorMessage";
import { formatDotDate } from "../../utils/format";
import TasterCard from "../tasters/TasterCard";

const blockedIdOf = (item: BlockedTaster) => item.tasterId;

/**
 * 차단한 맛객(#blocked, 설정의 "차단한 맛객" 줄에서 엶. 보드에는 없는 화면, board-gaps): 내가 차단한 맛객을 최근에 차단한 맛객부터
 * 공통 사람 카드(TasterCard)로 보여 주고, 마지막 줄의 "차단 풀기"로 풉니다. 차단한 맛객의 프로필은 열리지 않으므로 카드는 누를 수
 * 없고, 구독자·기록 수 자리에는 차단한 날을 둡니다. 서버가 20명씩 나눠 줍니다(TasterBlockService.blocked, useCursorList).
 * 풀어도 끊긴 구독은 되살아나지 않으므로 그 사실을 안내 문구로 알립니다.
 */
export default function BlockedTastersScreen() {
  const app = useAppData();
  const { accessToken } = app;
  const fetchPage = useCallback(
    (cursor: string | null) => getBlockedTasters(accessToken, cursor ?? undefined),
    [accessToken],
  );
  const list = useCursorList<BlockedTaster, CursorPage<BlockedTaster>>({
    key: "blocked",
    fetchPage,
    idOf: blockedIdOf,
  });
  // 푸는 중인 맛객(같은 버튼을 두 번 누르지 않게)
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  async function unblock(taster: BlockedTaster) {
    if (unblockingId) return;
    setUnblockingId(taster.tasterId);
    try {
      await app.actions.setTasterBlocked(taster.tasterId, false);
      // 그 줄만 목록에서 뺍니다(다시 받지 않음).
      list.update(({ first, items }) => ({
        first,
        items: items.filter((item) => item.tasterId !== taster.tasterId),
      }));
      app.actions.notify({
        kind: "success",
        title: "차단을 풀었어요",
        message: `${taster.tasterName}님의 기록이 다시 보여요.`,
      });
    } catch (cause) {
      app.actions.notify({ kind: "error", title: "차단을 풀지 못했어요", message: errorMessage(cause, "") });
    } finally {
      setUnblockingId(null);
    }
  }

  return (
    <main className="r-screen r-me-blocked">
      <TopBar title="차단한 맛객" fallback="settings" variant="plain" />
      <div className="r-me-body">
        <PageIntro
          title="차단한 맛객"
          message="차단한 맛객과 그 기록은 내 화면에 보이지 않아요. 풀어도 끊긴 구독은 돌아오지 않아요."
          icon="ban"
        />
        {list.items.length ? (
          <ul className="r-tasters-list">
            {list.items.map((taster) => (
              <li key={taster.tasterId}>
                <TasterCard
                  taster={{
                    tasterId: taster.tasterId,
                    tasterName: taster.tasterName,
                    avatar: taster.avatar ?? "",
                    avatarVariant: taster.avatarVariant,
                    note: "",
                  }}
                  stats={null}
                  statsText={`${formatDotDate(taster.blockedAt)}에 차단`}
                  footer={
                    <button
                      type="button"
                      className="r-card-action r-card-action--secondary r-me-blocked__undo"
                      disabled={unblockingId === taster.tasterId}
                      onClick={() => void unblock(taster)}
                      aria-label={`${taster.tasterName} 차단 풀기`}
                    >
                      차단 풀기
                    </button>
                  }
                />
              </li>
            ))}
          </ul>
        ) : list.status === "loading" ? (
          <Skeleton shape="row" count={2} label="차단한 맛객을 불러오고 있어요…" />
        ) : list.status === "failed" ? (
          <EmptyState
            tone="error"
            title="차단한 맛객을 불러오지 못했어요"
            message={RETRY_LATER_MESSAGE}
            action={{ label: "다시 불러오기", onClick: list.retry }}
          />
        ) : (
          <EmptyState
            icon="ban"
            title="차단한 맛객이 없어요"
            message="맛객 프로필 맨 아래 ‘차단하기’로 보고 싶지 않은 맛객을 뺄 수 있어요."
            action={{ label: "맛객 둘러보기", onClick: () => go("tasters") }}
          />
        )}
        <ListMore
          hasMore={list.hasMore}
          onMore={list.loadMore}
          itemCount={list.items.length}
          isLoading={list.isLoadingMore}
          isFailed={list.isMoreFailed}
        />
      </div>
    </main>
  );
}
