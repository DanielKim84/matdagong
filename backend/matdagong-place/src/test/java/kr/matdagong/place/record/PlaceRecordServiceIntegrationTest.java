package kr.matdagong.place.record;

import static kr.matdagong.place.catalog.PlaceModels.*;
import static kr.matdagong.place.record.PlaceRecordModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.UUID;
import kr.matdagong.common.module.TasterDirectory.AuthorProfile;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.place.catalog.PlaceQueryService;
import kr.matdagong.place.catalog.PlaceViewLoader;
import kr.matdagong.place.draft.QuickDraftModels.QuickPlaceDraftRequest;
import kr.matdagong.place.draft.QuickDraftService;
import kr.matdagong.place.kakao.KakaoPlaceVerifier.PlaceInfo;
import kr.matdagong.place.like.PlaceLikeService;
import kr.matdagong.place.location.DeviceLocation;
import kr.matdagong.place.location.NearbyPlaceGuard;
import kr.matdagong.place.media.PlacePhotoService;
import kr.matdagong.place.mine.MyPlaceModels.MyPlaceList;
import kr.matdagong.place.mine.MyPlaceService;
import kr.matdagong.place.mine.TestMyPlaces;
import kr.matdagong.place.profile.TestHiddenTasters;
import kr.matdagong.place.profile.TestTasteTagDirectory;
import kr.matdagong.place.trust.TasteTrustService;
import kr.matdagong.place.visit.PlaceVisitService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

/** 실제 PostgreSQL에 Flyway 스키마를 적용하고 장소 기록 저장·조회와 하트·빠른 기록 연동 SQL을 검증합니다. */
class PlaceRecordServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final String PNG =
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
    private static final UUID FIRST = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID SECOND = UUID.fromString("22222222-2222-2222-2222-222222222222");
    private static final AuthorProfile FIRST_AUTHOR = new AuthorProfile("첫맛객", false);
    private static final AuthorProfile SECOND_AUTHOR = new AuthorProfile("둘맛객", false);
    /** 아래 테스트 가게(을지로 1) 바로 앞의 기기 위치입니다. 거리 규칙은 PlaceVisitDistanceIntegrationTest가 확인합니다. */
    private static final DeviceLocation NEAR = new DeviceLocation(37.566, 126.991);

    private PlaceQueryService places;
    private PlaceLikeService likes;
    private QuickDraftService drafts;
    private PlaceRecordService service;

    private MyPlaceService mine;

    @BeforeEach
    void setUp() {
        mine = TestMyPlaces.create(jdbc);
        truncate("restaurant_places, user_place_likes, user_place_dislikes, user_place_visits, place_quick_drafts");
        places = new PlaceQueryService(jdbc, new PlaceViewLoader(jdbc, TestHiddenTasters.none()));
        NearbyPlaceGuard nearby = new NearbyPlaceGuard(jdbc);
        likes = new PlaceLikeService(jdbc, nearby, new TasteTrustService(jdbc));
        PlaceVisitService visits = new PlaceVisitService(jdbc);
        drafts = new QuickDraftService(jdbc, nearby, visits);
        service = new PlaceRecordService(
                jdbc,
                places,
                new PlaceRecordContentWriter(jdbc, new PlacePhotoService(jdbc), TestTasteTagDirectory.standard()),
                drafts,
                likes,
                nearby,
                visits,
                new TasteTrustService(jdbc));
    }

    @Test
    void 비공개_기록_사진은_base64가_아닌_고정_주소로_내려가고_다른_사람에게는_보이지_않는다() {
        PlaceView created = service.createRecord(
                        FIRST,
                        FIRST_AUTHOR,
                        unverified("국밥집"),
                        request("국밥집", RecordVisibility.PRIVATE, List.of(new MenuInput("국밥", 9000, PNG)), List.of(PNG)))
                .place();

        // 내 기록 목록은 목록 줄 모양(내 기록 mine만)입니다.
        assertThat(TestMyPlaces.places(mine, FIRST, MyPlaceList.RECORD))
                .singleElement()
                .satisfies(row -> {
                    assertThat(row.mine().visibility()).isEqualTo(RecordVisibility.PRIVATE);
                    assertThat(row.mine().photo()).matches("^/media/place-record-photos/[0-9a-f-]{36}$");
                    assertThat(row.lead()).isNull();
                    assertThat(row.recordCount()).isZero();
                });
        TasterRecordView mine = mineFull(FIRST);
        assertThat(mine.tasterName()).isEqualTo("첫맛객");
        assertThat(mine.visibility()).isEqualTo(RecordVisibility.PRIVATE);
        assertThat(mine.photos()).singleElement().asString().matches("^/media/place-record-photos/[0-9a-f-]{36}$");
        assertThat(mine.menus().get(0).photo()).matches("^/media/place-menu-photos/[0-9a-f-]{36}$");

        assertThat(places.findById(created.id(), SECOND).orElseThrow().tasters())
                .isEmpty();
    }

    @Test
    void 사진_있는_메뉴_앞에_새_메뉴를_넣어_수정해도_순번이_충돌하지_않는다() {
        service.createRecord(
                FIRST,
                FIRST_AUTHOR,
                unverified("국밥집"),
                request("국밥집", RecordVisibility.PRIVATE, List.of(new MenuInput("국밥", 9000, PNG)), List.of(PNG)));
        TasterRecordView before = mineFull(FIRST);

        // 화면은 기존 사진을 받은 주소 그대로 다시 보냅니다.
        service.updateRecord(
                FIRST,
                FIRST_AUTHOR,
                unverified("국밥집"),
                request(
                        "국밥집",
                        RecordVisibility.PUBLIC,
                        List.of(
                                new MenuInput("만두", 6000, PNG),
                                new MenuInput("국밥", 9500, before.menus().get(0).photo())),
                        before.photos()));

        TasterRecordView after = mineFull(FIRST);
        assertThat(after.menus()).extracting(MenuView::name).containsExactly("만두", "국밥");
        assertThat(after.menus().get(1).photo()).matches("^/media/place-menu-photos/[0-9a-f-]{36}$");
        assertThat(after.photos()).singleElement().asString().matches("^/media/place-record-photos/[0-9a-f-]{36}$");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM restaurant_record_photos", Integer.class))
                .isEqualTo(1);
    }

    @Test
    void 메뉴_기록일은_이름이나_가격이_바뀐_메뉴만_새로워지고_순서나_사진이나_공개_설정만_바꾸면_그대로다() {
        service.createRecord(
                FIRST,
                FIRST_AUTHOR,
                unverified("국밥집"),
                request(
                        "국밥집",
                        RecordVisibility.PRIVATE,
                        List.of(new MenuInput("국밥", 9000, PNG), new MenuInput("수육", 15000, PNG)),
                        List.of(PNG)));
        jdbc.update("UPDATE restaurant_record_menus SET checked_dt = TIMESTAMPTZ '2026-01-02 03:04:05+00'");
        TasterRecordView before = mineFull(FIRST);
        assertThat(before.menus()).extracting(MenuView::checkedAt).containsOnly("2026-01-02T03:04:05Z");

        // 순서를 바꾸고 공개로 돌리면서 수육 가격만 올립니다.
        service.updateRecord(
                FIRST,
                FIRST_AUTHOR,
                unverified("국밥집"),
                request(
                        "국밥집",
                        RecordVisibility.PUBLIC,
                        List.of(
                                new MenuInput("수육", 16000, before.menus().get(1).photo()),
                                new MenuInput("국밥", 9000, before.menus().get(0).photo())),
                        before.photos()));

        TasterRecordView after = mineFull(FIRST);
        assertThat(after.menus()).extracting(MenuView::name).containsExactly("수육", "국밥");
        assertThat(after.menus().get(0).checkedAt()).isNotEqualTo("2026-01-02T03:04:05Z");
        assertThat(after.menus().get(1).checkedAt()).isEqualTo("2026-01-02T03:04:05Z");

        // 국밥 사진만 새로 올리면 새 메뉴 행이 되어도 기록일은 이어받습니다.
        jdbc.update("UPDATE restaurant_record_menus SET checked_dt = TIMESTAMPTZ '2026-01-02 03:04:05+00'");
        service.updateRecord(
                FIRST,
                FIRST_AUTHOR,
                unverified("국밥집"),
                request(
                        "국밥집",
                        RecordVisibility.PUBLIC,
                        List.of(
                                new MenuInput("수육", 16000, after.menus().get(0).photo()),
                                new MenuInput("국밥", 9000, PNG)),
                        after.photos()));

        TasterRecordView photoChanged = mineFull(FIRST);
        assertThat(photoChanged.menus().get(1).photo())
                .isNotEqualTo(after.menus().get(1).photo());
        assertThat(photoChanged.menus()).extracting(MenuView::checkedAt).containsOnly("2026-01-02T03:04:05Z");
    }

    @Test
    void 같은_가게를_여러_맛객이_등록하면_기록은_각자_쌓이고_가게_정보는_카카오_확인_값으로만_바뀐다() {
        PlaceView created = service.createRecord(
                        FIRST,
                        FIRST_AUTHOR,
                        unverified("국밥집"),
                        request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG)))
                .place();

        service.createRecord(
                SECOND,
                SECOND_AUTHOR,
                unverified("폐업"),
                request("폐업", RecordVisibility.PUBLIC, List.of(), List.of(PNG)));
        PlaceView afterUnverified = places.findById(created.id(), SECOND).orElseThrow();
        assertThat(afterUnverified.name()).isEqualTo("국밥집");
        assertThat(afterUnverified.tasters())
                .extracting(TasterRecordView::tasterName)
                .containsExactlyInAnyOrder("첫맛객", "둘맛객");

        service.updateRecord(
                SECOND,
                SECOND_AUTHOR,
                verified("국밥집 본점"),
                request("국밥집 본점", RecordVisibility.PUBLIC, List.of(), List.of(PNG)));
        PlaceView afterVerified = places.findById(created.id(), FIRST).orElseThrow();
        assertThat(afterVerified.name()).isEqualTo("국밥집 본점");
        assertThat(afterVerified.tasters()).hasSize(2);
    }

    @Test
    void 하트한_곳을_기록하면_빠른_기록과_하트가_빠지고_다시_하트할_수_없다() {
        PlaceView place = service.createRecord(
                        SECOND,
                        SECOND_AUTHOR,
                        unverified("국밥집"),
                        request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG)))
                .place();
        QuickPlaceDraftRequest draft = new QuickPlaceDraftRequest(
                "KAKAO", "1001", "국밥집", "한식", "서울 중구 을지로 1", 37.566, 126.991, null, null, null, null, NEAR);
        drafts.saveDraft(FIRST, draft.submittedPlace(), draft);
        likes.setLiked(FIRST, place.id(), true);

        service.createRecord(
                FIRST,
                FIRST_AUTHOR,
                unverified("국밥집"),
                request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG)));
        assertThat(TestMyPlaces.drafts(mine, FIRST)).isEmpty();
        assertThat(mine.marks(FIRST).liked()).isEmpty();
        assertThat(TestMyPlaces.places(mine, FIRST, MyPlaceList.RECORD)).hasSize(1);
        assertThatThrownBy(() -> likes.setLiked(FIRST, place.id(), true))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                    assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(exception.getReason()).isEqualTo("내가 기록한 맛집은 하트 없이도 내 기록에 있어요.");
                });
    }

    @Test
    void 내_기록의_공개_범위만_한꺼번에_바뀌고_다른_사람_기록과_잘못된_ID는_건너뛴다() {
        PlaceView created = service.createRecord(
                        FIRST,
                        FIRST_AUTHOR,
                        unverified("국밥집"),
                        request("국밥집", RecordVisibility.PRIVATE, List.of(), List.of(PNG)))
                .place();
        service.createRecord(
                SECOND,
                SECOND_AUTHOR,
                unverified("국밥집"),
                request("국밥집", RecordVisibility.PRIVATE, List.of(), List.of(PNG)));

        // 공개된 적 없는 기록의 사진은 "보이기 시작한 시각"이 비어 있다가(관리자 새 사진에 안 나옴) 처음 공개할 때 그 기록 것만 채워집니다.
        assertThat(shownPhotoCount()).isZero();

        VisibilityChange change = service.changeVisibility(
                FIRST,
                List.of(created.id(), created.id(), UUID.randomUUID().toString(), "없는-ID"),
                RecordVisibility.PUBLIC);

        assertThat(shownPhotoCount()).isEqualTo(1);

        assertThat(change.changed()).isEqualTo(1);
        // 나만 보기로 남긴 기록이 처음 공개되면 구독자 알림 재료로 돌려주고, 다시 나만 보기 → 공개로 바꿔도 또 돌려주지 않습니다.
        assertThat(change.firstPublished()).singleElement().satisfies(event -> assertThat(event.placeId())
                .isEqualTo(created.id()));
        service.changeVisibility(FIRST, List.of(created.id()), RecordVisibility.PRIVATE);
        assertThat(service.changeVisibility(FIRST, List.of(created.id()), RecordVisibility.PUBLIC)
                        .firstPublished())
                .isEmpty();
        TasterRecordView changedRecord = mineFull(FIRST);
        assertThat(changedRecord.visibility()).isEqualTo(RecordVisibility.PUBLIC);
        // 공개 범위만 바뀌고 사진·태그·매장 정보는 그대로 남습니다.
        assertThat(changedRecord.photos()).hasSize(1);
        assertThat(changedRecord.tags()).containsExactly("국물이 진한");
        assertThat(changedRecord.visitConditions()).containsExactly("주차 편리");
        assertThat(mineFull(SECOND).visibility()).isEqualTo(RecordVisibility.PRIVATE);
        assertThat(places.findById(created.id(), SECOND).orElseThrow().tasters())
                .extracting(TasterRecordView::tasterName)
                .contains("첫맛객");
    }

    @Test
    void 이미지가_아닌_데이터는_사진으로_저장하지_않는다() {
        String notImage = "data:image/png;base64,AAAA";

        assertThatThrownBy(() -> service.createRecord(
                        FIRST,
                        FIRST_AUTHOR,
                        unverified("국밥집"),
                        request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(notImage))))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                    assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(exception.getReason()).isEqualTo("올릴 사진 형식을 확인해 주세요.");
                });
        assertThat(jdbc.queryForObject("SELECT count(*) FROM restaurant_places", Integer.class))
                .isZero();
    }

    @Test
    void 사전에_없는_태그나_매장_이용_태그는_기록_태그로_저장하지_않는다() {
        for (String tag : List.of("없는 태그", "주차 편리")) {
            assertThatThrownBy(() -> service.createRecord(
                            FIRST,
                            FIRST_AUTHOR,
                            unverified("국밥집"),
                            request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG), List.of(tag))))
                    .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                        assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                        assertThat(exception.getReason()).isEqualTo("고를 수 없는 태그가 있어요. 다시 골라 주세요.");
                    });
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM restaurant_records", Integer.class))
                .isZero();
    }

    @Test
    void 내_기록을_지우면_하위_내용까지_지워지고_다른_맛객_기록과_가게는_남는다() {
        PlaceView created = service.createRecord(
                        FIRST,
                        FIRST_AUTHOR,
                        unverified("국밥집"),
                        request("국밥집", RecordVisibility.PUBLIC, List.of(new MenuInput("국밥", 9000, PNG)), List.of(PNG)))
                .place();
        service.createRecord(
                SECOND,
                SECOND_AUTHOR,
                unverified("국밥집"),
                request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of()));

        assertThat(service.deleteRecord(FIRST, created.id())).isTrue();
        assertThat(service.deleteRecord(FIRST, created.id())).isFalse();

        assertThat(TestMyPlaces.places(mine, FIRST, MyPlaceList.RECORD)).isEmpty();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM restaurant_record_photos", Integer.class))
                .isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM restaurant_record_menus", Integer.class))
                .isZero();
        assertThat(places.findById(created.id(), SECOND).orElseThrow().tasters())
                .extracting(TasterRecordView::tasterName)
                .containsExactly("둘맛객");
    }

    @Test
    void 새_기록은_내_기록을_덮어쓰지_않고_409이며_없는_기록을_고치면_404다() {
        CreatePlaceRecordRequest first =
                request("국밥집", RecordVisibility.PUBLIC, List.of(new MenuInput("국밥", 9000, PNG)), List.of(PNG));
        assertThatThrownBy(() -> service.updateRecord(FIRST, FIRST_AUTHOR, unverified("국밥집"), first))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                    assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
                    assertThat(exception.getReason()).isEqualTo(PlaceRecordService.RECORD_NOT_FOUND);
                });
        service.createRecord(FIRST, FIRST_AUTHOR, unverified("국밥집"), first);

        assertThatThrownBy(() -> service.createRecord(
                        FIRST,
                        FIRST_AUTHOR,
                        unverified("국밥집"),
                        request("국밥집", RecordVisibility.PRIVATE, List.of(), List.of(PNG))))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                    assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(exception.getReason()).isEqualTo(PlaceRecordService.ALREADY_RECORDED);
                });
        TasterRecordView kept = mineFull(FIRST);
        assertThat(kept.menus()).hasSize(1);
        assertThat(kept.visibility()).isEqualTo(RecordVisibility.PUBLIC);
    }

    @Test
    void 한_줄_추천이_5자보다_짧거나_30자를_넘으면_기록을_저장하지_않는다() {
        CreatePlaceRecordRequest base = request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG));
        for (String reason : List.of("맛집\n국물이 진하고 깔끔해서 또 가고 싶어요.", "가".repeat(31) + "\n국물이 진해요.")) {
            assertThatThrownBy(() ->
                            service.createRecord(FIRST, FIRST_AUTHOR, unverified("국밥집"), withReason(base, reason)))
                    .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                        assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                        assertThat(exception.getReason()).isEqualTo("한 줄 추천은 5자 이상 30자까지 입력해 주세요.");
                    });
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM restaurant_records", Integer.class))
                .isZero();
    }

    @Test
    void 하나만_고르는_매장_이용_조건을_둘_고르면_기록을_저장하지_않는다() {
        CreatePlaceRecordRequest request = withVisitConditions(
                request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG)), List.of("주차 편리", "주차 어려움"));

        assertThatThrownBy(() -> service.createRecord(FIRST, FIRST_AUTHOR, unverified("국밥집"), request))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                    assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(exception.getReason()).isEqualTo("'주차 편리'와 '주차 어려움'은 함께 고를 수 없어요.");
                });
    }

    @Test
    void 분류마다_정한_수보다_많은_태그는_저장하지_않는다() {
        PlaceRecordService limited = new PlaceRecordService(
                jdbc,
                places,
                new PlaceRecordContentWriter(
                        jdbc,
                        new PlacePhotoService(jdbc),
                        TestTasteTagDirectory.standard().withRecordMax(1)),
                drafts,
                likes,
                new NearbyPlaceGuard(jdbc),
                new PlaceVisitService(jdbc),
                new TasteTrustService(jdbc));

        assertThatThrownBy(() -> limited.createRecord(
                        FIRST,
                        FIRST_AUTHOR,
                        unverified("국밥집"),
                        request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG), List.of("국물이 진한", "담백한"))))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                    assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(exception.getReason()).isEqualTo("'맛·특징'에서는 최대 1개까지 고를 수 있어요.");
                });
        assertThat(jdbc.queryForObject("SELECT count(*) FROM restaurant_records", Integer.class))
                .isZero();
    }

    @Test
    void 태그_사전에_없는_매장_이용_조건이_있으면_기록을_저장하지_않는다() {
        CreatePlaceRecordRequest request = withVisitConditions(
                request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG)), List.of("주차 편리", "뷰 좋은 곳"));

        assertThatThrownBy(() -> service.createRecord(FIRST, FIRST_AUTHOR, unverified("국밥집"), request))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> {
                    assertThat(exception.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(exception.getReason()).isEqualTo("매장 이용 정보를 확인해 주세요.");
                });
        assertThat(jdbc.queryForObject("SELECT count(*) FROM restaurant_records", Integer.class))
                .isZero();
    }

    @Test
    void 매장_이용_조건은_앞뒤_공백을_지우고_빈_값은_건너뛴다() {
        service.createRecord(
                FIRST,
                FIRST_AUTHOR,
                unverified("국밥집"),
                withVisitConditions(
                        request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG)),
                        List.of(" 웨이팅 있는 곳 ", "", "주차 편리")));

        assertThat(mineFull(FIRST).visitConditions()).containsExactly("웨이팅 있는 곳", "주차 편리");
    }

    @Test
    void 다른_기록의_사진이나_메뉴_사진은_수정_기록에_넣을_수_없다() {
        service.createRecord(
                SECOND,
                SECOND_AUTHOR,
                unverified("국밥집"),
                request("국밥집", RecordVisibility.PUBLIC, List.of(new MenuInput("국밥", 9000, PNG)), List.of(PNG)));
        TasterRecordView others = mineFull(SECOND);
        service.createRecord(
                FIRST,
                FIRST_AUTHOR,
                unverified("국밥집"),
                request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG)));

        assertThatThrownBy(() -> service.updateRecord(
                        FIRST,
                        FIRST_AUTHOR,
                        unverified("국밥집"),
                        request("국밥집", RecordVisibility.PUBLIC, List.of(), others.photos())))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> assertThat(exception.getReason())
                        .isEqualTo("다른 맛집의 사진은 수정 기록에 넣을 수 없어요."));
        assertThatThrownBy(() -> service.updateRecord(
                        FIRST,
                        FIRST_AUTHOR,
                        unverified("국밥집"),
                        request(
                                "국밥집",
                                RecordVisibility.PUBLIC,
                                List.of(new MenuInput(
                                        "국밥", 9000, others.menus().get(0).photo())),
                                List.of(PNG))))
                .isInstanceOfSatisfying(ResponseStatusException.class, exception -> assertThat(exception.getReason())
                        .isEqualTo("다른 맛집의 메뉴 사진은 수정 기록에 넣을 수 없어요."));
        assertThat(mineFull(SECOND).photos()).hasSize(1);
    }

    @Test
    void 사진_순서를_바꾸고_하나를_빼면_남은_사진만_새_순서로_남는다() {
        service.createRecord(
                FIRST,
                FIRST_AUTHOR,
                unverified("국밥집"),
                request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(PNG, PNG, PNG)));
        List<String> before = mineFull(FIRST).photos();

        service.updateRecord(
                FIRST,
                FIRST_AUTHOR,
                unverified("국밥집"),
                request("국밥집", RecordVisibility.PUBLIC, List.of(), List.of(before.get(2), PNG, before.get(0))));

        List<String> after = mineFull(FIRST).photos();
        assertThat(after).hasSize(3);
        assertThat(after.get(0)).isEqualTo(before.get(2));
        assertThat(after.get(2)).isEqualTo(before.get(0));
        assertThat(after).doesNotContain(before.get(1));
        assertThat(jdbc.queryForList("SELECT sort_no FROM restaurant_record_photos ORDER BY sort_no", Integer.class))
                .containsExactly(0, 1, 2);
    }

    /** 내 기록 하나의 전체 내용입니다. 내 기록 목록은 목록 줄 모양이라 화면이 기록을 고칠 때처럼 상세로 받습니다. */
    /** 보이기 시작한 시각이 적힌 기록 사진·메뉴 사진 수입니다(restaurant_record_photos.shown_at · restaurant_record_menus.photo_shown_at). */
    private int shownPhotoCount() {
        return jdbc.queryForObject(
                """
                SELECT (SELECT count(*) FROM restaurant_record_photos WHERE shown_at IS NOT NULL)
                     + (SELECT count(*) FROM restaurant_record_menus WHERE photo_shown_at IS NOT NULL)
                """,
                Integer.class);
    }

    private TasterRecordView mineFull(UUID accountId) {
        String placeId =
                TestMyPlaces.places(mine, accountId, MyPlaceList.RECORD).get(0).id();
        return places.findById(placeId, accountId).orElseThrow().tasters().stream()
                .filter(record -> record.tasterId().equals(accountId.toString()))
                .findFirst()
                .orElseThrow();
    }

    private static CreatePlaceRecordRequest withVisitConditions(
            CreatePlaceRecordRequest request, List<String> visitConditions) {
        return new CreatePlaceRecordRequest(
                request.providerCode(),
                request.providerPlaceId(),
                request.placeName(),
                request.category(),
                request.address(),
                request.latitude(),
                request.longitude(),
                request.providerPhone(),
                request.providerUrl(),
                request.roadAddress(),
                request.lotAddress(),
                request.reason(),
                request.visibility(),
                request.menus(),
                request.tags(),
                visitConditions,
                request.photos(),
                request.deviceLocation());
    }

    private static CreatePlaceRecordRequest withReason(CreatePlaceRecordRequest request, String reason) {
        return new CreatePlaceRecordRequest(
                request.providerCode(),
                request.providerPlaceId(),
                request.placeName(),
                request.category(),
                request.address(),
                request.latitude(),
                request.longitude(),
                request.providerPhone(),
                request.providerUrl(),
                request.roadAddress(),
                request.lotAddress(),
                reason,
                request.visibility(),
                request.menus(),
                request.tags(),
                request.visitConditions(),
                request.photos(),
                request.deviceLocation());
    }

    private static PlaceInfo unverified(String name) {
        return new PlaceInfo(name, "서울 중구 을지로 1", 37.566, 126.991, null, null, "서울 중구 을지로 1", null, false);
    }

    private static PlaceInfo verified(String name) {
        return new PlaceInfo(
                name,
                "서울 중구 을지로 2",
                37.567,
                126.992,
                "02-000-0000",
                "http://place.map.kakao.com/1001",
                "서울 중구 을지로 2",
                null,
                true);
    }

    private static CreatePlaceRecordRequest request(
            String name, RecordVisibility visibility, List<MenuInput> menus, List<String> photos) {
        return request(name, visibility, menus, photos, List.of("국물이 진한"));
    }

    private static CreatePlaceRecordRequest request(
            String name, RecordVisibility visibility, List<MenuInput> menus, List<String> photos, List<String> tags) {
        return new CreatePlaceRecordRequest(
                "KAKAO",
                "1001",
                name,
                "한식",
                "서울 중구 을지로 1",
                37.566,
                126.991,
                null,
                null,
                "서울 중구 을지로 1",
                null,
                "국물이 진하고 맛있어요.",
                visibility,
                menus,
                tags,
                List.of("주차 편리"),
                photos,
                NEAR);
    }
}
