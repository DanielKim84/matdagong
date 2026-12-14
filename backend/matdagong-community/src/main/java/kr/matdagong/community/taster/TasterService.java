package kr.matdagong.community.taster;

import static kr.matdagong.community.taster.TasterModels.*;

import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.module.PlaceDirectory.TrustStats;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.profile.ProfileModels.ActivityScope;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.subscription.SubscriptionService;
import kr.matdagong.community.taster.TasteMatch.MyTaste;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 다른 맛객 목록을 나와의 취향 일치율, 구독자 수 순서로 보여 주고, 같은 맛집 경험이 있으면 신뢰 %를 함께 붙입니다.
 * 취향 일치율은 SQL로 재료(내 취향 태그, 맛객 취향 태그)만 읽고 TasteMatch가 계산합니다.
 * 맛객의 분야(식당·카페)는 응답에 담지 않습니다. 화면이 공개 기록의 가게 분류로 정합니다(tasters/tasterData tasterKindOf).
 * 신고가 쌓여 가려진 맛객은 목록에서 뺍니다.
 */
@Service
public class TasterService {
    private final JdbcTemplate jdbc;
    private final SubscriptionService subscriptions;

    public TasterService(@CommunityDatabase JdbcTemplate jdbc, SubscriptionService subscriptions) {
        this.jdbc = jdbc;
        this.subscriptions = subscriptions;
    }

    /**
     * 구독자 수에 만료된 구독이 섞이지 않도록 만료 회차를 먼저 정리하므로 쓰기 트랜잭션으로 실행합니다.
     * 배경 사진·구독자 수·프로필 태그는 맛객마다 상관 서브쿼리로 한 번에 읽습니다(맛객별 추가 조회 없음).
     *
     * @param trustStats 장소 모듈에서 읽은 계정별 경험 재료. 읽지 못했으면 빈 값이고 신뢰는 비워 둡니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public List<TasterView> tasters(UUID currentAccountId, Map<UUID, TrustStats> trustStats) {
        subscriptions.expireEndedSubscriptions();
        MyTaste myTaste = myTaste(currentAccountId);
        List<TasterView> views = jdbc.query(
                """
                SELECT p.account_id, p.nickname, p.avatar_variant,
                       p.activity_scope, p.activity_regions, p.intro, %s, %s,
                       (SELECT count(*) FROM user_subscriptions s
                        WHERE s.target_account_id = p.account_id AND s.subscription_st = 'ACTIVE') AS subscriber_count,
                       %s
                FROM user_profiles p
                WHERE p.account_id <> ? AND NOT %s
                ORDER BY subscriber_count DESC, p.nickname
                """
                        .formatted(
                                ProfileQueries.AVATAR_ID,
                                ProfileQueries.COVER_PHOTO_IDS,
                                ProfileQueries.PROFILE_TAG_NAMES,
                                ProfileQueries.hiddenByReports("p.account_id")),
                (rs, row) -> {
                    UUID accountId = rs.getObject("account_id", UUID.class);
                    List<String> coverUrls = ProfileQueries.coverUrls(rs, accountId);
                    List<String> profileTags = JdbcArrays.strings(rs, "profile_tags");
                    Integer tasteMatch = TasteMatch.percent(myTaste, profileTags);
                    TasteTrust.Result trust = TasteTrust.evaluate(trustStats.get(accountId), tasteMatch);
                    return new TasterView(
                            accountId.toString(),
                            rs.getString("nickname"),
                            ProfileQueries.avatarUrl(rs, accountId),
                            rs.getInt("avatar_variant"),
                            coverUrls,
                            ActivityScope.valueOf(rs.getString("activity_scope")),
                            JdbcArrays.strings(rs, "activity_regions"),
                            rs.getString("intro"),
                            rs.getInt("subscriber_count"),
                            profileTags,
                            tasteMatch,
                            trust == null ? null : trust.score(),
                            trust == null ? null : trust.level());
                },
                currentAccountId);
        // SQL이 구독자 수·닉네임 순서로 읽었으므로, 안정 정렬로 일치율만 앞세우면 같은 일치율 안에서는 그 순서가 남습니다.
        // 계산할 수 없는 일치율(null)은 맨 뒤입니다.
        return views.stream()
                .sorted(Comparator.comparing(
                        TasterView::matchScore, Comparator.nullsLast(Comparator.<Integer>reverseOrder())))
                .toList();
    }

    /** 내 분류별 취향 태그(맛객 프로필에 보이는 것과 같음)를 읽습니다. 프로필이나 취향 태그가 없으면 빈 묶음입니다. */
    private MyTaste myTaste(UUID accountId) {
        Map<TasteTagGroup, Set<String>> tags = new EnumMap<>(TasteTagGroup.class);
        jdbc.query(
                """
                SELECT tag.tag_group, tag.tag_name
                FROM user_profile_tags selected
                JOIN taste_tags tag ON tag.tag_id = selected.tag_id
                WHERE selected.account_id = ?
                """,
                rs -> {
                    tags.computeIfAbsent(
                                    TasteTagGroup.valueOf(rs.getString("tag_group")), group -> new LinkedHashSet<>())
                            .add(rs.getString("tag_name"));
                },
                accountId);
        return new MyTaste(tags);
    }
}
