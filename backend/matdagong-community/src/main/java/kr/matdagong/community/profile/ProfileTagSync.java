package kr.matdagong.community.profile;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.module.PlaceDirectory;
import kr.matdagong.common.module.PlaceDirectory.ProfileTag;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.community.CommunityDatabase;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 프로필 취향 태그(user_profile_tags)를 장소 DB 복사본(taster_profile_tags)에 적습니다(2026-12-22 점검 3·4번). 장소 모듈이 발견 목록·
 * 지도 핀·내 장소의 추천순과 대표 맛객을 SQL 안에서 정하려면 맛객 취향 %가 필요한데, DB가 달라 커뮤니티 표를 조인할 수 없어서입니다.
 *
 * <ul>
 *   <li>프로필을 저장하면 그 계정 줄만 바꿉니다({@link #sync}, UserProfileController가 저장 트랜잭션이 끝난 뒤 부름).
 *   <li>서버를 켤 때·매일 새벽·관리자가 태그 분류를 옮긴 뒤(AdminTagController)에는 모두 다시 적습니다({@link #syncAll}). 적기가
 *       실패했거나 관리자가 태그를 지워 프로필에서 빠진 것을 맞춥니다.
 * </ul>
 * 적기가 실패해도 프로필 저장 응답은 바꾸지 않고 남기기만 합니다(다음 저장이나 새벽 다시 적기가 맞춤, 장소 모듈 TasterRecordCounts와 같은
 * 방식).
 */
@Component
public class ProfileTagSync {
    private static final Logger log = LoggerFactory.getLogger(ProfileTagSync.class);

    private static final String TAGS =
            """
            SELECT selected.account_id, selected.tag_id, tag.tag_group FROM user_profile_tags selected
            JOIN taste_tags tag ON tag.tag_id = selected.tag_id
            """;

    private static final RowMapper<ProfileTag> TAG = (rs, row) ->
            new ProfileTag(rs.getObject("account_id", UUID.class), rs.getInt("tag_id"), rs.getString("tag_group"));

    private final JdbcTemplate jdbc;
    private final PlaceDirectory places;

    public ProfileTagSync(@CommunityDatabase JdbcTemplate jdbc, PlaceDirectory places) {
        this.jdbc = jdbc;
        this.places = places;
    }

    public void sync(UUID accountId) {
        try {
            places.saveProfileTags(accountId, jdbc.query(TAGS + " WHERE selected.account_id = ?", TAG, accountId));
        } catch (RuntimeException failure) {
            log.warn("프로필 취향 태그를 장소 DB에 적지 못했어요(새벽에 다시 맞춥니다).", failure);
        }
    }

    @EventListener(ApplicationReadyEvent.class)
    @Scheduled(cron = "0 40 4 * * *", zone = KoreaTime.ZONE_NAME)
    public void syncAll() {
        try {
            List<ProfileTag> tags = jdbc.query(TAGS, TAG);
            places.replaceProfileTags(tags);
        } catch (RuntimeException failure) {
            log.warn("프로필 취향 태그를 장소 DB에 모두 다시 적지 못했어요.", failure);
        }
    }
}
