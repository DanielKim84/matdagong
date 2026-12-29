import { useCallback, useEffect, useState } from "react";
import { loadAppSettings, loadSubscriptionPlans, loadTasteTagCatalog } from "../services/publicInfo";
import type { SubscriptionPlan, TasteTag } from "../models/community";
import { limitsByGroup, type TagLimits } from "../models/tasteTags";

/** 받는 중·받음·못 받음 */
export type PublicInfoState = "loading" | "ready" | "error";

/**
 * 공통 정보입니다. 못 받은 값은 빈 값이고(태그 없음·안내 없음·구독 상품 없음), tagsState·plansState로 태그 사전·구독 상품을 받았는지
 * 압니다(빈 목록이 "없음"인지 "못 받음"인지 화면이 가르도록).
 */
type PublicInfo = {
  tasteTags: TasteTag[];
  tagLimits: TagLimits;
  /** 태그 사전을 받는 중·받음·못 받음(가입 취향 단계가 "다시 불러오기"를 그림). */
  tagsState: PublicInfoState;
  avoidRuleText: string;
  subscriptionPlans: SubscriptionPlan[];
  /** 구독 상품을 받는 중·받음·못 받음(구독 선택·구독 관리 시트가 유료 버튼 위에 "다시 불러오기"를 그림). */
  plansState: PublicInfoState;
};

/**
 * 로그인 앱·공유 링크·가입 화면이 함께 쓰는 공통 정보(태그 사전·분류별 고를 수 있는 수·안내 문장·구독 상품)입니다. 앱을 연 동안 한 번만
 * 받고(services/publicInfo), 커뮤니티 새로고침(프로필 저장·구독 바꾸기)에서는 다시 받지 않습니다. retry 값을 올리거나 돌려준
 * reload를 부르면 못 받은 것을 다시 받습니다(이미 받은 것은 services/publicInfo가 기억한 응답을 그대로 줌).
 */
export function usePublicInfo(retry = 0): PublicInfo & { reload: () => void } {
  const [info, setInfo] = useState<PublicInfo>({
    tasteTags: [],
    tagLimits: {},
    tagsState: "loading",
    avoidRuleText: "",
    subscriptionPlans: [],
    plansState: "loading",
  });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let active = true;
    const update = (change: Partial<PublicInfo>) => {
      if (active) setInfo((current) => ({ ...current, ...change }));
    };
    update({ tagsState: "loading", plansState: "loading" });
    loadTasteTagCatalog()
      .then((catalog) =>
        update({ tasteTags: catalog.tags, tagLimits: limitsByGroup(catalog.groups), tagsState: "ready" }),
      )
      .catch(() => update({ tagsState: "error" }));
    loadAppSettings()
      .then((settings) => update({ avoidRuleText: settings.avoidRuleText }))
      .catch(() => undefined);
    loadSubscriptionPlans()
      .then((plans) => update({ subscriptionPlans: plans, plansState: "ready" }))
      .catch(() => update({ plansState: "error" }));
    return () => {
      active = false;
    };
  }, [retry, round]);

  const reload = useCallback(() => setRound((value) => value + 1), []);
  return { ...info, reload };
}
