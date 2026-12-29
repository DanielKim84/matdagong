package kr.matdagong.common.moderation;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiFunction;
import kr.matdagong.common.jdbc.JdbcArrays;

/**
 * 관리자 목록 한 줄의 "이유별 건수"입니다. 가게 제보(장소 모듈 PlaceReportModeration)와 맛객 신고(커뮤니티 모듈
 * ReportModerationModels)가 이유 enum만 다르고 같은 규칙으로 세므로 여기 한 곳에 둡니다.
 */
public final class ReasonCounts {
    private ReasonCounts() {}

    /**
     * SQL의 array_agg(reason) 칼럼을 이유별 건수로 바꿉니다. 많은 것부터, 건수가 같으면 enum에 적은 순서입니다.
     *
     * @param type 이유 enum(DB 값과 이름이 같음)
     * @param make 모듈마다 따로 둔 응답 record(reason, count)를 만드는 함수
     */
    public static <R extends Enum<R>, C> List<C> of(
            ResultSet rs, String column, Class<R> type, BiFunction<R, Integer, C> make) throws SQLException {
        Map<R, Integer> counts = new EnumMap<>(type);
        for (String reason : JdbcArrays.strings(rs, column)) {
            counts.merge(Enum.valueOf(type, reason), 1, Integer::sum);
        }
        // EnumMap이 enum 순서로 돌고 정렬이 안정적이라, 건수만 견줘도 같은 건수끼리는 enum 순서가 남습니다.
        return counts.entrySet().stream()
                .sorted(Map.Entry.<R, Integer>comparingByValue(Comparator.reverseOrder()))
                .map(entry -> make.apply(entry.getKey(), entry.getValue()))
                .toList();
    }
}
