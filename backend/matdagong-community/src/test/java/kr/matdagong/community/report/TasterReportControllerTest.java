package kr.matdagong.community.report;

import static kr.matdagong.community.report.ReportModels.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kr.matdagong.common.module.PlaceDirectory;
import kr.matdagong.common.module.PublicRecordCounts;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

/** 맛집 기록에서 한 신고의 장소는 신고당한 맛객의 공개 기록이 있을 때만 남기고, 아니면 장소만 빼고 받는지 DB 없이 확인합니다. */
class TasterReportControllerTest {
    private static final UUID REPORTER = UUID.fromString("40000000-0000-0000-0000-000000000001");
    private static final UUID TARGET = UUID.fromString("30000000-0000-0000-0000-000000000001");
    private static final UUID PUBLIC_PLACE = UUID.fromString("50000000-0000-0000-0000-000000000001");
    private static final UUID PRIVATE_PLACE = UUID.fromString("50000000-0000-0000-0000-000000000002");

    private final List<ReportRequest> received = new ArrayList<>();
    private final TasterReportController controller = new TasterReportController(
            new TasterReportService(null, null) {
                @Override
                public void report(UUID reporterId, UUID targetId, ReportRequest request) {
                    received.add(request);
                }
            },
            new PlaceDirectory() {
                @Override
                public Optional<RecordedPlace> ownRecord(UUID accountId, String placeId) {
                    if (!accountId.equals(TARGET)) return Optional.empty();
                    if (placeId.equals(PUBLIC_PLACE.toString()))
                        return Optional.of(new RecordedPlace(placeId, "공개", true));
                    if (placeId.equals(PRIVATE_PLACE.toString()))
                        return Optional.of(new RecordedPlace(placeId, "비공개", false));
                    return Optional.empty();
                }

                @Override
                public Map<UUID, TrustStats> trustStats(UUID accountId) {
                    return Map.of();
                }

                @Override
                public Map<UUID, PublicRecordCounts> avoidedRecordCounts(UUID viewerId) {
                    return Map.of();
                }

                @Override
                public Map<UUID, Integer> scopedRecordCounts(UUID viewerId, RecordArea area) {
                    return Map.of();
                }

                @Override
                public void saveProfileTags(UUID accountId, List<ProfileTag> tags) {}

                @Override
                public void replaceProfileTags(List<ProfileTag> tags) {}
            });

    @Test
    void 프로필에서_한_신고와_공개_기록이_있는_장소의_신고는_받는다() {
        controller.report(jwt(), TARGET, request(null));
        controller.report(jwt(), TARGET, request(PUBLIC_PLACE));

        assertThat(received).extracting(ReportRequest::placeId).containsExactly(null, PUBLIC_PLACE);
    }

    @Test
    void 기록이_없거나_나만_보기_기록인_장소의_신고는_장소만_빼고_받는다() {
        controller.report(jwt(), TARGET, request(UUID.fromString("50000000-0000-0000-0000-000000000009")));
        controller.report(jwt(), TARGET, request(PRIVATE_PLACE));

        assertThat(received).hasSize(2).allSatisfy(request -> {
            assertThat(request.placeId()).isNull();
            assertThat(request.memo()).isEqualTo("기록 사진에 다른 가게 광고가 있어요.");
        });
    }

    private static ReportRequest request(UUID placeId) {
        return new ReportRequest(ReportReason.SPAM, "기록 사진에 다른 가게 광고가 있어요.", placeId);
    }

    private static Jwt jwt() {
        return Jwt.withTokenValue("token")
                .header("alg", "none")
                .subject(REPORTER.toString())
                .build();
    }
}
