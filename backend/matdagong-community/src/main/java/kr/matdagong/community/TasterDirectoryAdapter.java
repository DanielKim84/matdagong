package kr.matdagong.community;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.module.PublicRecordCounts;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.community.block.TasterBlockService;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.report.TasterReportService;
import kr.matdagong.community.subscription.SubscriptionQueries;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 장소 모듈이 묻는 맛객 정보(TasterDirectory)를 커뮤니티 모듈 서비스로 답합니다. */
@Component
class TasterDirectoryAdapter implements TasterDirectory {
    private final JdbcTemplate jdbc;
    private final TasterReportService reports;
    private final TasterBlockService blocks;

    TasterDirectoryAdapter(
            @CommunityDatabase JdbcTemplate jdbc, TasterReportService reports, TasterBlockService blocks) {
        this.jdbc = jdbc;
        this.reports = reports;
        this.blocks = blocks;
    }

    /** 기록을 저장할 때마다 불리므로 프로필 전체(사진·태그 배열)가 아니라 닉네임과 가림 여부 한 줄만 읽습니다. */
    @Override
    public Optional<AuthorProfile> authorProfile(UUID accountId) {
        return jdbc
                .query(
                        "SELECT p.nickname, %s AS hidden_by_reports FROM user_profiles p WHERE p.account_id = ?"
                                .formatted(ProfileQueries.hiddenFromOthers("p.account_id")),
                        (rs, row) -> new AuthorProfile(rs.getString("nickname"), rs.getBoolean("hidden_by_reports")),
                        accountId)
                .stream()
                .findFirst();
    }

    @Override
    public Set<UUID> hiddenTasters() {
        return reports.hiddenTasters();
    }

    @Override
    public Set<UUID> blockedTasters(UUID viewerId) {
        return blocks.blockedBy(viewerId);
    }

    /** 장소 목록을 보낼 때마다 불리므로 태그 이름만 읽습니다(내 프로필 응답 ProfileQueries의 excluded_tags와 같은 값). */
    @Override
    public Set<String> excludedConditions(UUID accountId) {
        return Set.copyOf(jdbc.queryForList(
                """
                SELECT tag.tag_name FROM user_excluded_tags selected
                JOIN taste_tags tag ON tag.tag_id = selected.tag_id
                WHERE selected.account_id = ?
                """,
                String.class,
                accountId));
    }

    /**
     * 지금 이용 중인 구독만 셉니다. 끝난 회차 정리는 예약 작업(SubscriptionService.expireEndedSubscriptions)이 하므로, 정리 전이어도
     * 회차의 end_dt가 지났으면 뺍니다. 구독 관리 목록·구독 ID 묶음과 같은 FROM·순서(SubscriptionQueries.MINE_FROM·MINE_ORDER)라 화면
     * 구독 표시와 피드 구독 갈래·스토리 줄 맛객이 어긋나지 않습니다.
     */
    @Override
    public List<SubscribedTaster> subscriptions(UUID viewerId) {
        if (viewerId == null) return List.of();
        return jdbc.query(
                "SELECT s.target_account_id, s.started_dt\n" + SubscriptionQueries.MINE_FROM
                        + SubscriptionQueries.MINE_ORDER,
                (rs, row) -> new SubscribedTaster(
                        rs.getObject("target_account_id", UUID.class), JdbcTimes.instant(rs, "started_dt")),
                viewerId);
    }

    /** 가려진 맛객도 얼굴을 담습니다(장소 모듈이 이미 가려진 맛객의 기록을 빼고 핀을 만듦). */
    @Override
    public Map<UUID, Face> faces(Collection<UUID> accountIds) {
        if (accountIds.isEmpty()) return Map.of();
        Map<UUID, Face> faces = new HashMap<>();
        jdbc.query(
                "SELECT p.account_id, p.nickname, p.avatar_variant, %s FROM user_profiles p WHERE p.account_id = ANY(?::uuid[])"
                        .formatted(ProfileQueries.AVATAR_ID),
                rs -> {
                    UUID accountId = rs.getObject("account_id", UUID.class);
                    faces.put(
                            accountId,
                            new Face(
                                    rs.getString("nickname"),
                                    ProfileQueries.avatarUrl(rs, accountId),
                                    rs.getInt("avatar_variant")));
                },
                (Object) JdbcArrays.uuidParam(accountIds));
        return faces;
    }

    @Override
    public Map<UUID, String> nicknames(Collection<UUID> accountIds) {
        return ProfileQueries.nicknames(jdbc, accountIds);
    }

    /** 공개 기록이 없으면 줄을 지웁니다(이 줄이 있어야 맛객 탭에 나옴). 탈퇴해 프로필이 없는 계정은 적지 않습니다. */
    @Override
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void saveRecordCounts(UUID accountId, PublicRecordCounts counts) {
        if (counts.recordCount() <= 0) {
            jdbc.update("DELETE FROM taster_record_stats WHERE account_id = ?", accountId);
            return;
        }
        jdbc.update(
                """
                INSERT INTO taster_record_stats (account_id, public_record_count, public_cafe_count)
                SELECT account_id, ?, ? FROM user_profiles WHERE account_id = ?
                ON CONFLICT (account_id) DO UPDATE
                SET public_record_count = EXCLUDED.public_record_count,
                    public_cafe_count = EXCLUDED.public_cafe_count, upd_dt = now()
                """,
                counts.recordCount(),
                counts.cafeCount(),
                accountId);
    }

    /** 한 트랜잭션에서 받은 맛객 말고는 지우고 받은 수로 모두 바꿉니다(값이 같은 줄은 그대로 둠). */
    @Override
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void replaceRecordCounts(Map<UUID, PublicRecordCounts> counts) {
        Map<UUID, PublicRecordCounts> listed = counts.entrySet().stream()
                .filter(entry -> entry.getValue().recordCount() > 0)
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
        List<UUID> ids = List.copyOf(listed.keySet());
        Object idArray = JdbcArrays.uuidParam(ids);
        jdbc.update("DELETE FROM taster_record_stats WHERE NOT (account_id = ANY(?::uuid[]))", idArray);
        jdbc.update(
                """
                INSERT INTO taster_record_stats (account_id, public_record_count, public_cafe_count)
                SELECT counted.account_id, counted.record_count, counted.cafe_count
                FROM unnest(?::uuid[], ?::int[], ?::int[]) AS counted(account_id, record_count, cafe_count)
                JOIN user_profiles p ON p.account_id = counted.account_id
                ON CONFLICT (account_id) DO UPDATE
                SET public_record_count = EXCLUDED.public_record_count,
                    public_cafe_count = EXCLUDED.public_cafe_count, upd_dt = now()
                WHERE (taster_record_stats.public_record_count, taster_record_stats.public_cafe_count)
                    IS DISTINCT FROM (EXCLUDED.public_record_count, EXCLUDED.public_cafe_count)
                """,
                idArray,
                ids.stream().map(id -> listed.get(id).recordCount()).toArray(Integer[]::new),
                ids.stream().map(id -> listed.get(id).cafeCount()).toArray(Integer[]::new));
    }
}
