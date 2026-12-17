/**
 * 맛다공 계정 전체에 대한 요청입니다(장소·커뮤니티를 함께 다루는 matdagong-api WithdrawalController). 커뮤니티 기능이 아니라
 * services/community.ts와 나눠 둡니다. 공통 계정의 맛다공 가입 취소는 인증 서버 요청(services/auth.ts cancelMembership)입니다.
 */
import { API_BASE_URL, apiRequest } from "./http";

/** 맛다공 탈퇴: 서버가 장소 기록과 프로필·구독·알림 등 맛다공 데이터를 모두 지웁니다(다시 불러도 괜찮음). */
export function deleteMyMatdagongData(accessToken: string): Promise<void> {
  return apiRequest<void>(`${API_BASE_URL}/v1/users/me`, accessToken, {
    method: "DELETE",
    errorMessage: "맛다공 데이터를 지우지 못했어요.",
  });
}
