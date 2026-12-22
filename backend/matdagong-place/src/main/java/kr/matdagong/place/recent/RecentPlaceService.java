package kr.matdagong.place.recent;

import java.util.UUID;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.catalog.PlaceIdentifiers;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 계정별로 최근 15일 안에 본 장소를 최대 30곳까지 기억합니다(DB user_recent_places 설명과 같은 기준). 목록은 내 장소 목록
 * (MyPlaceService, kind=RECENT)이 같은 기준으로 20곳씩 나눠 보냅니다.
 */
@Service
public class RecentPlaceService {
    /** 최근 본 곳으로 남기는 기간(일)입니다. 내 장소 목록(MyPlaceService)도 이 기간 안만 봅니다. */
    public static final int RETENTION_DAYS = 15;

    /** 최근 본 곳으로 남기는 최대 수입니다(저장하는 양의 기준이며, 목록은 이 안에서 20곳씩 나눠 보냄). */
    public static final int MAX_RECENT_PLACES = 30;

    private final JdbcTemplate jdbc;

    public RecentPlaceService(@PlaceDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 있는 장소인지 확인한 뒤 최근 본 목록에 기록하고, 오래되거나 넘친 항목을 지웁니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void remember(UUID accountId, String placeIdValue) {
        UUID placeId = PlaceIdentifiers.existingOrNull(jdbc, placeIdValue);
        if (placeId == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "최근 본 맛집을 찾을 수 없어요.");
        }
        jdbc.update(
                """
                INSERT INTO user_recent_places(account_id, place_id, viewed_at)
                VALUES (?, ?, now())
                ON CONFLICT (account_id, place_id) DO UPDATE SET viewed_at = now()
                """,
                accountId,
                placeId);
        // 이 사람 것만 정리합니다. 다른 사람의 지난 행은 조회 조건이 이미 가리고, 그 사람이 다음에 볼 때 지워집니다.
        // 지난 행은 가장 오래된 행이라 "기간 지남"과 "최근 30곳 밖"을 한 번에 지워도 따로 지울 때와 남는 행이 같습니다.
        jdbc.update(
                """
                DELETE FROM user_recent_places
                WHERE account_id = ?
                  AND (viewed_at < now() - make_interval(days => ?)
                       OR place_id NOT IN (
                           SELECT place_id FROM user_recent_places
                           WHERE account_id = ? ORDER BY viewed_at DESC LIMIT ?
                       ))
                """,
                accountId,
                RETENTION_DAYS,
                accountId,
                MAX_RECENT_PLACES);
    }
}
