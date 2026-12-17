package kr.matdagong.api.admin;

import kr.matdagong.community.admin.CommunityAdminQueue;
import kr.matdagong.community.admin.ProfilePhotoModeration;
import kr.matdagong.place.admin.PlaceAdminQueue;
import kr.matdagong.place.admin.PlacePhotoModeration;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 다공 관리자 화면(dagong-admin) 왼쪽 메뉴의 "처리할 것" 수입니다. 관리자 토큰만 들어옵니다(SecurityConfig.adminApiSecurity).
 * 두 DB에 걸친 수를 한 번에 돌려주므로 모듈 밖인 이곳에 둡니다. 각 수는 그 메뉴의 "처리할 것" 목록과 같은 기준입니다.
 */
@RestController
public class AdminSummaryController {
    private final CommunityAdminQueue community;
    private final PlaceAdminQueue place;
    private final PlacePhotoModeration placePhotos;
    private final ProfilePhotoModeration profilePhotos;

    public AdminSummaryController(
            CommunityAdminQueue community,
            PlaceAdminQueue place,
            PlacePhotoModeration placePhotos,
            ProfilePhotoModeration profilePhotos) {
        this.community = community;
        this.place = place;
        this.placePhotos = placePhotos;
        this.profilePhotos = profilePhotos;
    }

    @GetMapping("/api/v1/admin/summary")
    public AdminSummary summary() {
        var seenUntil = profilePhotos.seenUntil();
        return new AdminSummary(
                placePhotos.countNewPhotos(seenUntil) + profilePhotos.countNewPhotos(seenUntil),
                community.tasterReports(),
                community.appeals(),
                community.tagRequests(),
                place.placeReports());
    }

    /** 메뉴별 처리할 것 수입니다. 이름은 관리자 화면 menus.ts의 Summary와 같습니다. */
    public record AdminSummary(int photos, int tasterReports, int appeals, int tagRequests, int placeReports) {}
}
