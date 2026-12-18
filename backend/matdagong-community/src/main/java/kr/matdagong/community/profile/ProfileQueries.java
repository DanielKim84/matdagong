package kr.matdagong.community.profile;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.rules.AppRules;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 여러 기능(프로필·구독·신고·알림·맛객 목록)이 user_profiles를 같은 방식으로 읽도록 모은 조회와 SQL 조각입니다.
 * 트랜잭션은 부르는 Service가 엽니다.
 */
public final class ProfileQueries {
    /**
     * 배경 사진 ID 배열(sort_no 순) 칼럼입니다. 프로필 테이블 별칭이 p인 SELECT 목록에 넣고 {@link #coverUrls}로 읽습니다.
     */
    public static final String COVER_PHOTO_IDS =
            """
            ARRAY(
                SELECT c.photo_id FROM user_profile_cover_photos c
                WHERE c.account_id = p.account_id ORDER BY c.sort_no
            ) AS cover_photo_ids""";

    /**
     * 프로필 태그 이름 배열(태그 사전 sort_order 순) 칼럼입니다. 내 프로필과 맛객 목록에서 태그가 같은 순서로 보이도록 둘 다
     * 이 조각을 씁니다. 프로필 테이블 별칭이 p인 SELECT 목록에 넣습니다.
     */
    public static final String PROFILE_TAG_NAMES =
            """
            ARRAY(
                SELECT tag.tag_name FROM user_profile_tags selected
                JOIN taste_tags tag ON tag.tag_id = selected.tag_id
                WHERE selected.account_id = p.account_id ORDER BY tag.sort_order
            ) AS profile_tags""";

    /**
     * 나만 보는 피하고 싶은 조건 이름 배열(태그 사전 sort_order 순) 칼럼입니다. {@link #PROFILE_TAG_NAMES}와 같은 모양이고
     * 프로필 테이블 별칭이 p인 SELECT 목록에 넣습니다.
     */
    public static final String EXCLUDED_TAG_NAMES =
            """
            ARRAY(
                SELECT tag.tag_name FROM user_excluded_tags selected
                JOIN taste_tags tag ON tag.tag_id = selected.tag_id
                WHERE selected.account_id = p.account_id ORDER BY tag.sort_order
            ) AS excluded_tags""";

    /** 프로필 사진 번호 칼럼입니다. 프로필 테이블 별칭이 p인 SELECT 목록에 넣고 {@link #avatarUrl}로 읽습니다. */
    public static final String AVATAR_ID = "p.profile_img_id";

    /**
     * 신고로 가려진 맛객을 이름 대신 부르는 말입니다. 화면은 응답의 hiddenByReports로 이름을 바꾸지만, 알림처럼 글로 저장하는 곳은
     * 서버가 이 말을 씁니다. 화면과 같은 말입니다(shared/app-rules.json).
     */
    public static final String HIDDEN_TASTER_NAME = AppRules.MODERATION_HIDDEN_TASTER_NAME;

    private ProfileQueries() {}

    /**
     * 다른 사람에게 가려진 맛객인지 보는 조건입니다. 신고가 쌓여 자동으로 가려졌거나(hidden_at) 관리자가 사용자 관리에서 막은
     * 맛객(blocked_at)입니다. 막은 맛객은 로그인하지 못하므로 화면의 "가려진 맛객" 표시(hiddenByReports)를 그대로 씁니다.
     * 장소 모듈이 기록을 뺄 때 쓰는 TasterReportService.hiddenTasters와 같은 조건입니다. accountColumn은 계정 ID 칼럼(예:
     * p.account_id)으로, 코드의 고정 이름만 넘깁니다.
     */
    public static String hiddenFromOthers(String accountColumn) {
        return "EXISTS (SELECT 1 FROM taster_moderations m WHERE m.account_id = " + accountColumn
                + " AND (m.hidden_at IS NOT NULL OR m.blocked_at IS NOT NULL))";
    }

    /** {@link #COVER_PHOTO_IDS} 칼럼을 같은 순서의 배경 사진 주소로 읽습니다. */
    public static List<String> coverUrls(ResultSet rs, UUID accountId) throws SQLException {
        return ProfileMediaUrls.coverPhotos(accountId, JdbcArrays.uuids(rs, "cover_photo_ids"));
    }

    /** {@link #AVATAR_ID} 칼럼을 프로필 사진 주소로 읽습니다. 사진이 없으면 null이고 화면이 기본 캐릭터를 그립니다. */
    public static String avatarUrl(ResultSet rs, UUID accountId) throws SQLException {
        UUID photoId = rs.getObject("profile_img_id", UUID.class);
        return photoId == null ? null : ProfileMediaUrls.avatar(accountId, photoId);
    }

    /**
     * 다른 사람에게 가려진 계정인지 봅니다({@link #hiddenFromOthers}와 같은 조건). 가려진 맛객은 맛객 목록(TasterService)에서
     * 빠지므로 새 구독도 받지 않습니다(SubscriptionService.subscribe).
     */
    public static boolean isHiddenFromOthers(JdbcTemplate jdbc, UUID accountId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT " + hiddenFromOthers("?"), Boolean.class, accountId));
    }

    public static boolean exists(JdbcTemplate jdbc, UUID accountId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM user_profiles WHERE account_id = ?)", Boolean.class, accountId));
    }

    /** 프로필 행을 트랜잭션 끝까지 잠급니다. 같은 계정의 동시 요청을 차례로 처리할 때 씁니다. 프로필이 없으면 false입니다. */
    public static boolean lock(JdbcTemplate jdbc, UUID accountId) {
        return !jdbc.queryForList(
                        "SELECT account_id FROM user_profiles WHERE account_id = ? FOR UPDATE", UUID.class, accountId)
                .isEmpty();
    }

    public static Optional<String> nickname(JdbcTemplate jdbc, UUID accountId) {
        return jdbc
                .queryForList("SELECT nickname FROM user_profiles WHERE account_id = ?", String.class, accountId)
                .stream()
                .findFirst();
    }

    /** 여러 계정의 닉네임입니다. 탈퇴해 프로필이 없으면 빠집니다(관리자 목록에 이름 붙이기, TasterDirectory.nicknames). */
    public static Map<UUID, String> nicknames(JdbcTemplate jdbc, Collection<UUID> accountIds) {
        Map<UUID, String> names = new HashMap<>();
        if (accountIds.isEmpty()) return names;
        jdbc.query(
                "SELECT account_id, nickname FROM user_profiles WHERE account_id = ANY(?::uuid[])",
                rs -> {
                    names.put(rs.getObject("account_id", UUID.class), rs.getString("nickname"));
                },
                (Object) JdbcArrays.uuidParam(accountIds));
        return names;
    }
}
