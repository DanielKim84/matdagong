package kr.matdagong.place.trust;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.module.PlaceDirectory.ProfileTag;
import kr.matdagong.place.PlaceDatabase;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * 맛객 프로필 취향 태그의 장소 DB 복사본(taster_profile_tags)을 적습니다. 커뮤니티 모듈이 PlaceDirectory로 부르고(ProfileTagSync),
 * 장소 모듈은 이 표로 맛객 취향 %를 SQL 안에서 계산합니다(TasterAffinity, 발견 추천순·대표 맛객).
 */
@Component
public class TasterProfileTags {
    private final JdbcTemplate jdbc;

    public TasterProfileTags(@PlaceDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 그 계정 줄만 지우고 받은 태그로 다시 적습니다. 다른 계정의 태그가 섞여 와도 그 계정 것만 적습니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void save(UUID accountId, List<ProfileTag> tags) {
        jdbc.update("DELETE FROM taster_profile_tags WHERE account_id = ?", accountId);
        insert(tags.stream().filter(tag -> tag.accountId().equals(accountId)).toList());
    }

    /** 표 전체를 받은 값으로 바꿉니다(서버를 켤 때·매일 새벽·태그 분류를 옮긴 뒤). */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void replaceAll(List<ProfileTag> tags) {
        jdbc.update("DELETE FROM taster_profile_tags");
        insert(tags);
    }

    private void insert(List<ProfileTag> tags) {
        if (tags.isEmpty()) return;
        jdbc.update(
                """
                INSERT INTO taster_profile_tags (account_id, tag_id, tag_group)
                SELECT * FROM unnest(?::uuid[], ?::smallint[], ?::text[])
                ON CONFLICT (account_id, tag_id) DO UPDATE SET tag_group = EXCLUDED.tag_group
                """,
                JdbcArrays.uuidParam(tags.stream().map(ProfileTag::accountId).toList()),
                tags.stream().map(ProfileTag::tagId).toArray(Integer[]::new),
                tags.stream().map(ProfileTag::tagGroup).toArray(String[]::new));
    }
}
