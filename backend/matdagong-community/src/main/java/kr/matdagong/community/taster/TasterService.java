package kr.matdagong.community.taster;

import static kr.matdagong.community.taster.TasterModels.*;

import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.stream.Collectors;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.module.PlaceDirectory.TrustStats;
import kr.matdagong.common.rules.AppRules;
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
 * 신고가 쌓여 가려진 맛객은 목록에서 뺍니다. 로그인하지 않은 공개 보기(publicTasters)도 같은 SQL·같은 응답 모양을 씁니다.
 */
@Service
public class TasterService {
    /** 공개 보기에서 한 번에 물을 수 있는 맛객 수입니다. 넘으면 PublicTasterController가 400으로 막습니다. */
    public static final int MAX_PUBLIC_IDS = AppRules.LIST_PUBLIC_TASTERS_MAX;

    /**
     * 로그인한 맛객 목록에 담는 최대 인원(내가 구독 중인 맛객은 이 수와 상관없이 늘 담음)입니다. 목록을 나눠 보내지 않고 이 상한만 두는
     * 까닭(2026-12-18): 이 목록은 맛객 탭의 거르기·정렬(분야·내 주변·내 지역 기록 수는 장소 모듈 숫자, 추천순은 신뢰 %·취향 %를
     * 화면이 비교)과 앱 전체의 작성자 프로필 채우기(화면 app/enrichPlaces)를 함께 맡아, 서버가 같은 순서로 잘라 줄 수 없습니다.
     * 넘으면 구독자가 적은 맛객부터 빠집니다(구독자 수 → 닉네임 → 계정 ID 순으로 자름). 지금 이용자 수로는 닿지 않는 수입니다.
     */
    static final int MAX_LISTED_TASTERS = 500;

    /** 맛객 한 명의 이용 중인 구독자 수 SQL 조각입니다(%s는 맛객 계정 칼럼). 목록 칼럼과 상한 자르기가 같은 수를 씁니다. */
    private static final String SUBSCRIBER_COUNT =
            "(SELECT count(*) FROM user_subscriptions s WHERE s.target_account_id = %s AND s.subscription_st = 'ACTIVE')";

    private final JdbcTemplate jdbc;
    private final SubscriptionService subscriptions;

    public TasterService(@CommunityDatabase JdbcTemplate jdbc, SubscriptionService subscriptions) {
        this.jdbc = jdbc;
        this.subscriptions = subscriptions;
    }

    /**
     * 구독자 수에 만료된 구독이 섞이지 않도록 만료 회차를 먼저 정리하므로 쓰기 트랜잭션으로 실행합니다.
     *
     * @param trustStats 장소 모듈에서 읽은 계정별 경험 재료. 읽지 못했으면 빈 값이고 신뢰는 비워 둡니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public List<TasterView> tasters(UUID currentAccountId, Map<UUID, TrustStats> trustStats) {
        return tasters(currentAccountId, trustStats, MAX_LISTED_TASTERS);
    }

    /** 상한(limit)을 정해 읽습니다. 테스트가 작은 상한으로 자르기를 확인할 때도 씁니다. */
    List<TasterView> tasters(UUID currentAccountId, Map<UUID, TrustStats> trustStats, int limit) {
        subscriptions.expireEndedSubscriptions();
        MyTaste myTaste = myTaste(currentAccountId);
        // 구독자가 많은 limit명과 내가 구독 중인 맛객(구독 관리·프로필이 늘 찾을 수 있게)만 담습니다(MAX_LISTED_TASTERS).
        String listed =
                """
                p.account_id <> ? AND (
                    p.account_id IN (
                        SELECT ranked.account_id FROM user_profiles ranked
                        WHERE ranked.account_id <> ? AND NOT %s
                        ORDER BY %s DESC, ranked.nickname, ranked.account_id
                        LIMIT ?)
                    OR p.account_id IN (
                        SELECT mine.target_account_id FROM user_subscriptions mine
                        WHERE mine.subscriber_id = ? AND mine.subscription_st = 'ACTIVE'))
                """
                        .formatted(
                                ProfileQueries.hiddenFromOthers("ranked.account_id"),
                                SUBSCRIBER_COUNT.formatted("ranked.account_id"));
        Object[] listedArgs = {currentAccountId, currentAccountId, limit, currentAccountId};
        List<TasterView> views = profiles(listed, listedArgs, (accountId, profileTags) -> {
            Integer tasteMatch = TasteMatch.percent(myTaste, profileTags);
            TasteTrust.Result trust = TasteTrust.evaluate(trustStats.get(accountId), tasteMatch);
            return new Comparison(
                    tasteMatch, trust == null ? null : trust.score(), trust == null ? null : trust.level());
        });
        // SQL이 구독자 수·닉네임 순서로 읽었으므로, 안정 정렬로 일치율만 앞세우면 같은 일치율 안에서는 그 순서가 남습니다.
        // 계산할 수 없는 일치율(null)은 맨 뒤입니다.
        return views.stream()
                .sorted(Comparator.comparing(
                        TasterView::matchScore, Comparator.nullsLast(Comparator.<Integer>reverseOrder())))
                .toList();
    }

    /**
     * 로그인하지 않은 사람이 공유 링크로 연 맛객 프로필·기록 작성자 이름과 사진입니다(PublicTasterController). 로그인한 목록과 같은
     * TasterView이고, 보는 사람과 견주는 값(matchScore·trustScore·trustLevel)은 null입니다. 프로필이 없거나 신고로 가려진 맛객은
     * 빠지고, 요청한 순서대로 돌려줍니다. 구독자 수가 로그인한 목록과 같도록 만료 회차를 먼저 정리합니다(그래서 쓰기 트랜잭션).
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public List<TasterView> publicTasters(Set<UUID> accountIds) {
        if (accountIds.isEmpty()) return List.of();
        subscriptions.expireEndedSubscriptions();
        Map<String, TasterView> byId = profiles(
                        "p.account_id = ANY(?::uuid[])",
                        new Object[] {JdbcArrays.uuidParam(accountIds)},
                        (accountId, profileTags) -> Comparison.NONE)
                .stream()
                .collect(Collectors.toMap(TasterView::tasterId, Function.identity()));
        return accountIds.stream()
                .map(id -> byId.get(id.toString()))
                .filter(Objects::nonNull)
                .toList();
    }

    /**
     * 맛객 프로필을 TasterView로 읽습니다. 신고로 가려진 맛객은 늘 뺍니다. 배경 사진·구독자 수·프로필 태그는 맛객마다 상관
     * 서브쿼리로 한 번에 읽습니다(맛객별 추가 조회 없음).
     *
     * @param condition 고를 맛객 조건(코드의 고정 SQL 조각, 값은 conditionArgs를 차례로 ?에 바인딩)
     * @param compare 보는 사람과 견주는 값(취향 %·신뢰)을 맛객 ID와 프로필 태그로 정합니다.
     */
    private List<TasterView> profiles(
            String condition, Object[] conditionArgs, BiFunction<UUID, List<String>, Comparison> compare) {
        return jdbc.query(
                """
                SELECT p.account_id, p.nickname, p.avatar_variant,
                       p.activity_scope, p.activity_regions, p.intro, %s, %s,
                       %s AS subscriber_count,
                       %s
                FROM user_profiles p
                WHERE %s AND NOT %s
                ORDER BY subscriber_count DESC, p.nickname
                """
                        .formatted(
                                ProfileQueries.AVATAR_ID,
                                ProfileQueries.COVER_PHOTO_IDS,
                                SUBSCRIBER_COUNT.formatted("p.account_id"),
                                ProfileQueries.PROFILE_TAG_NAMES,
                                condition,
                                ProfileQueries.hiddenFromOthers("p.account_id")),
                (rs, row) -> {
                    UUID accountId = rs.getObject("account_id", UUID.class);
                    List<String> profileTags = JdbcArrays.strings(rs, "profile_tags");
                    Comparison comparison = compare.apply(accountId, profileTags);
                    return new TasterView(
                            accountId.toString(),
                            rs.getString("nickname"),
                            ProfileQueries.avatarUrl(rs, accountId),
                            rs.getInt("avatar_variant"),
                            ProfileQueries.coverUrls(rs, accountId),
                            ActivityScope.valueOf(rs.getString("activity_scope")),
                            JdbcArrays.strings(rs, "activity_regions"),
                            rs.getString("intro"),
                            rs.getInt("subscriber_count"),
                            profileTags,
                            comparison.matchScore(),
                            comparison.trustScore(),
                            comparison.trustLevel());
                },
                conditionArgs);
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

    /** 보는 사람과 견준 값(TasterView의 matchScore·trustScore·trustLevel)입니다. 보는 사람이 없는 공개 보기는 NONE(모두 null)입니다. */
    private record Comparison(Integer matchScore, Integer trustScore, TrustLevel trustLevel) {
        static final Comparison NONE = new Comparison(null, null, null);
    }
}
