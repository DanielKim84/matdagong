package kr.matdagong.common.time;

import java.time.ZoneId;

/**
 * 서비스 기준 시간대(한국)입니다. 날짜로 나누는 셈(오늘 가입·하루 사용·다시 신청할 수 있는 날)과 매일 정리 작업 시각이 이 시간대를
 * 씁니다. 모듈마다 따로 적지 않습니다.
 */
public final class KoreaTime {
    /** 글자가 필요한 곳(@Scheduled의 zone, SQL의 AT TIME ZONE)에 씁니다. */
    public static final String ZONE_NAME = "Asia/Seoul";

    public static final ZoneId ZONE = ZoneId.of(ZONE_NAME);

    private KoreaTime() {}
}
