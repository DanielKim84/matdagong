package kr.matdagong.place.recent;

import jakarta.validation.constraints.NotBlank;
import kr.matdagong.place.catalog.PlaceModels.PlaceView;

/** 최근 본 장소 API의 요청·응답 자료형입니다. */
public final class RecentPlaceModels {
    private RecentPlaceModels() {}

    public record RecentPlaceRequest(@NotBlank String placeId) {}

    /**
     * 최근 본 장소 하나입니다.
     *
     * @param viewedAt 마지막으로 본 시각(ISO-8601)입니다. 화면(최근 본 곳, 보드 14-02)이 날짜 띠로 나눌 때 씁니다.
     */
    public record RecentPlaceView(String viewedAt, PlaceView place) {}
}
