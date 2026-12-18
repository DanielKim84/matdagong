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
import kr.matdagong.common.module.RecordNotifier.RecordEvent;
import kr.matdagong.common.rules.AppRules;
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
     * 태그·매장 이용 조건 목록 길이의 형식 상한입니다(지나치게 큰 요청만 막음). 실제 한도는 분류마다 관리자가 정하고
     * (taste_tag_groups.record_max, 최대 30) PlaceRecordContentWriter가 확인합니다.
     */
    private static final int MAX_TAG_ITEMS = 200;
    /** 저장하는 추천 이유 전체 길이: 한 줄 추천 + 줄바꿈 + 자세한 이야기(DB restaurant_records.reason VARCHAR(331)과 같음). */
    private static final int REASON_MAX = AppRules.RECORD_HEADLINE_MAX + 1 + AppRules.RECORD_DETAIL_MAX;

    private static final String INVALID_COORDINATE = "장소 좌표를 확인해 주세요.";
    private static final String INVALID_VISIBILITY = "공개 범위를 확인해 주세요.";

    private PlaceRecordModels() {}

    /**
     * Kakao에서 고른 한 장소에 사용자가 작성한 추천 내용을 저장합니다.
     * 작성자 이름은 받지 않고 커뮤니티 프로필에서, 가게 기본정보는 가능하면 카카오 Local API에서 다시 확인합니다.
     * 사진·메뉴 수, 추천 이유(한 줄 추천 + 줄바꿈 + 자세한 이야기), 메뉴 이름·태그 이름 길이는 화면 screens/record/recordModel.ts와 같은
     * AppRules 값(shared/app-rules.json)으로 확인합니다.
     *
     * @param tags 태그와 방문 조건 이름은 태그 사전 이름 한도(AppRules.TAG_NAME_MAX)까지 받습니다. 빈 값은 저장할 때 건너뜁니다. 분류는 받지 않고 서버가 태그
     *     사전에서 찾습니다.
     * @param visitConditions 매장 이용 조건입니다. 커뮤니티 태그 사전의 매장 이용 태그 이름만 받고(PlaceRecordContentWriter), 다른 이름이 있으면 400입니다.
     *     고를 수 있는 수는 매장 이용 분류의 record_max입니다(프로필의 피하고 싶은 조건 수 profile_max와는 따로).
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
                    @Size(
                            min = AppRules.RECORD_HEADLINE_MIN,
                            max = REASON_MAX,
                            message = "추천 이유는 한 줄 추천 " + AppRules.RECORD_HEADLINE_MAX + "자, 자세한 이야기 "
                                    + AppRules.RECORD_DETAIL_MAX + "자까지 입력해 주세요.")
                    String reason,
            @NotNull(message = INVALID_VISIBILITY) RecordVisibility visibility,
            @Valid
                    @Size(
                            max = AppRules.RECORD_MENUS_MAX,
                            message = "메뉴는 최대 " + AppRules.RECORD_MENUS_MAX + "개까지 등록할 수 있어요.")
                    List<MenuInput> menus,
            @Size(max = MAX_TAG_ITEMS) List<@Size(max = AppRules.TAG_NAME_MAX) String> tags,
            @Size(max = MAX_TAG_ITEMS) List<@Size(max = AppRules.TAG_NAME_MAX) String> visitConditions,
            @NotEmpty(message = "사진을 한 장 이상 등록해 주세요.")
                    @Size(
                            max = AppRules.RECORD_PHOTOS_MAX,
                            message = "사진은 최대 " + AppRules.RECORD_PHOTOS_MAX + "장까지 등록할 수 있어요.")
                    List<@NotBlank @Size(max = MAX_PHOTO_CHARS) String> photos,
            @Valid DeviceLocation deviceLocation)
            implements SubmittedPlaceRequest {}

    /**
     * 대표 메뉴 한 줄입니다. 이름·가격·사진(메뉴마다 한 장)이 모두 있어야 합니다(화면 recordValidation menuStepError와 같은 규칙).
     * 길이·가격 상한은 화면과 함께 shared/app-rules.json(AppRules)에서 읽습니다.
     */
    public record MenuInput(
            @NotBlank(message = "메뉴 이름을 입력해 주세요.")
                    @Size(
                            max = AppRules.RECORD_MENU_NAME_MAX,
                            message = "메뉴 이름은 " + AppRules.RECORD_MENU_NAME_MAX + "자 이하로 입력해 주세요.")
                    String name,
            @NotNull(message = "메뉴 가격을 입력해 주세요.") @Min(0) @Max(AppRules.RECORD_MENU_PRICE_MAX) Integer price,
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
