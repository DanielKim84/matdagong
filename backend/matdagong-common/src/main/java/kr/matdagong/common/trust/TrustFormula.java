package kr.matdagong.common.trust;

import kr.matdagong.common.module.OperationSettings;
import kr.matdagong.common.setting.OperationSetting;

/**
 * 보는 사람과 맛객 사이의 취향 %·신뢰 %·신뢰 등급을 내는 SQL 조각입니다. 맛객 목록(커뮤니티 TasterQuery)과 발견 목록·지도 핀·내 장소
 * 대표 맛객(장소 TasterAffinity)이 같은 식을 쓰도록 한 곳에 둡니다(2026-12-22 점검 3·4번: 장소 DB에서도 추천순을 SQL로 정함).
 * 두 모듈은 DB가 달라 입력 표만 다르고(커뮤니티 user_profile_tags, 장소 taster_profile_tags 복사본) 식은 같습니다. 식을 바꾸면 두
 * 곳이 함께 바뀌고, 화면은 숫자 기준을 갖지 않고 서버가 정한 값·등급만 봅니다(models/trust).
 *
 * <ul>
 *   <li>취향 %: 내 취향 태그를 분류별로 묶고, 분류마다 (맛객 태그와 겹친 수 ÷ 내가 그 분류에서 고른 수)를 낸 뒤 내가 고른 분류의
 *       평균입니다(분류마다 같은 무게). 내가 고른 취향 태그가 없으면 null, 겹친 태그가 없으면 0입니다.
 *   <li>신뢰 %: (경험 비중 × 둘 다 좋았던 비율 + 태그 비중 × 같은 맛집 태그 일치 + 취향 비중 × 취향 %) ÷ 쓴 비중의 합입니다. 재료가
 *       없는 항목은 비중에서도 뺍니다. 함께 다녀온 맛집이 없으면 null입니다.
 *   <li>등급: 함께 다녀온 곳이 기준보다 적으면 LEARNING(표본이 적으면 0%·100%로 흔들림), 기준 % 이상이면 TRUSTED, 기준 % 미만이면
 *       DIFFERENT, 나머지 NORMAL입니다. 비중·기준은 관리자 "운영 설정"의 맛객 신뢰 값입니다.
 * </ul>
 */
public final class TrustFormula {
    private TrustFormula() {}

    /**
     * 내 취향 태그 CTE 두 개(my_tags(tag_group, tag_id), my_groups(tag_group, picked))입니다. 앞에 쉼표가 없고 뒤에 쉼표가 붙습니다.
     *
     * @param profileTags 계정별 취향 태그 표(account_id, tag_id). 자리표시자 하나(보는 사람 계정 ID)를 씁니다.
     * @param groupOf 태그 번호로 분류를 찾는 조인(별칭 selected의 tag_id). 커뮤니티는 taste_tags, 장소는 복사본의 tag_group 칼럼.
     */
    public static String myTags(String profileTags, String groupOf) {
        return """
                my_tags AS (
                    SELECT %2$s AS tag_group, selected.tag_id FROM %1$s selected
                    WHERE selected.account_id = ?::uuid
                ),
                my_groups AS (SELECT tag_group, count(*) AS picked FROM my_tags GROUP BY tag_group),
                """
                .formatted(profileTags, groupOf);
    }

    /**
     * 그 맛객의 취향 %입니다(my_tags·my_groups CTE가 있어야 함). LEFT JOIN LATERAL로 붙여 match_score 칼럼으로 씁니다. 맛객마다 내 태그
     * 수만큼 기본 키(account_id, tag_id)로 찾아 셉니다. 겹친 태그가 없어 줄이 없으면 바깥에서 COALESCE(…, 0)로 0을 씁니다.
     *
     * @param profileTags 계정별 취향 태그 표(account_id, tag_id)
     * @param accountColumn 맛객 계정 ID 칼럼(바깥 표의 칼럼)
     */
    public static String matchScoreLateral(String profileTags, String accountColumn) {
        return """
                (
                    SELECT round(sum(hit.matched::numeric / g.picked) * 100 / (SELECT count(*) FROM my_groups))::int
                        AS match_score
                    FROM (
                        SELECT mine.tag_group, count(*) AS matched FROM my_tags mine
                        JOIN %1$s other ON other.account_id = %2$s AND other.tag_id = mine.tag_id
                        GROUP BY mine.tag_group
                    ) hit
                    JOIN my_groups g ON g.tag_group = hit.tag_group
                )"""
                .formatted(profileTags, accountColumn);
    }

    /** 내가 고른 취향 태그가 있으면 겹친 수로(없으면 0) 취향 %를, 없으면 null을 내는 식입니다. matched는 matchScoreLateral의 결과 칼럼입니다. */
    public static String matchScore(String matched) {
        return "CASE WHEN EXISTS (SELECT 1 FROM my_groups) THEN COALESCE(%s, 0) END".formatted(matched);
    }

    /**
     * 신뢰 % 식입니다. alias 표에 agreed_count·conflict_count·tag_percent·match_score 칼럼이 있어야 합니다(재료가 없으면 tag_percent·
     * match_score는 null).
     */
    public static String trustScore(OperationSettings settings, String alias) {
        int experience = settings.number(OperationSetting.TRUST_EXPERIENCE_WEIGHT);
        int tag = settings.number(OperationSetting.TRUST_TAG_WEIGHT);
        int taste = settings.number(OperationSetting.TRUST_TASTE_WEIGHT);
        return """
                CASE WHEN %4$s.agreed_count + %4$s.conflict_count > 0 THEN round(
                    (%1$d * %4$s.agreed_count * 100.0 / (%4$s.agreed_count + %4$s.conflict_count)
                     + CASE WHEN %4$s.tag_percent IS NOT NULL THEN %2$d * %4$s.tag_percent ELSE 0 END
                     + CASE WHEN %4$s.match_score IS NOT NULL THEN %3$d * %4$s.match_score ELSE 0 END)
                    / (%1$d + CASE WHEN %4$s.tag_percent IS NOT NULL THEN %2$d ELSE 0 END
                       + CASE WHEN %4$s.match_score IS NOT NULL THEN %3$d ELSE 0 END))::int END"""
                .formatted(experience, tag, taste, alias);
    }

    /** 신뢰 등급 식입니다. alias 표에 trust_score·agreed_count·conflict_count 칼럼이 있어야 합니다. */
    public static String trustLevel(OperationSettings settings, String alias) {
        return """
                CASE WHEN %4$s.trust_score IS NULL THEN NULL
                     WHEN %4$s.agreed_count + %4$s.conflict_count < %1$d THEN 'LEARNING'
                     WHEN %4$s.trust_score >= %2$d THEN 'TRUSTED'
                     WHEN %4$s.trust_score < %3$d THEN 'DIFFERENT'
                     ELSE 'NORMAL' END"""
                .formatted(
                        settings.number(OperationSetting.TRUST_MIN_SHARED_PLACES),
                        settings.number(OperationSetting.TRUST_TRUSTED_PERCENT),
                        settings.number(OperationSetting.TRUST_DIFFERENT_PERCENT),
                        alias);
    }
}
