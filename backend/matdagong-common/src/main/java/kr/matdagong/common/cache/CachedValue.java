package kr.matdagong.common.cache;

import java.time.Duration;
import java.util.function.Supplier;

/**
 * 자주 읽고 드물게 바뀌는 작은 설정 표(운영 설정·태그 분류 한도·구독 상품)를 메모리에 잠시 두는 칸입니다. 이 서버에서 고치면
 * invalidate로 바로 비우고, 서버가 여러 대여도 ttl이 지나면 다시 읽어 맞춥니다. 피드·기록 저장처럼 자주 불리는 곳에서 멀리 있는 DB를
 * 매번 읽지 않으려고 둡니다.
 */
public final class CachedValue<T> {
    private final Supplier<T> loader;
    private final long ttlNanos;
    private volatile T value;
    private volatile long loadedAt;

    public CachedValue(Supplier<T> loader, Duration ttl) {
        this.loader = loader;
        this.ttlNanos = ttl.toNanos();
    }

    public T get() {
        T current = value;
        if (current == null || System.nanoTime() - loadedAt > ttlNanos) {
            current = loader.get();
            value = current;
            loadedAt = System.nanoTime();
        }
        return current;
    }

    public void invalidate() {
        value = null;
    }
}
