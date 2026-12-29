package kr.matdagong.api.admin;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoKind;
import kr.matdagong.community.admin.ReportModerationModels.ReportedTaster;
import kr.matdagong.place.admin.PlaceReportModeration.ReceivedReport;
import kr.matdagong.place.report.PlaceReportModels.PlaceReportReason;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * 관리자 응답 record에서 서버끼리만 쓰는 칸(@JsonIgnore)이 응답 JSON에 실리지 않는지 확인합니다. 닉네임을 찾거나 목록 위치를 만드는 데는
 * 계속 쓰므로 record에는 남아 있습니다(dagong-admin 화면 타입에도 없는 칸).
 */
class AdminResponseJsonTest {
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final UUID ACCOUNT = UUID.fromString("70000000-0000-0000-0000-000000000001");

    @Test
    void 사진_목록_한_장은_올린_사람_계정_ID를_싣지_않는다() {
        ModeratedPhoto photo = new ModeratedPhoto(
                PhotoKind.RECORD, UUID.randomUUID(), ACCOUNT, "골목맛객", "연남옥", Instant.EPOCH, "/x", 0, null);

        String json = JSON.writeValueAsString(photo);

        assertThat(photo.accountId()).isEqualTo(ACCOUNT);
        assertThat(json).contains("\"nickname\":\"골목맛객\"").doesNotContain("accountId", ACCOUNT.toString());
    }

    @Test
    void 받은_가게_제보는_제보한_사람_계정_ID를_싣지_않는다() {
        ReceivedReport report = new ReceivedReport(
                        UUID.randomUUID(), ACCOUNT, null, PlaceReportReason.WRONG_PHONE, "전화번호가 바뀌었어요.", Instant.EPOCH)
                .withReporterName("골목맛객");

        String json = JSON.writeValueAsString(report);

        assertThat(json).contains("\"reporterName\":\"골목맛객\"").doesNotContain("accountId", ACCOUNT.toString());
    }

    @Test
    void 확인할_맛객_한_줄은_목록_위치에만_쓰는_신고_시각을_싣지_않는다() {
        ReportedTaster row = new ReportedTaster(ACCOUNT, "골목맛객", null, 3, List.of(), false, Instant.EPOCH);

        String json = JSON.writeValueAsString(row);

        assertThat(row.requestedAt()).isEqualTo(Instant.EPOCH);
        assertThat(json).contains("\"accountId\":\"" + ACCOUNT + "\"").doesNotContain("requestedAt");
    }
}
