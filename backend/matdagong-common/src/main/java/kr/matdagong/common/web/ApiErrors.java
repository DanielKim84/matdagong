package kr.matdagong.common.web;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 장소·커뮤니티 모듈이 같은 상황에 같은 상태 코드와 문구로 답하도록 모은 오류입니다. */
public final class ApiErrors {
    /** 프로필이 있어야 하는 쓰기 요청을 프로필 없이 보낸 경우입니다. 조회 결과 없음(404)과 구분해 409로 답합니다. */
    public static final String PROFILE_REQUIRED = "맛객 프로필을 먼저 만들어 주세요.";

    /**
     * 목록 다음 묶음 요청의 cursor(앞 묶음 응답의 nextCursor)를 읽지 못한 경우입니다. 앱 목록과 관리자 목록이 모두 400과 이 문구로
     * 답합니다(ListCursor·PhotoCursor와 목록마다 따로 둔 위치 글자).
     */
    public static final String INVALID_CURSOR = "목록 위치를 확인해 주세요.";

    private ApiErrors() {}

    public static ResponseStatusException invalidCursor() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, INVALID_CURSOR);
    }

    public static ResponseStatusException profileRequired() {
        return new ResponseStatusException(HttpStatus.CONFLICT, PROFILE_REQUIRED);
    }
}
