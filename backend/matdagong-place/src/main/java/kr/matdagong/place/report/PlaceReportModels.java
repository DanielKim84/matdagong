package kr.matdagong.place.report;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/** 맛집 정보 제보 API의 요청·응답 자료형입니다. */
public final class PlaceReportModels {
    private PlaceReportModels() {}

    /**
     * 제보 이유. 화면 PlaceReportScreen의 고르기 항목과 같고, DB 검사 조건(ck_place_reports_reason)과도 맞춥니다. 관리자 화면
     * (dagong-admin PlaceReportsView)의 이유 이름도 함께 맞춥니다. MENU_CHANGED·WRONG_PRICE는 맛객 기록에 대한 제보라 관리자를
     * 거치지 않고 그 맛객에게 알립니다(RecordNotifier.MenuReportKind와 같은 이름).
     */
    public enum PlaceReportReason {
        CLOSED,
        MOVED,
        WRONG_NAME,
        WRONG_ADDRESS,
        WRONG_PHONE,
        WRONG_LOCATION,
        MENU_CHANGED,
        WRONG_PRICE,
        OTHER;

        public boolean isMenuReport() {
            return this == MENU_CHANGED || this == WRONG_PRICE;
        }
    }

    /**
     * 제보 요청입니다. 설명 500자는 DB place_reports.memo(VARCHAR(500)) 한도이고, 화면 PlaceReportScreen은 더 짧게(MEMO_MAX
     * 300자) 받습니다. tasterId는 메뉴·가격 제보만 보내는, 제보할 때 맛집 상세에 보이던 대표 메뉴를 남긴 맛객입니다(장소마다 맛객
     * 기록은 하나라 장소와 맛객으로 기록이 정해짐). 다른 이유에는 쓰지 않습니다.
     */
    public record PlaceReportRequest(
            @NotNull(message = "제보 이유를 골라 주세요.") PlaceReportReason reason,
            @Size(max = 500, message = "설명은 500자까지 쓸 수 있어요.") String memo,
            UUID tasterId) {}

    /**
     * duplicate는 확인 전인 같은 제보가 이미 있어 새로 만들지 않았다는 뜻이고, memoUpdated는 그때 새로 적은 설명으로 바꿨다는
     * 뜻입니다. 메뉴·가격 제보는 duplicate가 맛객이 기록을 고친 뒤로 같은 기록을 같은 이유로 이미 제보했다는 뜻입니다. 화면 PlaceReportScreen은
     * 이 두 값과 고른 이유로 안내 문구만 바꿉니다.
     */
    public record PlaceReportResponse(boolean duplicate, boolean memoUpdated) {}
}
