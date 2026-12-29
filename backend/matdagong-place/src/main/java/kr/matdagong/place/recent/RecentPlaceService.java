package kr.matdagong.place.recent;

import java.util.UUID;
import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.setting.OperationSetting;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.catalog.PlaceIdentifiers;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 계정별로 최근에 본 장소를 기억합니다. 남기는 기간과 수는 관리자 "운영 설정"에서 정합니다(RECENT_PLACE_KEEP_DAYS 처음 15일,
 * RECENT_PLACE_MAX 처음 30곳). 목록은 내 장소 목록(MyPlaceService, kind=RECENT)이 같은 설정으로 20곳씩 나눠 보냅니다.
 */
@Service
public class RecentPlaceService {
    private final JdbcTemplate jdbc;
    private final OperationSettings settings;

    public RecentPlaceService(@PlaceDatabase JdbcTemplate jdbc, OperationSettings settings) {
        this.jdbc = jdbc;
        this.settings = settings;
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
        // 지난 행은 가장 오래된 행이라 "기간 지남"과 "남기는 수 밖"을 한 번에 지워도 따로 지울 때와 남는 행이 같습니다.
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
                settings.number(OperationSetting.RECENT_PLACE_KEEP_DAYS),
                accountId,
                settings.number(OperationSetting.RECENT_PLACE_MAX));
    }
}
