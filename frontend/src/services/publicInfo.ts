/**
 * 누구에게나 같은 공통 정보(공개 API, 로그인 없이 받음)입니다. 태그 사전·분류별 고를 수 있는 수·안내 문장·구독 상품은 관리자가 바꾸는
 * 값이라 앱에 적어 두지 않고 서버에서 받습니다. 자주 바뀌지 않아 앱을 연 동안 한 번만 받고(실패하면 다음에 다시), 로그인 앱·공유 링크·
 * 가입 화면이 같은 응답을 나눠 씁니다(app/usePublicInfo).
 */
import type { SubscriptionPlan, TasteTagCatalog } from "../models/community";
import { API_BASE_URL, publicApiRequest } from "./http";

/** 앱 안내 문장·운영자 정보처럼 운영 설정 값으로 만드는 것입니다(커뮤니티 AppSettingsController). */
export type AppSettings = {
  /** 피하고 싶은 조건으로 맛집을 빼는 기준 안내(맛집 상세·피하고 싶은 조건 편집). */
  avoidRuleText: string;
  /** 운영자 상호 · 문의 이메일 · 개인정보 보호책임자(설정의 "사업자 정보"·"문의하기"). 관리자가 비워 두면 빈 글자입니다. */
  operatorName: string;
  contactEmail: string;
  privacyOfficer: string;
};

/**
 * 이용약관·개인정보 처리방침입니다(matdagong-api PolicyController). body 줄의 뜻: "## "는 조항 제목, "- "는 목록, 나머지는 문단.
 * 숫자·운영자 정보는 서버가 운영 설정 값으로 채워 줍니다.
 */
export type PolicyDocument = {
  title: string;
  summary: string;
  body: string;
  /** 시행일 글자(정하지 않았으면 "정식 출시일"). */
  effectiveLabel: string;
  /** 법률 검토 전 초안인지. */
  draft: boolean;
};

/** 앱을 연 동안 한 번만 받는 요청입니다. 실패하면 비워 다음에 부를 때 다시 받습니다. */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () => {
    pending ??= load().catch((cause: unknown) => {
      pending = null;
      throw cause;
    });
    return pending;
  };
}

/** 태그 사전과 분류별 고를 수 있는 수입니다(커뮤니티 TasteTagController). */
export const loadTasteTagCatalog = once(() =>
  publicApiRequest<TasteTagCatalog>(`${API_BASE_URL}/v1/public/taste-tags`, {
    errorMessage: "태그 목록을 불러오지 못했어요.",
  }),
);

/** 관리자가 바꾸는 안내 문구와 운영자 정보(AppSettings)입니다. 로그인 없이 받고, 앱을 연 동안 한 번만 받습니다(once). */
export const loadAppSettings = once(() =>
  publicApiRequest<AppSettings>(`${API_BASE_URL}/v1/public/app-settings`, {
    errorMessage: "안내를 불러오지 못했어요.",
  }),
);

/** 판매 중인 유료 구독 상품(기간 순)입니다(커뮤니티 SubscriptionPlanController). */
export const loadSubscriptionPlans = once(() =>
  publicApiRequest<SubscriptionPlan[]>(`${API_BASE_URL}/v1/public/subscription-plans`, {
    errorMessage: "구독 상품을 불러오지 못했어요.",
  }),
);

/** 약관은 열 때마다 받습니다(관리자가 고친 판을 바로 보이도록, 자주 열지 않음). */
export function getPolicy(type: "terms" | "privacy"): Promise<PolicyDocument> {
  return publicApiRequest<PolicyDocument>(`${API_BASE_URL}/v1/public/policies/${type}`, {
    errorMessage: "문서를 불러오지 못했어요.",
  });
}
