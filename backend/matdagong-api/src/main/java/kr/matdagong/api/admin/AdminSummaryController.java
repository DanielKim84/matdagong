package kr.matdagong.api.admin;

import kr.matdagong.community.admin.ProfilePhotoModeration;
import kr.matdagong.community.admin.TagRequestModeration;
import kr.matdagong.community.admin.TasterAppealModeration;
import kr.matdagong.community.admin.TasterReportModeration;
import kr.matdagong.place.admin.PlacePhotoModeration;
import kr.matdagong.place.admin.PlaceReportModeration;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 다공 관리자 화면(dagong-admin) 왼쪽 메뉴의 "처리할 것" 수입니다. 관리자 토큰만 들어옵니다(SecurityConfig.adminApiSecurity).
 * 두 DB에 걸친 수를 한 번에 돌려주므로 모듈 밖인 이곳에 둡니다. 각 메뉴 목록이 위쪽 칩에 쓰는 countOpen을 그대로 불러, 메뉴 숫자와
 * 목록이 늘 같은 기준이 되게 합니다.
 */
@RestController
public class AdminSummaryController {
    private final TasterReportModeration tasterReports;
    private final TasterAppealModeration appeals;
    private final TagRequestModeration tagRequests;
    private final PlaceReportModeration placeReports;
    private final PlacePhotoModeration placePhotos;
    private final ProfilePhotoModeration profilePhotos;

    public AdminSummaryController(
            TasterReportModeration tasterReports,
            TasterAppealModeration appeals,
            TagRequestModeration tagRequests,
            PlaceReportModeration placeReports,
            PlacePhotoModeration placePhotos,
            ProfilePhotoModeration profilePhotos) {
        this.tasterReports = tasterReports;
        this.appeals = appeals;
        this.tagRequests = tagRequests;
        this.placeReports = placeReports;
        this.placePhotos = placePhotos;
        this.profilePhotos = profilePhotos;
    }

    @GetMapping("/api/v1/admin/summary")
    public AdminSummary summary() {
        var seenUntil = profilePhotos.seenUntil();
        return new AdminSummary(
                placePhotos.countNewPhotos(seenUntil) + profilePhotos.countNewPhotos(seenUntil),
                tasterReports.countOpen(),
                appeals.countOpen(),
                tagRequests.countOpen(),
                placeReports.countOpen());
    }

    /** 메뉴별 처리할 것 수입니다. 이름은 관리자 화면 menus.ts의 Summary와 같습니다. */
    public record AdminSummary(int photos, int tasterReports, int appeals, int tagRequests, int placeReports) {}
}
