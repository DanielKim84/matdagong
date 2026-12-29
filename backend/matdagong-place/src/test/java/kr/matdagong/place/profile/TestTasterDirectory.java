package kr.matdagong.place.profile;

import java.time.Instant;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;
import kr.matdagong.common.module.PublicRecordCounts;
import kr.matdagong.common.module.TasterDirectory;

/**
 * 장소 모듈 테스트가 커뮤니티 모듈 대신 쓰는 맛객 정보입니다. 작성자 프로필(모든 계정에 같은 값), 가려진 맛객, 계정별 피하고 싶은
 * 조건을 정해 두고 돌려줍니다. 맛객 목록 집계 표에 적은 기록 수는 recordCounts에 모아 테스트가 확인합니다.
 */
public record TestTasterDirectory(
        AuthorProfile author,
        Set<UUID> hidden,
        Map<UUID, Set<String>> excluded,
        Map<UUID, PublicRecordCounts> recordCounts,
        Map<UUID, List<SubscribedTaster>> subscriptions,
        Map<UUID, Set<UUID>> blocked)
        implements TasterDirectory {

    public TestTasterDirectory(AuthorProfile author, Set<UUID> hidden, Map<UUID, Set<String>> excluded) {
        this(author, hidden, excluded, new HashMap<>(), Map.of(), Map.of());
    }

    /** 프로필도 가린 맛객도 피하고 싶은 조건도 없는 상태입니다. */
    public static TestTasterDirectory empty() {
        return new TestTasterDirectory(null, Set.of(), Map.of());
    }

    public TestTasterDirectory withHidden(UUID... accountIds) {
        return new TestTasterDirectory(author, Set.of(accountIds), excluded, recordCounts, subscriptions, blocked);
    }

    public TestTasterDirectory withExcluded(UUID accountId, String... conditions) {
        return new TestTasterDirectory(
                author, hidden, Map.of(accountId, Set.of(conditions)), recordCounts, subscriptions, blocked);
    }

    /** 보는 사람(viewerId)이 차단한 맛객을 정해 둡니다. 그 사람에게만 이 맛객들의 기록이 빠집니다. */
    public TestTasterDirectory withBlocked(UUID viewerId, UUID... tasterIds) {
        return new TestTasterDirectory(
                author, hidden, excluded, recordCounts, subscriptions, Map.of(viewerId, Set.of(tasterIds)));
    }

    /**
     * 보는 사람이 구독 중인 맛객을 정해 둡니다(발견 구독 여부 거르기·추천순, 피드 구독 갈래·스토리 줄 시험). 앞에 둔 맛객일수록 최근에
     * 구독한 것으로 둡니다(커뮤니티 구독 ID 묶음과 같은 순서, 한 시간씩 앞).
     */
    public TestTasterDirectory withSubscriptions(UUID viewerId, UUID... tasterIds) {
        Instant now = Instant.now();
        List<SubscribedTaster> subscribed = IntStream.range(0, tasterIds.length)
                .mapToObj(index -> new SubscribedTaster(tasterIds[index], now.minusSeconds(3600L * index)))
                .toList();
        return new TestTasterDirectory(author, hidden, excluded, recordCounts, Map.of(viewerId, subscribed), blocked);
    }

    @Override
    public Optional<AuthorProfile> authorProfile(UUID accountId) {
        return Optional.ofNullable(author);
    }

    @Override
    public Set<UUID> hiddenTasters() {
        return hidden;
    }

    @Override
    public Set<UUID> blockedTasters(UUID viewerId) {
        return viewerId == null ? Set.of() : blocked.getOrDefault(viewerId, Set.of());
    }

    @Override
    public Set<String> excludedConditions(UUID accountId) {
        return excluded.getOrDefault(accountId, Set.of());
    }

    /** 장소 모듈 테스트는 닉네임을 쓰지 않아 비워 둡니다. */
    @Override
    public Map<UUID, String> nicknames(Collection<UUID> accountIds) {
        return Map.of();
    }

    /** 커뮤니티 모듈처럼 지금 이용 중인 구독만 돌려줍니다(끝난 구독은 withSubscriptions에 넣지 않는 것으로 흉내 냄). */
    @Override
    public List<SubscribedTaster> subscriptions(UUID viewerId) {
        // 실제 구현(커뮤니티 TasterDirectoryAdapter)처럼 로그인하지 않은 보기는 비어 있습니다.
        return viewerId == null ? List.of() : subscriptions.getOrDefault(viewerId, List.of());
    }

    /** 지도 핀 얼굴은 계정마다 "맛객" + 계정 ID 앞 글자 닉네임과 기본 캐릭터로 돌려줍니다. */
    @Override
    public Map<UUID, Face> faces(Collection<UUID> accountIds) {
        Map<UUID, Face> faces = new HashMap<>();
        accountIds.forEach(id -> faces.put(id, new Face("맛객" + id.toString().substring(0, 4), null, 1)));
        return faces;
    }

    /** 커뮤니티 집계 표처럼 공개 기록이 없으면 줄을 지웁니다. */
    @Override
    public void saveRecordCounts(UUID accountId, PublicRecordCounts counts) {
        if (counts.recordCount() == 0) recordCounts.remove(accountId);
        else recordCounts.put(accountId, counts);
    }

    @Override
    public void replaceRecordCounts(Map<UUID, PublicRecordCounts> counts) {
        recordCounts.clear();
        recordCounts.putAll(counts);
    }
}
