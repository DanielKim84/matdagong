package kr.matdagong.place.profile;

import java.util.Collection;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.module.TasterDirectory;

/**
 * 장소 모듈 테스트가 커뮤니티 모듈 대신 쓰는 맛객 정보입니다. 작성자 프로필(모든 계정에 같은 값), 가려진 맛객, 계정별 피하고 싶은
 * 조건을 정해 두고 돌려줍니다.
 */
public record TestTasterDirectory(AuthorProfile author, Set<UUID> hidden, Map<UUID, Set<String>> excluded)
        implements TasterDirectory {

    /** 프로필도 가린 맛객도 피하고 싶은 조건도 없는 상태입니다. */
    public static TestTasterDirectory empty() {
        return new TestTasterDirectory(null, Set.of(), Map.of());
    }

    public TestTasterDirectory withHidden(UUID... accountIds) {
        return new TestTasterDirectory(author, Set.of(accountIds), excluded);
    }

    public TestTasterDirectory withExcluded(UUID accountId, String... conditions) {
        return new TestTasterDirectory(author, hidden, Map.of(accountId, Set.of(conditions)));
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
    public Set<String> excludedConditions(UUID accountId) {
        return excluded.getOrDefault(accountId, Set.of());
    }

    /** 장소 모듈 테스트는 닉네임을 쓰지 않아 비워 둡니다. */
    @Override
    public Map<UUID, String> nicknames(Collection<UUID> accountIds) {
        return Map.of();
    }
}
