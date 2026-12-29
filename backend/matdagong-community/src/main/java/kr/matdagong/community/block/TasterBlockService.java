package kr.matdagong.community.block;

import static kr.matdagong.community.block.BlockModels.*;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.web.ApiErrors;
import kr.matdagong.community.CommunityDatabase;
import kr.matdagong.community.profile.ProfileQueries;
import kr.matdagong.community.subscription.SubscriptionService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 맛객 차단입니다(2026-12-29 사용자 결정). 차단한 사람에게만 적용됩니다:
 *
 * <ul>
 *   <li>차단당한 맛객은 그 사람의 맛객 탭·프로필(TasterQuery.tasters의 NOT_BLOCKED)에서 빠지고, 그 맛객의 기록은 발견·피드·맛집 상세·
 *       지도에서 빠집니다(장소 모듈 HiddenTasters가 TasterDirectory.blockedTasters로 읽어 가려진 맛객과 함께 뺌).
 *   <li>차단하는 순간 둘 사이의 구독을 양쪽 모두 끊고(SubscriptionService.endBetween), 차단당한 맛객은 차단한 사람을 다시 구독하지
 *       못합니다(SubscriptionService.subscribe).
 * </ul>
 * 차단을 풀어도 끊긴 구독은 되살리지 않습니다. 차단은 설정 "차단한 맛객"에서만 풉니다(차단한 맛객의 프로필은 열리지 않으므로).
 */
@Service
public class TasterBlockService {
    private final JdbcTemplate jdbc;
    private final SubscriptionService subscriptions;

    public TasterBlockService(@CommunityDatabase JdbcTemplate jdbc, SubscriptionService subscriptions) {
        this.jdbc = jdbc;
        this.subscriptions = subscriptions;
    }

    /** 이미 차단한 맛객이면 그대로 성공합니다(두 번 눌러도 같은 결과). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void block(UUID blockerId, UUID targetId) {
        if (blockerId.equals(targetId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "내 프로필은 차단할 수 없어요.");
        }
        if (!ProfileQueries.exists(jdbc, blockerId)) throw ApiErrors.profileRequired();
        if (!ProfileQueries.exists(jdbc, targetId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "맛객 정보를 찾을 수 없어요.");
        }
        jdbc.update(
                """
                INSERT INTO taster_blocks (blocker_account_id, blocked_account_id) VALUES (?, ?)
                ON CONFLICT (blocker_account_id, blocked_account_id) DO NOTHING
                """,
                blockerId,
                targetId);
        subscriptions.endBetween(blockerId, targetId);
    }

    /** 차단하지 않은 맛객이어도 그대로 성공합니다. */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS)
    public void unblock(UUID blockerId, UUID targetId) {
        jdbc.update(
                "DELETE FROM taster_blocks WHERE blocker_account_id = ? AND blocked_account_id = ?",
                blockerId,
                targetId);
    }

    /** 내가 차단한 맛객을 최근에 차단한 것부터 20명씩 나눠 줍니다(색인 idx_taster_blocks_blocker_paging과 같은 순서). */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public ListSlice<BlockedTasterView> blocked(UUID blockerId, String cursor) {
        ListCursor after = ListCursor.parseOr(cursor, ListCursor.NEWEST);
        List<BlockedTasterView> rows = jdbc.query(
                """
                SELECT b.blocked_account_id, p.nickname, p.avatar_variant, %s, b.reg_dt
                FROM taster_blocks b
                JOIN user_profiles p ON p.account_id = b.blocked_account_id
                WHERE b.blocker_account_id = ? AND (b.reg_dt, b.blocked_account_id) < (?, ?)
                ORDER BY b.reg_dt DESC, b.blocked_account_id DESC
                LIMIT ?
                """
                        .formatted(ProfileQueries.AVATAR_ID),
                (rs, row) -> {
                    UUID blockedId = rs.getObject("blocked_account_id", UUID.class);
                    return new BlockedTasterView(
                            blockedId.toString(),
                            rs.getString("nickname"),
                            ProfileQueries.avatarUrl(rs, blockedId),
                            rs.getInt("avatar_variant"),
                            JdbcTimes.instant(rs, "reg_dt"));
                },
                blockerId,
                after.atUtc(),
                after.id(),
                ListSlice.APP_PAGE_SIZE + 1);
        return ListSlice.of(rows, ListSlice.APP_PAGE_SIZE, item -> new ListCursor(
                        item.blockedAt(), UUID.fromString(item.tasterId()))
                .encode());
    }

    /**
     * 그 사람이 차단한 맛객 ID입니다. 장소 모듈이 목록·상세를 보낼 때마다 묻습니다(TasterDirectory.blockedTasters). viewerId가
     * null이면(로그인 없이 보기) 비어 있습니다.
     */
    @Transactional(transactionManager = CommunityDatabase.TRANSACTIONS, readOnly = true)
    public Set<UUID> blockedBy(UUID viewerId) {
        if (viewerId == null) return Set.of();
        return Set.copyOf(jdbc.queryForList(
                "SELECT blocked_account_id FROM taster_blocks WHERE blocker_account_id = ?", UUID.class, viewerId));
    }
}
