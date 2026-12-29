package kr.matdagong.common.module;

import java.util.UUID;

/**
 * 장소 모듈이 기록을 저장한 뒤 커뮤니티 모듈에 알리는 기록 소식입니다. 커뮤니티 모듈이 구현해(RecordNotifierAdapter) 알림을 만들고,
 * 장소 모듈은 이 인터페이스만 압니다. 장소 DB 트랜잭션이 끝난 뒤(PlaceRecordController) 부르고, 알림을 만들지 못해도 기록 저장은
 * 그대로 둡니다(화면이 따로 알림 만들기를 요청하지 않음).
 */
public interface RecordNotifier {
    /** 새 기록을 남겼습니다. 본인에게 "맛집 기록을 남겼어요" 알림을 만듭니다(기록마다 한 번). */
    void recordCreated(UUID authorId, RecordEvent record);

    /**
     * 기록이 처음 공개됐습니다(공개로 새로 남김, 나만 보기에서 공개로 바꿈). 구독자에게 새 기록 알림을 만듭니다. 장소 모듈이
     * restaurant_records.first_published_at으로 기록마다 한 번만 부르므로, 글·사진만 고치거나 다시 공개해도 또 알리지 않습니다.
     */
    void recordPublished(UUID authorId, RecordEvent record);

    /**
     * 맛집 상세에서 이 기록의 대표 메뉴·가격이 달라졌다는 제보가 왔습니다(장소 PlaceReportService). 기록을 남긴 맛객에게 "확인하고
     * 고쳐 주세요" 알림을 만듭니다. 메뉴·가격은 맛객 본인의 기록이라 관리자가 대신 고치지 않습니다(2026-12-18 사용자 결정).
     * editedKey는 그 기록을 마지막으로 고친 때이고, 같은 종류의 제보 알림은 맛객이 기록을 고치기 전까지 한 번만 만듭니다.
     */
    void menuReported(UUID authorId, RecordEvent record, MenuReportKind kind, String editedKey);

    /** 메뉴·가격 제보 종류입니다. 장소 DB place_reports.reason의 MENU_CHANGED·WRONG_PRICE와 같습니다. */
    enum MenuReportKind {
        MENU_CHANGED,
        WRONG_PRICE
    }

    /** 알림에 쓸 기록입니다. recordId는 같은 기록의 알림을 한 번만 만드는 키, placeId는 알림을 눌렀을 때 열 장소입니다. */
    record RecordEvent(UUID recordId, String placeId, String placeName) {}
}
