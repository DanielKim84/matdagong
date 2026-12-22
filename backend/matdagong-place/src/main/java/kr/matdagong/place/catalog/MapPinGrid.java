package kr.matdagong.place.catalog;

import kr.matdagong.common.jdbc.Sql;

/**
 * 지도 핀을 배율에 맞춘 격자로 묶는 규칙입니다. 발견 지도 핀(PlaceDiscoverService.pins)과 내 지도 핀(내 장소 MyPlaceService.pins)이 같은
 * 규칙으로 묶습니다. 단순히 N곳에서 자르지 않고 모든 장소가 핀이나 묶음 수에 듭니다.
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
}
