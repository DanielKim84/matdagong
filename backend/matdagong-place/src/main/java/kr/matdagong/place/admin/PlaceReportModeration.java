package kr.matdagong.place.admin;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import kr.matdagong.common.jdbc.JdbcArrays;
import kr.matdagong.common.jdbc.JdbcTimes;
import kr.matdagong.common.jdbc.LikePatterns;
import kr.matdagong.common.moderation.AdminActionLogs;
import kr.matdagong.common.moderation.ListCursor;
import kr.matdagong.common.text.Texts;
import kr.matdagong.place.PlaceDatabase;
import kr.matdagong.place.kakao.KakaoAddressLookup.FoundAddress;
import kr.matdagong.place.media.PlaceMediaUrls;
import kr.matdagong.place.report.PlaceReportModels.PlaceReportReason;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * 다공 관리자 "가게 제보" 화면입니다. 맛집 상세 "정보 제보"로 들어온 수정 요청을 가게마다 한 줄로 묶고, 가게 하나의 접수 제보를
 * 한 번에 처리합니다.
 * <ul>
 *   <li>고친 내용 반영: 이름·주소·전화번호를 고칩니다. 주소를 고치면 그 주소로 찾은 위치로 옮깁니다(KakaoAddressLookup).
 *       고친 가게는 기록 저장 때 카카오 값으로 덮어쓰지 않습니다(restaurant_places.admin_edited_at, PlaceUpserts).
 *   <li>폐업으로 표시: 발견 지도·검색에서 빼고, 상세·내 기록에는 폐업 표시와 함께 남깁니다(closed_at).
 *   <li>반영 안 함: 가게 정보는 그대로 둡니다.
 * </ul>
 * 제보한 사람에게 보낼 처리 알림과, 폐업·이전(주소 바꿈)을 반영했을 때 그 가게를 기록한 맛객에게 보낼 알림은 커뮤니티 모듈이라
 * matdagong-api AdminPlaceReportController가 처리 결과(HandledReports)로 보냅니다.
 */
@Service
public class PlaceReportModeration {
    /** 이 가게의 대표 사진입니다. 가리지 않은 공개 기록 사진 중 가장 최근 것입니다. */
    private static final String PLACE_PHOTO =
            """
            (SELECT ph.photo_id FROM restaurant_record_photos ph
             JOIN restaurant_records rec ON rec.record_id = ph.record_id
             WHERE rec.place_id = p.place_id AND rec.visibility = 'PUBLIC' AND ph.blocked_at IS NULL
             ORDER BY ph.reg_dt DESC, ph.photo_id LIMIT 1) AS photo_id
            """;

    private static final String OPEN_GROUPS =
            """
            SELECT r.place_id, p.place_name, p.category, p.address, p.closed_at, %s,
                   count(DISTINCT r.account_id) AS reporters, array_agg(r.reason) AS reasons, min(r.reg_dt) AS requested_at
            FROM place_reports r JOIN restaurant_places p ON p.place_id = r.place_id
            WHERE r.status = 'RECEIVED'
            GROUP BY r.place_id, p.place_id
            """
                    .formatted(PLACE_PHOTO);

    /** 한 번에 처리한 제보는 처리 시각(트랜잭션 시작 시각)·관리자·결과가 같습니다. q로 가게 이름을 찾습니다. */
    private static final String DONE_GROUPS =
            """
            SELECT r.place_id, p.place_name, p.category, p.address, p.closed_at, %s,
                   count(DISTINCT r.account_id) AS reporters, array_agg(r.reason) AS reasons, min(r.reg_dt) AS requested_at,
                   r.status, r.handled_by, r.handled_at
            FROM place_reports r JOIN restaurant_places p ON p.place_id = r.place_id
            WHERE r.status = ? AND r.handled_at IS NOT NULL AND (?::text IS NULL OR p.place_name ILIKE ? ESCAPE '\\')
            GROUP BY r.place_id, p.place_id, r.status, r.handled_by, r.handled_at
            """
                    .formatted(PLACE_PHOTO);

    private static final RowMapper<ReportedPlace> OPEN_MAPPER = (rs, row) -> place(rs, null, null, null);

    private static final RowMapper<ReportedPlace> DONE_MAPPER = (rs, row) -> place(
            rs,
            ReportResult.valueOf(rs.getString("status")),
            rs.getObject("handled_by", UUID.class),
            JdbcTimes.instant(rs, "handled_at"));

    private final JdbcTemplate jdbc;

    public PlaceReportModeration(@PlaceDatabase JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** 접수 제보가 있는 가게를 먼저 제보받은 순서로 줍니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<ReportedPlace> open(ListCursor after, int limit) {
        return jdbc.query(
                "SELECT * FROM (" + OPEN_GROUPS + ") g WHERE (requested_at, place_id) > (?, ?)"
                        + " ORDER BY requested_at, place_id LIMIT ?",
                OPEN_MAPPER,
                after.atUtc(),
                after.id(),
                limit);
    }

    /** 왼쪽 메뉴 수(PlaceAdminQueue.placeReports)와 같은 셈입니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public int countOpen() {
        return jdbc.queryForObject(
                "SELECT count(DISTINCT place_id) FROM place_reports WHERE status = 'RECEIVED'", Integer.class);
    }

    /** 반영(APPLIED)·반영 안 함(REJECTED)한 묶음을 최근 처리한 것부터 줍니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public List<ReportedPlace> handled(ReportResult result, ListCursor before, String query, int limit) {
        String pattern = pattern(query);
        return jdbc.query(
                "SELECT * FROM (" + DONE_GROUPS + ") g WHERE (handled_at, place_id) < (?, ?)"
                        + " ORDER BY handled_at DESC, place_id DESC LIMIT ?",
                DONE_MAPPER,
                result.name(),
                pattern,
                pattern,
                before.atUtc(),
                before.id(),
                limit);
    }

    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public int countHandled(ReportResult result, String query) {
        String pattern = pattern(query);
        return jdbc.queryForObject(
                "SELECT count(*) FROM (" + DONE_GROUPS + ") g", Integer.class, result.name(), pattern, pattern);
    }

    /** 오른쪽 칸입니다. 받은 제보는 접수 제보를 먼저 온 순서로 보여 줍니다(제보한 사람 이름은 matdagong-api가 채움). */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public PlaceReportDetail detail(UUID placeId) {
        PlaceReportDetail detail = jdbc
                .query(
                        """
                        SELECT p.place_id, p.place_name, p.category, p.address, p.road_address, p.lot_address,
                               p.provider_phone, p.provider_url, p.provider_code, p.provider_place_id,
                               p.latitude, p.longitude, p.closed_at, %s,
                               (SELECT count(*) FROM restaurant_records rec
                                WHERE rec.place_id = p.place_id AND rec.visibility = 'PUBLIC') AS public_records
                        FROM restaurant_places p WHERE p.place_id = ?
                        """
                                .formatted(PLACE_PHOTO),
                        (rs, row) -> new PlaceReportDetail(
                                rs.getObject("place_id", UUID.class),
                                rs.getString("place_name"),
                                rs.getString("category"),
                                rs.getString("address"),
                                rs.getString("road_address"),
                                rs.getString("lot_address"),
                                rs.getString("provider_phone"),
                                kakaoUrl(rs),
                                rs.getDouble("latitude"),
                                rs.getDouble("longitude"),
                                JdbcTimes.instant(rs, "closed_at"),
                                photoUrl(rs),
                                rs.getInt("public_records"),
                                List.of()),
                        placeId)
                .stream()
                .findFirst()
                .orElseThrow(PlaceReportModeration::notFound);
        List<ReceivedReport> reports = jdbc.query(
                """
                SELECT report_id, account_id, reason, memo, reg_dt FROM place_reports
                WHERE place_id = ? AND status = 'RECEIVED' ORDER BY reg_dt, report_id
                """,
                (rs, row) -> new ReceivedReport(
                        rs.getObject("report_id", UUID.class),
                        rs.getObject("account_id", UUID.class),
                        null,
                        PlaceReportReason.valueOf(rs.getString("reason")),
                        rs.getString("memo"),
                        JdbcTimes.instant(rs, "reg_dt")),
                placeId);
        return detail.withReports(reports);
    }

    /**
     * 고친 내용을 반영합니다. found는 주소를 바꿨을 때 그 주소로 찾은 위치이고, 주소를 그대로 두면 null입니다. 고친 칸이 하나도
     * 없으면 400입니다(그대로 두려면 반영 안 함).
     */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public HandledReports apply(UUID placeId, PlaceEdit edit, FoundAddress found, UUID adminId) {
        StoredPlace place = lock(placeId);
        String name = required(edit.name(), "가게 이름을 적어 주세요.");
        String phone = Texts.blankToNull(edit.phone());
        List<String> changes = new ArrayList<>();
        if (!name.equals(place.name())) changes.add("이름: " + place.name() + " → " + name);
        if (!Objects.equals(phone, place.phone())) changes.add("전화: " + place.phone() + " → " + phone);
        if (found != null) changes.add("주소: " + place.address() + " → " + found.address());
        if (changes.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "고친 칸이 없어요. 그대로 두려면 반영 안 함을 눌러 주세요.");
        }
        jdbc.update(
                """
                UPDATE restaurant_places
                SET place_name = ?, provider_phone = ?, admin_edited_at = now(), upd_dt = now(),
                    address = COALESCE(?, address), road_address = CASE WHEN ?::boolean THEN ? ELSE road_address END,
                    lot_address = CASE WHEN ?::boolean THEN ? ELSE lot_address END,
                    latitude = COALESCE(?, latitude), longitude = COALESCE(?, longitude)
                WHERE place_id = ?
                """,
                name,
                phone,
                found == null ? null : found.address(),
                found != null,
                found == null ? null : found.roadAddress(),
                found != null,
                found == null ? null : found.lotAddress(),
                found == null ? null : found.latitude(),
                found == null ? null : found.longitude(),
                placeId);
        return finish(place, ReportResult.APPLIED, "PLACE_REPORTS_APPLY", String.join(" / ", changes), adminId);
    }

    /** 지금 대표 주소입니다. 관리자가 주소를 바꿨는지 볼 때 씁니다(바꿨을 때만 카카오로 위치를 찾음). */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS, readOnly = true)
    public String addressOf(UUID placeId) {
        return jdbc
                .query(
                        "SELECT address FROM restaurant_places WHERE place_id = ?",
                        (rs, row) -> rs.getString(1),
                        placeId)
                .stream()
                .findFirst()
                .orElseThrow(PlaceReportModeration::notFound);
    }

    /** 폐업으로 표시합니다. 접수 제보는 반영으로 처리합니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public HandledReports close(UUID placeId, UUID adminId) {
        StoredPlace place = lock(placeId);
        jdbc.update("UPDATE restaurant_places SET closed_at = now() WHERE place_id = ?", placeId);
        return finish(place, ReportResult.APPLIED, "PLACE_CLOSE", "폐업으로 표시", adminId);
    }

    /** 가게 정보는 그대로 두고 접수 제보를 반영 안 함으로 처리합니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public HandledReports reject(UUID placeId, UUID adminId) {
        return finish(lock(placeId), ReportResult.REJECTED, "PLACE_REPORTS_REJECT", null, adminId);
    }

    /** 잘못 누른 폐업 표시를 되돌립니다(처리 끝 목록의 "되돌리기"). 제보 처리 결과는 그대로 둡니다. */
    @Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)
    public void reopen(UUID placeId, UUID adminId) {
        int updated = jdbc.update(
                "UPDATE restaurant_places SET closed_at = NULL WHERE place_id = ? AND closed_at IS NOT NULL", placeId);
        if (updated == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "폐업으로 표시한 가게가 아니에요.");
        AdminActionLogs.write(jdbc, adminId, "PLACE_REOPEN", "PLACE", placeId, null, null);
    }

    private HandledReports finish(StoredPlace place, ReportResult result, String action, String memo, UUID adminId) {
        List<ReportOwner> owners = jdbc.query(
                """
                UPDATE place_reports SET status = ?, handled_by = ?, handled_at = now()
                WHERE place_id = ? AND status = 'RECEIVED'
                RETURNING report_id, account_id
                """,
                (rs, row) ->
                        new ReportOwner(rs.getObject("report_id", UUID.class), rs.getObject("account_id", UUID.class)),
                result.name(),
                adminId,
                place.placeId());
        if (owners.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "이미 처리한 제보예요.");
        AdminActionLogs.write(jdbc, adminId, action, "PLACE", place.placeId(), null, memo);
        String placeName = jdbc.queryForObject(
                "SELECT place_name FROM restaurant_places WHERE place_id = ?", String.class, place.placeId());
        // 이 가게를 기록한 맛객입니다(나만 보기 기록 포함, 폐업 표시는 내 기록에도 보이므로). 제보한 사람은 처리 알림을 따로 받아 뺍니다.
        List<UUID> reporters = owners.stream().map(ReportOwner::accountId).toList();
        List<UUID> tasters = jdbc
                .queryForList(
                        "SELECT DISTINCT account_id FROM restaurant_records WHERE place_id = ?",
                        UUID.class,
                        place.placeId())
                .stream()
                .filter(accountId -> !reporters.contains(accountId))
                .toList();
        return new HandledReports(place.placeId(), placeName, owners, tasters);
    }

    private StoredPlace lock(UUID placeId) {
        return jdbc
                .query(
                        "SELECT place_id, place_name, address, provider_phone FROM restaurant_places WHERE place_id = ? FOR UPDATE",
                        (rs, row) -> new StoredPlace(
                                rs.getObject("place_id", UUID.class),
                                rs.getString("place_name"),
                                rs.getString("address"),
                                rs.getString("provider_phone")),
                        placeId)
                .stream()
                .findFirst()
                .orElseThrow(PlaceReportModeration::notFound);
    }

    private static String required(String value, String message) {
        String cleaned = Texts.blankToNull(value);
        if (cleaned == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
        return cleaned.strip();
    }

    private static String photoUrl(ResultSet rs) throws SQLException {
        UUID photoId = rs.getObject("photo_id", UUID.class);
        return photoId == null ? null : PlaceMediaUrls.recordPhoto(photoId);
    }

    /** 카카오 장소면 카카오맵 장소 페이지 주소입니다(저장한 주소가 없으면 장소 ID로 만듦). */
    private static String kakaoUrl(ResultSet rs) throws SQLException {
        String url = rs.getString("provider_url");
        if (url != null) return url;
        return "KAKAO".equals(rs.getString("provider_code"))
                ? "https://place.map.kakao.com/" + rs.getString("provider_place_id")
                : null;
    }

    private static List<ReasonCount> reasonCounts(ResultSet rs) throws SQLException {
        Map<PlaceReportReason, Integer> counts = new LinkedHashMap<>();
        for (String reason : JdbcArrays.strings(rs, "reasons")) {
            counts.merge(PlaceReportReason.valueOf(reason), 1, Integer::sum);
        }
        return counts.entrySet().stream()
                .map(entry -> new ReasonCount(entry.getKey(), entry.getValue()))
                .sorted(Comparator.comparingInt(ReasonCount::count).reversed().thenComparing(count -> count.reason()
                        .ordinal()))
                .toList();
    }

    private static ReportedPlace place(ResultSet rs, ReportResult result, UUID handledBy, Instant handledAt)
            throws SQLException {
        return new ReportedPlace(
                rs.getObject("place_id", UUID.class),
                rs.getString("place_name"),
                rs.getString("category"),
                rs.getString("address"),
                photoUrl(rs),
                rs.getObject("closed_at") != null,
                rs.getInt("reporters"),
                reasonCounts(rs),
                JdbcTimes.instant(rs, "requested_at"),
                result,
                handledBy,
                handledAt);
    }

    private static String pattern(String query) {
        return query == null || query.isBlank() ? null : LikePatterns.contains(query.strip());
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "가게를 찾지 못했어요.");
    }

    /** 제보 처리 결과입니다. DB place_reports.status 값과 같습니다. */
    public enum ReportResult {
        APPLIED,
        REJECTED
    }

    public record ReasonCount(PlaceReportReason reason, int count) {}

    /** 가게 제보 목록 한 줄입니다. 처리한 줄만 result·handledBy·handledAt이 있습니다. */
    public record ReportedPlace(
            UUID placeId,
            String name,
            String category,
            String address,
            String photoUrl,
            boolean closed,
            int reporters,
            List<ReasonCount> reasons,
            Instant requestedAt,
            ReportResult result,
            UUID handledBy,
            Instant handledAt) {}

    /** 받은 제보 한 건입니다. reporterName은 커뮤니티 닉네임이라 matdagong-api가 채웁니다. */
    public record ReceivedReport(
            UUID reportId,
            UUID accountId,
            String reporterName,
            PlaceReportReason reason,
            String memo,
            Instant reportedAt) {
        public ReceivedReport withReporterName(String name) {
            return new ReceivedReport(reportId, accountId, name, reason, memo, reportedAt);
        }
    }

    /** 오른쪽 칸입니다. */
    public record PlaceReportDetail(
            UUID placeId,
            String name,
            String category,
            String address,
            String roadAddress,
            String lotAddress,
            String phone,
            String kakaoUrl,
            double latitude,
            double longitude,
            Instant closedAt,
            String photoUrl,
            int publicRecords,
            List<ReceivedReport> reports) {
        public PlaceReportDetail withReports(List<ReceivedReport> items) {
            return new PlaceReportDetail(
                    placeId,
                    name,
                    category,
                    address,
                    roadAddress,
                    lotAddress,
                    phone,
                    kakaoUrl,
                    latitude,
                    longitude,
                    closedAt,
                    photoUrl,
                    publicRecords,
                    List.copyOf(items));
        }
    }

    /** 관리자가 고친 가게 정보입니다. 주소는 바꿨는지만 보고, 바꿨으면 matdagong-api가 그 주소로 위치를 찾아 함께 넘깁니다. */
    public record PlaceEdit(String name, String address, String phone) {}

    /**
     * 처리한 제보와 제보한 사람, 이 가게를 기록한 맛객(제보한 사람 빼고)입니다. 제보한 사람에게는 처리 알림
     * (NotificationService.placeReportAnswered), 맛객에게는 폐업·이전을 반영했을 때만 소식 알림
     * (NotificationService.recordedPlaceChanged)을 보냅니다. 둘 다 누르면 가게 상세가 열립니다.
     */
    public record HandledReports(UUID placeId, String placeName, List<ReportOwner> owners, List<UUID> tasters) {}

    public record ReportOwner(UUID reportId, UUID accountId) {}

    private record StoredPlace(UUID placeId, String name, String address, String phone) {}
}
