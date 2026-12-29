package kr.matdagong.place.catalog;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import kr.matdagong.common.jdbc.Sql;
import kr.matdagong.place.catalog.PlaceModels.DiscoverCluster;
import kr.matdagong.place.catalog.PlaceModels.MapArea;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;

/**
 * 지도 핀을 배율에 맞춘 격자로 묶는 규칙입니다. 발견 지도 핀(PlaceDiscoverService.pins)과 내 지도 핀(내 장소 MyPlaceService.pins)이 같은
 * 규칙으로 묶습니다. 단순히 N곳에서 자르지 않고 모든 장소가 핀이나 묶음 수에 듭니다. 한 사람의 장소를 그리는 지도(내 지도
 * MyPlaceService.pins, 맛객 프로필 맛집 지도 PlaceBrowseService.tasterPins)는 "수·감싸는 범위 세기 → 범위 안 거르기 → 핀·묶음 나누기"가
 * 같아 {@link #extent}·{@link #marks}를 함께 씁니다.
 * <ul>
 *   <li>배율이 {@link #CLUSTER_LEVEL} 이상(넓게 봄)이면 모두 묶음 마커입니다: 위경도를 {@link #CLUSTER_CELL_DEGREES} × 2^(배율−
 *       CLUSTER_LEVEL) 칸으로 나눠 칸마다 평균 위치와 수를 보냅니다.
 *   <li>더 가까이 볼 때 장소가 {@link #MAX_PINS} 이하면 모두 핀, 넘으면 핀 크기쯤 되는 칸(묶음 칸의 1/4)으로 묶어 한 곳뿐인 칸은 핀,
 *       여러 곳인 칸은 묶음입니다. 칸 크기가 배율을 따라가므로 화면에 그리는 마커 수는 장소 수와 상관없이 화면 크기만큼입니다.
 * </ul>
 *
 * @param clustersOnly 넓게 봐서 모두 묶음으로 보낼지
 * @param cell 묶음 칸 크기(도)
 */
public record MapPinGrid(boolean clustersOnly, double cell) {
    /**
     * 이 배율(카카오 level)부터 핀 대신 묶음 마커만 그립니다. 묶음 칸은 이 배율에서 CLUSTER_CELL_DEGREES이고 한 단계 넓어질 때마다 두 배라,
     * 화면에서는 늘 비슷한 크기의 칸입니다. 화면 components/mapMarkers의 CLUSTER_LEVEL과 같은 값입니다.
     */
    public static final int CLUSTER_LEVEL = 7;

    static final double CLUSTER_CELL_DEGREES = 0.018;

    /** CLUSTER_LEVEL보다 가까이 볼 때 핀을 하나씩 그리는 최대 수입니다. 넘으면 칸으로 묶습니다(어떤 장소도 버리지 않음). */
    public static final int MAX_PINS = 100;

    private static final int CLOSE_CELL_DIVISOR = 4;

    /** 배율(없으면 CLUSTER_LEVEL 바로 아래, 핀으로 보는 배율)에 맞는 격자입니다. */
    public static MapPinGrid of(Integer zoomLevel) {
        int zoom = zoomLevel == null ? CLUSTER_LEVEL - 1 : zoomLevel;
        boolean clustersOnly = zoom >= CLUSTER_LEVEL;
        double cell =
                CLUSTER_CELL_DEGREES * Math.pow(2, zoom - CLUSTER_LEVEL) / (clustersOnly ? 1 : CLOSE_CELL_DIVISOR);
        return new MapPinGrid(clustersOnly, cell);
    }

    /**
     * source CTE(칼럼 place_id·latitude·longitude 포함, WITH … 이 앞에 있어야 함) 뒤에 격자 CTE와 마지막 SELECT를 붙입니다. 돌려주는
     * 줄은 source 칼럼에 total_count(모든 장소 수)·cell_count·cell_latitude·cell_longitude(칸의 수·평균 위치)를 더한 것이고, 핀으로 그릴
     * 장소는 모두, 묶음으로 그릴 칸은 칸마다 한 줄만 옵니다. 어느 쪽인지는 {@link #isPin}으로 가립니다.
     */
    public Sql appendTo(Sql sql, String source) {
        return sql.add(
                """
                , cells AS (
                    SELECT f.*, count(*) OVER () AS total_count,
                           floor(f.latitude / ?) AS cell_row, floor(f.longitude / ?) AS cell_column
                    FROM %1$s f
                ),
                grouped AS (
                    SELECT c.*,
                           count(*) OVER (PARTITION BY c.cell_row, c.cell_column) AS cell_count,
                           avg(c.latitude) OVER (PARTITION BY c.cell_row, c.cell_column) AS cell_latitude,
                           avg(c.longitude) OVER (PARTITION BY c.cell_row, c.cell_column) AS cell_longitude,
                           row_number() OVER (PARTITION BY c.cell_row, c.cell_column ORDER BY c.place_id) AS cell_rank
                    FROM cells c
                )
                SELECT * FROM grouped WHERE (NOT ?::boolean AND total_count <= ?) OR cell_rank = 1
                """
                        .formatted(source),
                cell,
                cell,
                clustersOnly,
                MAX_PINS);
    }

    /** {@link #appendTo}가 돌려준 한 줄이 핀(아니면 칸의 묶음 마커)인지입니다. */
    public boolean isPin(int totalCount, int cellCount) {
        return !clustersOnly && (totalCount <= MAX_PINS || cellCount == 1);
    }

    /**
     * scoped CTE의 장소 수와 그 장소를 모두 감싸는 범위입니다.
     *
     * @param totalCount 모든 장소 수
     * @param visibleCount visible 범위 안 장소 수(visible을 주지 않았으면 0)
     * @param bounds 모든 장소를 감싸는 범위. 장소가 없으면 null
     */
    public record Extent(int totalCount, int visibleCount, MapArea bounds) {}

    /** 핀으로 그릴 장소(P는 지도마다 다른 핀 모양)와 묶음 마커입니다. */
    public record Marks<P>(List<P> pins, List<DiscoverCluster> clusters) {}

    /** {@link #marks}가 핀으로 그릴 한 줄을 그 지도의 핀 모양으로 읽는 함수입니다. */
    @FunctionalInterface
    public interface PinReader<P> {
        P read(ResultSet rs) throws SQLException;
    }

    /**
     * scoped CTE(칼럼 latitude·longitude 포함)로 연 SQL 뒤에 붙여 장소 수와 감싸는 범위를 셉니다. 지도 범위 없이 처음 부를 때 화면이 이
     * 범위로 지도를 맞춥니다.
     *
     * @param scoped "WITH scoped AS (…)"까지 적은 SQL(이 메서드가 뒤에 덧붙이므로 부를 때마다 새로 만듦)
     * @param visible 그 안의 수를 따로 셀 범위. 없으면 null
     */
    public static Extent extent(JdbcTemplate jdbc, Sql scoped, MapArea visible) {
        // visible이 없으면 BETWEEN 0 AND -1(늘 거짓)로 0을 셉니다.
        scoped.add(
                """
                 SELECT count(*) FILTER (WHERE latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?) AS visible_count,
                        count(*) AS total_count,
                        min(latitude) AS min_latitude, max(latitude) AS max_latitude,
                        min(longitude) AS min_longitude, max(longitude) AS max_longitude
                 FROM scoped""",
                visible == null ? 0 : visible.south(),
                visible == null ? -1 : visible.north(),
                visible == null ? 0 : visible.west(),
                visible == null ? -1 : visible.east());
        return jdbc.queryForObject(
                scoped.text(),
                (rs, row) -> new Extent(
                        rs.getInt("total_count"),
                        rs.getInt("visible_count"),
                        rs.getInt("total_count") == 0
                                ? null
                                : new MapArea(
                                        rs.getDouble("min_latitude"),
                                        rs.getDouble("min_longitude"),
                                        rs.getDouble("max_latitude"),
                                        rs.getDouble("max_longitude"))),
                scoped.args());
    }

    /**
     * scoped CTE(칼럼 place_id·latitude·longitude 포함)의 장소 가운데 지도 범위 area 안을 배율에 맞춰 핀·묶음으로 나눕니다
     * ({@link #appendTo}·{@link #isPin}).
     *
     * @param scoped "WITH scoped AS (…)"까지 적은 SQL(이 메서드가 뒤에 덧붙이므로 부를 때마다 새로 만듦)
     * @param pin 핀으로 그릴 줄(scoped 칼럼이 그대로 있음)을 읽는 함수
     */
    public static <P> Marks<P> marks(JdbcTemplate jdbc, Sql scoped, MapArea area, Integer zoomLevel, PinReader<P> pin) {
        MapPinGrid grid = of(zoomLevel);
        scoped.add(
                """
                , filtered AS (
                    SELECT * FROM scoped WHERE latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?
                )""",
                area.south(),
                area.north(),
                area.west(),
                area.east());
        grid.appendTo(scoped, "filtered");
        List<P> pins = new ArrayList<>();
        List<DiscoverCluster> clusters = new ArrayList<>();
        jdbc.query(
                scoped.text(),
                (RowCallbackHandler) rs -> {
                    if (grid.isPin(rs.getInt("total_count"), rs.getInt("cell_count"))) {
                        pins.add(pin.read(rs));
                    } else {
                        clusters.add(new DiscoverCluster(
                                rs.getDouble("cell_latitude"),
                                rs.getDouble("cell_longitude"),
                                rs.getInt("cell_count")));
                    }
                },
                scoped.args());
        return new Marks<>(pins, clusters);
    }
}
