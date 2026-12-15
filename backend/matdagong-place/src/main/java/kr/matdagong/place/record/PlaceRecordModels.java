package kr.matdagong.place.record;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.Set;
import kr.matdagong.common.module.RecordNotifier.RecordEvent;
import kr.matdagong.place.catalog.PlaceIdentifiers;
import kr.matdagong.place.catalog.PlaceModels.PlaceView;
import kr.matdagong.place.catalog.PlaceModels.RecordVisibility;
import kr.matdagong.place.kakao.SubmittedPlaceRequest;
import kr.matdagong.place.location.DeviceLocation;

/** 맛집 기록 저장·공개 범위 변경 API의 요청·응답 자료형입니다. */
public final class PlaceRecordModels {
    /** 5MB 사진의 base64 data URL 길이에 여유를 둔 값입니다. 실제 바이트 수는 디코딩 후 다시 확인합니다. */
    private static final int MAX_PHOTO_CHARS = 7_000_000;
    /**
     * 기록 하나의 태그 수 한도입니다. 기록은 식당 또는 카페 한 분야라, 더 많은 식당 분야의 분류별 한도
     * (TasteTagGroup.maxSelections: 음식 종류 5 + 맛·특징 5 + 여행 10 + 뷰 10 + "누구와 · 언제" 10)의 합과 같습니다.
     */
    private static final int MAX_RECORD_TAGS = 40;

    /**
     * 기록에 남길 수 있는 매장 이용 조건 이름입니다. 커뮤니티 태그 사전의 매장 이용(VISIT) 태그, 화면 models/place.ts의
     * VISIT_CONDITIONS와 같게 맞춥니다. 서버(AvoidedPlaces)와 맛집 상세가 내 "피하고 싶은 조건"과 기록 조건을 이름으로 비교하므로 다른 이름은 받지
     * 않습니다(PlaceRecordContentWriter.validate). 목록을 바꾸면 세 곳을 함께 바꿉니다.
     */
    public static final Set<String> VISIT_CONDITIONS = Set.of(
            "주차 편리",
            "주차 어려움",
            "예약 권장",
            "웨이팅 있는 곳",
            "브레이크타임 있음",
            "늦게까지 영업",
            "반려동물 동반",
            "노키즈존",
            "아이 의자 있음",
            "단체석·룸",
            "테라스·야외석",
            "포장 가능",
            "친절 경험",
            "불친절 경험");

    private static final String INVALID_COORDINATE = "장소 좌표를 확인해 주세요.";
    private static final String INVALID_VISIBILITY = "공개 범위를 확인해 주세요.";

    private PlaceRecordModels() {}

    /**
     * Kakao에서 고른 한 장소에 사용자가 작성한 추천 내용을 저장합니다.
     * 작성자 이름은 받지 않고 커뮤니티 프로필에서, 가게 기본정보는 가능하면 카카오 Local API에서 다시 확인합니다.
     * 사진 10장·메뉴 5개·추천 이유 5~331자(한 줄 추천 30 + 줄바꿈 + 자세한 이야기 300)·메뉴 이름 30자는 화면 screens/record/recordModel.ts의 한도와 같게 맞춥니다.
     *
     * @param tags 태그와 방문 조건은 DB 칼럼(VARCHAR(40)) 길이에 맞춥니다. 빈 값은 저장할 때 건너뜁니다.
     * @param tagGroups 태그 이름 → 분류(TasteTagGroup 이름, VISIT 제외). 태그마다 있어야 하고, 없으면 400입니다.
     * @param visitConditions 매장 이용 조건입니다. VISIT_CONDITIONS에 있는 이름만 받고, 다른 이름이 있으면 400입니다.
     *     5개 한도는 화면 recordModel.ts의 MAX_VISIT_CONDITIONS와 같습니다(프로필의 피하고 싶은 조건 한도 TasteTagGroup.VISIT 10개와는 따로).
     * @param photos 새 사진은 base64 data URL로, 수정할 때 유지할 사진은 조회 응답의 /media 고정 주소(PlaceMediaUrls)를 그대로
     *     보냅니다. 메뉴 사진도 같습니다.
     * @param deviceLocation 새 맛집 기록은 다녀온 근거가 되므로 기기 위치가 가게 1km 안이어야 합니다. 다녀온 곳 기록, 내 기록
     *     수정, 빠른 저장에서 이어 쓰기처럼 이미 근거가 있으면 보내지 않아도 됩니다.
     */
    public record CreatePlaceRecordRequest(
            @NotBlank @Size(max = 20) String providerCode,
            @NotBlank @Size(max = 80) String providerPlaceId,
            @NotBlank @Size(max = 120) String placeName,
            @NotBlank @Size(max = 120) String category,
            @NotBlank @Size(max = 300) String address,
            @NotNull
                    @DecimalMin(value = "-90", message = INVALID_COORDINATE)
                    @DecimalMax(value = "90", message = INVALID_COORDINATE)
                    Double latitude,
            @NotNull
                    @DecimalMin(value = "-180", message = INVALID_COORDINATE)
                    @DecimalMax(value = "180", message = INVALID_COORDINATE)
                    Double longitude,
            @Size(max = 40) String providerPhone,
            @Size(max = 500) String providerUrl,
            @Size(max = 300) String roadAddress,
            @Size(max = 300) String lotAddress,
            @NotBlank(message = "추천 이유를 입력해 주세요.")
                    @Size(min = 5, max = 331, message = "추천 이유는 한 줄 추천 30자, 자세한 이야기 300자까지 입력해 주세요.")
                    String reason,
            @NotNull(message = INVALID_VISIBILITY) RecordVisibility visibility,
            @Valid @Size(max = 5, message = "메뉴는 최대 5개까지 등록할 수 있어요.") List<MenuInput> menus,
            @Size(max = MAX_RECORD_TAGS) List<@Size(max = 40) String> tags,
            @Size(max = MAX_RECORD_TAGS) Map<@Size(max = 40) String, @Size(max = 20) String> tagGroups,
            @Size(max = 5) List<@Size(max = 40) String> visitConditions,
            @NotEmpty(message = "사진을 한 장 이상 등록해 주세요.") @Size(max = 10, message = "사진은 최대 10장까지 등록할 수 있어요.")
                    List<@NotBlank @Size(max = MAX_PHOTO_CHARS) String> photos,
            @Valid DeviceLocation deviceLocation)
            implements SubmittedPlaceRequest {}

    /**
     * 대표 메뉴 한 줄입니다. 이름·가격·사진(메뉴마다 한 장)이 모두 있어야 합니다(화면 recordValidation menuStepError와 같은 규칙).
     * DB 칼럼(price_amt·photo_data)은 규칙을 정하기 전 기록 때문에 아직 비어 있을 수 있습니다.
     * 가격 상한(10,000,000원)은 화면 recordModel.ts의 MENU_PRICE_MAX와 같은 값이라 함께 바꿉니다(화면 입력이 이 값으로 막음).
     */
    public record MenuInput(
            @NotBlank(message = "메뉴 이름을 입력해 주세요.") @Size(max = 30, message = "메뉴 이름은 30자 이하로 입력해 주세요.") String name,
            @NotNull(message = "메뉴 가격을 입력해 주세요.") @Min(0) @Max(10_000_000) Integer price,
            @NotBlank(message = "메뉴 사진을 올려 주세요.") @Size(max = MAX_PHOTO_CHARS) String photo) {}

    /** 여러 내 기록의 공개 범위를 한 번에 바꿀 때 보냅니다. */
    public record ChangeVisibilityRequest(
            @NotEmpty(message = "바꿀 기록을 골라 주세요.") @Size(max = 100, message = "한 번에 100곳까지 바꿀 수 있어요.")
                    List<@NotBlank @Size(max = PlaceIdentifiers.MAX_PLACE_ID_LENGTH) String> placeIds,
            @NotNull(message = INVALID_VISIBILITY) RecordVisibility visibility) {}

    /** changed는 실제로 바뀐 내 기록 수입니다. */
    public record ChangeVisibilityResponse(int changed) {}

    /**
     * 저장한 기록과 알림 재료입니다(PlaceRecordService → PlaceRecordController). 컨트롤러가 장소 DB 트랜잭션이 끝난 뒤
     * RecordNotifier로 알립니다.
     *
     * @param isFirstPublished 이번 저장으로 처음 공개됐는지(restaurant_records.first_published_at을 이번에 채움). 구독자 알림 기준입니다.
     */
    public record SavedRecord(PlaceView place, RecordEvent event, boolean isFirstPublished) {}

    /** 공개 범위를 바꾼 기록 수와, 이번에 처음 공개된 기록(구독자에게 알릴 것)입니다. */
    public record VisibilityChange(int changed, List<RecordEvent> firstPublished) {}
}
