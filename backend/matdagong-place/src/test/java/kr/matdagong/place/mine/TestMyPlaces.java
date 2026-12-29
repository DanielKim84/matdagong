package kr.matdagong.place.mine;

import java.util.List;
import java.util.Objects;
import java.util.UUID;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.place.catalog.PlaceModels.PlaceSummaryView;
import kr.matdagong.place.catalog.PlaceSummaryLoader;
import kr.matdagong.place.draft.QuickDraftModels.QuickPlaceDraftView;
import kr.matdagong.place.draft.QuickDraftService;
import kr.matdagong.place.location.NearbyPlaceGuard;
import kr.matdagong.place.mine.MyPlaceModels.MyPlaceList;
import kr.matdagong.place.mine.MyPlaceModels.MyPlaceView;
import kr.matdagong.place.mine.MyPlaceService.MyPlaceQuery;
import kr.matdagong.place.profile.TestHiddenTasters;
import kr.matdagong.place.profile.TestOperationSettings;
import kr.matdagong.place.profile.TestTasterDirectory;
import kr.matdagong.place.visit.PlaceVisitService;
import org.springframework.jdbc.core.JdbcTemplate;

/** 테스트가 내 장소(내 기록·다녀온 곳·하트 등)를 확인할 때 쓰는 MyPlaceService와 첫 묶음 읽기입니다. */
public final class TestMyPlaces {
    private TestMyPlaces() {}

    public static MyPlaceService create(JdbcTemplate jdbc) {
        return new MyPlaceService(
                jdbc,
                new PlaceSummaryLoader(
                        jdbc, TestOperationSettings.standard(), TestTasterDirectory.empty(), TestHiddenTasters.none()),
                new QuickDraftService(jdbc, new NearbyPlaceGuard(jdbc), new PlaceVisitService(jdbc)),
                TestOperationSettings.standard());
    }

    /** 조건 없는 요청입니다. */
    public static MyPlaceQuery query(MyPlaceList kind) {
        return new MyPlaceQuery(kind, null, null, null, null, null, null, null, null, KoreaTime.ZONE);
    }

    /** 그 목록 첫 묶음의 줄입니다. */
    public static List<MyPlaceView> rows(MyPlaceService service, UUID accountId, MyPlaceList kind) {
        return service.list(accountId, query(kind)).items();
    }

    /** 그 목록 첫 묶음의 장소입니다. */
    public static List<PlaceSummaryView> places(MyPlaceService service, UUID accountId, MyPlaceList kind) {
        return rows(service, accountId, kind).stream().map(MyPlaceView::place).toList();
    }

    /** 빠른 저장한 곳 목록(기록하기 1단계 이어 쓰기)의 빠른 저장입니다. */
    public static List<QuickPlaceDraftView> drafts(MyPlaceService service, UUID accountId) {
        return rows(service, accountId, MyPlaceList.DRAFTS).stream()
                .map(MyPlaceView::draft)
                .filter(Objects::nonNull)
                .toList();
    }
}
