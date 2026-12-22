package kr.matdagong.common.time;

import java.time.ZoneId;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/**
 * 화면이 보낸 기기 시간대 이름(IANA, 예: Asia/Seoul)을 읽습니다. 날마다 수(DayCount)를 기기 자정 기준으로 나눌 때 씁니다(알림함,
 * 내 장소 목록·기록 달력). 비었으면 한국 시간입니다.
 */
public final class RequestZones {
    private RequestZones() {}

    /**
     * "+09:00" 같은 시차 글자는 PostgreSQL AT TIME ZONE이 부호를 반대로 읽으므로 받지 않고, 지역 이름(ZoneId.getAvailableZoneIds)만
     * 받습니다. 모르는 이름은 400입니다.
     */
    public static ZoneId zoneOf(String zone) {
        if (zone == null || zone.isBlank()) return KoreaTime.ZONE;
        if (!ZoneId.getAvailableZoneIds().contains(zone)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "시간대를 확인해 주세요.");
        }
        return ZoneId.of(zone);
    }
}
