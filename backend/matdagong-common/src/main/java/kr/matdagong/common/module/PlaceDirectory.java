package kr.matdagong.common.module;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * 커뮤니티 모듈이 장소 모듈에 묻는 기록 정보입니다. 장소 모듈이 구현하고(PlaceDirectoryAdapter), 커뮤니티 모듈은 이
 * 인터페이스만 압니다. 한 서버(matdagong-api) 안에서 함수 호출로 이어집니다.
 */
public interface PlaceDirectory {
    /** 그 계정이 그 장소에 남긴 기록입니다. 장소나 본인 기록이 없으면 비어 있습니다(신고한 장소에 공개 기록이 있는지 확인에 씀). */
    Optional<RecordedPlace> ownRecord(UUID accountId, String placeId);

    /**
     * 그 계정과 같은 맛집에 반응을 남긴 다른 계정마다의 경험 신뢰 재료입니다(맛객 신뢰 % 계산에 씀). 기록·별로였어요를 저장할 때 갱신해
     * 둔 표(장소 DB taster_trust_pairs, TasteTrustService)를 읽기만 하므로 요청마다 기록을 다시 훑지 않습니다.
     */
    Map<UUID, TrustStats> trustStats(UUID accountId);

    /**
     * 보는 사람이 고른 피하고 싶은 조건 때문에 그 사람 목록에서 빠지는 장소(장소 모듈 AvoidedPlaces)에 맛객마다 남긴 공개 기록 수입니다.
     * 맛객 목록이 맛객의 기록 수·분야에서 이만큼 빼서, 맛객 탭·맛객 프로필의 "기록 N곳"이 프로필 추천 맛집 목록과 같은 곳을 셉니다
     * (2026-12-18 점검 12번 결정). 조건을 고르지 않았거나 빠지는 장소가 없으면 비어 있습니다.
     */
    Map<UUID, PublicRecordCounts> avoidedRecordCounts(UUID viewerId);

    /**
     * 맛객 탭 "내 주변"(위치 반경 안)·"내 지역"(활동 지역 주소 안)에 공개 기록을 남긴 맛객마다 그 범위 안 기록 수입니다. 보는 사람 자신,
     * 신고로 가려진 맛객, 보는 사람이 피하는 장소의 기록은 세지 않습니다. 위치와 지역이 둘 다 없으면 비어 있습니다.
     */
    Map<UUID, Integer> scopedRecordCounts(UUID viewerId, RecordArea area);

    /**
     * 그 계정의 프로필 취향 태그를 장소 DB 복사본(taster_profile_tags)에 적습니다. 커뮤니티 모듈이 프로필을 저장한 뒤 부릅니다
     * (ProfileTagSync.sync). 장소 모듈은 이 복사본으로 발견 추천순·대표 맛객의 취향 %를 SQL 안에서 계산합니다(TasterAffinity).
     */
    void saveProfileTags(UUID accountId, List<ProfileTag> tags);

    /**
     * 복사본 전체를 커뮤니티 DB 값으로 바꿉니다(서버를 켤 때·매일 새벽·관리자가 태그 분류를 옮긴 뒤, ProfileTagSync.syncAll). 적기가
     * 실패했거나 태그가 지워지거나 분류가 바뀐 것을 맞춥니다.
     */
    void replaceProfileTags(List<ProfileTag> tags);

    /** 계정 하나가 고른 취향 태그 하나와 그 분류입니다. */
    record ProfileTag(UUID accountId, int tagId, String tagGroup) {}

    /** 장소 모듈이 저장한 본인 기록입니다. publicRecord는 다른 사람에게 보이는 공개 기록인지입니다. */
    record RecordedPlace(String placeId, String placeName, boolean publicRecord) {}

    /**
     * 나와 다른 계정 한 명이 같은 맛집을 두고 남긴 경험입니다. 어느 쪽에서 물어도 같은 값이고, 장소 목록은 담지 않아 상대가
     * 나만 보기로 남긴 곳이 어디인지는 드러나지 않습니다.
     *
     * @param agreedCount 둘 다 인정한(기록한) 맛집 수
     * @param conflictCount 한쪽은 인정하고 다른 쪽은 별로였던 곳으로 남긴 맛집 수
     * @param tagMatchPercent 둘 다 기록한 맛집에서 고른 태그·매장 정보가 겹친 정도의 평균(0~100). 비교할 기록이 없으면 null
     */
    record TrustStats(UUID accountId, int agreedCount, int conflictCount, Integer tagMatchPercent) {}

    /**
     * 맛객 탭 범위입니다. 위치(latitude·longitude)가 있으면 반경(shared/app-rules.json place.nearbyRadiusMeters) 안, areas가 있으면
     * 그 지역 주소 안 기록을 셉니다.
     */
    record RecordArea(Double latitude, Double longitude, List<AreaMatch> areas) {
        public RecordArea {
            areas = areas == null ? List.of() : List.copyOf(areas);
        }

        public boolean hasPosition() {
            return latitude != null && longitude != null;
        }
    }

    /**
     * 활동 지역 한 곳을 주소와 견줄 모양입니다. 주소를 공백으로 나눈 첫 낱말이 sidoNames(시·도 짧은 이름·공식 이름) 중 하나이고 parts(그
     * 아래 이름)가 주소 낱말에 모두 있어야 그 지역입니다(화면 models/region areaMatchOf가 만들어 보냄).
     */
    record AreaMatch(List<String> sidoNames, List<String> parts) {
        public AreaMatch {
            sidoNames = sidoNames == null ? List.of() : List.copyOf(sidoNames);
            parts = parts == null ? List.of() : List.copyOf(parts);
        }
    }
}
