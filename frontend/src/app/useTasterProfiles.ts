import { useCallback, useRef, useState } from "react";
import type { Taster } from "../models/place";

/**
 * 화면에 보이는 맛객의 프로필(이름·사진·신뢰·취향 %·구독자·기록 수)을 그 맛객만 서버에 물어 모아 둡니다(로그인한 앱은
 * GET /tasters?ids=, 둘러보기는 공개 주소). 2026-12-18 점검 1·2번: 맛객 전체 명단을 받아 두고 그 안에서 찾던 것을 바꿔, 맛객이 많아져도
 * 보이는 만큼만 받습니다. 명단에 없다고 "맛객 정보를 찾을 수 없어요"가 뜨지 않도록 맛객 프로필은 따로 한 명을 받습니다(loadTaster).
 *
 * - request(ids): 아직 받지 않은(또는 invalidate 뒤 다시 받아야 하는) 맛객만 묻습니다. 화면은 보이는 맛객이 바뀔 때 효과에서 부르고,
 *   invalidate하면 request가 새 함수가 되어 같은 효과가 다시 돌며 보이는 맛객만 새로 받습니다.
 * - invalidate(): 신뢰 %·취향 %가 달라질 일이 생긴 뒤 부릅니다: 기록을 저장하거나 지움(app/recordActions), 별로였어요로 두거나
 *   되돌림(app/useLikeChoice), 내 프로필·구독 정보를 다시 맞춤(app/useCommunity reload). 하트 저장은 신뢰와 무관해 부르지 않고,
 *   구독을 바꾸면 그 맛객 한 명만 다시 받습니다(App의 구독 변경 처리). 받아 둔 값은 새 값이 올 때까지 그대로 둡니다.
 * - remember(tasters): 다른 길로 받은 맛객(맛객 탭 한 묶음·프로필 한 명)을 담습니다.
 * 서버가 돌려주지 않은 맛객(탈퇴·신고로 가려짐)은 지우고, 다음 invalidate 전까지 다시 묻지 않습니다.
 */
export function useTasterProfiles(fetchProfiles: (tasterIds: string[]) => Promise<Taster[]>) {
  const [tasterById, setTasterById] = useState<Map<string, Taster>>(() => new Map());
  const [round, setRound] = useState(0);
  /** 맛객마다 마지막으로 물은 회차입니다. 지금 회차보다 작으면 다시 묻습니다. */
  const askedRound = useRef(new Map<string, number>());

  const remember = useCallback(
    (tasters: Taster[]) => {
      if (!tasters.length) return;
      tasters.forEach((taster) => askedRound.current.set(taster.tasterId, round));
      setTasterById((current) => {
        const next = new Map(current);
        // 내 주변·내 지역 기록 수는 맛객 탭 그 조건에서만 맞는 값이라 담지 않습니다.
        tasters.forEach((taster) => next.set(taster.tasterId, { ...taster, scopeRecordCount: null }));
        return next;
      });
    },
    [round],
  );

  const forget = useCallback((tasterId: string) => {
    setTasterById((current) => {
      if (!current.has(tasterId)) return current;
      const next = new Map(current);
      next.delete(tasterId);
      return next;
    });
  }, []);

  const request = useCallback(
    (tasterIds: string[]) => {
      const asked = askedRound.current;
      const wanted = [...new Set(tasterIds)].filter((id) => (asked.get(id) ?? -1) < round);
      if (!wanted.length) return;
      wanted.forEach((id) => asked.set(id, round));
      fetchProfiles(wanted)
        .then((received) => {
          // 그 사이 더 새 회차로 다시 물은 맛객은 그 응답이 맡습니다(늦게 온 옛 값이 새 값을 덮지 않게).
          const current = wanted.filter((id) => asked.get(id) === round);
          const receivedById = new Map(received.map((taster) => [taster.tasterId, taster]));
          setTasterById((shown) => {
            const next = new Map(shown);
            current.forEach((id) => {
              const taster = receivedById.get(id);
              if (taster) next.set(id, { ...taster, scopeRecordCount: null });
              else next.delete(id);
            });
            return next;
          });
        })
        .catch(() => {
          // 못 받은 맛객은 다음에 다시 묻습니다(그동안 기본 캐릭터로 보임).
          wanted.forEach((id) => {
            if (asked.get(id) === round) asked.delete(id);
          });
        });
    },
    [fetchProfiles, round],
  );

  const invalidate = useCallback(() => setRound((current) => current + 1), []);

  return { tasterById, request, remember, forget, invalidate };
}
