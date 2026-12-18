/** 서버가 이유를 알려 주지 않은 실패 안내의 기본 문구입니다(app/AppData가 같은 값을 다시 내보냄). */
export const RETRY_LATER_MESSAGE = "잠시 후 다시 시도해 주세요.";

/** "장소를 저장하지 못했어요."처럼 무엇이 안 됐는지 말한 뒤 다시 시도 안내를 붙입니다. errorMessage의 기본 문구로 씁니다. */
export function retryLaterMessage(failure: string): string {
  return `${failure} ${RETRY_LATER_MESSAGE}`;
}

/**
 * 실패 원인에서 사용자에게 보여 줄 문구를 꺼냅니다. 서버 오류(ApiError)는 서버가 준 한국어 문구를 그대로 쓰고,
 * Error가 아니거나 문구가 비어 있으면 fallback을 씁니다. `.catch((cause: Error) => ...)` 같은 타입 단정 대신 씁니다.
 */
export function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message.trim() ? cause.message : fallback;
}
