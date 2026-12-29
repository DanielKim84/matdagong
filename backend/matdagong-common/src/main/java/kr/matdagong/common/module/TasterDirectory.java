package kr.matdagong.common.module;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * 장소 모듈이 커뮤니티 모듈에 묻는 맛객 정보입니다. 커뮤니티 모듈이 구현하고(TasterDirectoryAdapter), 장소 모듈은 이
 * 인터페이스만 알아 두 모듈이 서로의 코드를 직접 부르지 않습니다. 한 서버(matdagong-api) 안에서 함수 호출로 이어집니다.
 */
public interface TasterDirectory {
    /** 기록 작성자로 쓸 본인 프로필입니다. 프로필이 없으면 비어 있습니다. */
    Optional<AuthorProfile> authorProfile(UUID accountId);

    /** 신고가 쌓여 자동으로 가려진 맛객 계정입니다. 장소 모듈은 이 맛객의 기록·사진을 다른 사람에게 보여 주지 않습니다. */
    Set<UUID> hiddenTasters();

    /**
     * 보는 사람이 차단한 맛객 계정입니다(커뮤니티 taster_blocks, 2026-12-29). 장소 모듈은 이 맛객의 기록·사진을 그 사람에게만 보여
     * 주지 않습니다(HiddenTasters가 가려진 맛객과 함께 뺌). viewerId가 null이면 비어 있습니다.
     */
    Set<UUID> blockedTasters(UUID viewerId);

    /**
     * 그 계정이 프로필 편집에서 고른 피하고 싶은 조건(매장 이용 태그 이름)입니다. 장소 모듈은 맛객 대부분(운영 설정의 기준 인원·비율
     * 이상)이 이 조건을 기록한 장소를 그 사람의 발견 지도·피드·맛객 프로필 목록에서 빼고 보냅니다(AvoidedPlaces). 장소 기록의 매장 이용 조건과 같은 이름입니다.
     */
    Set<String> excludedConditions(UUID accountId);

    /**
     * 여러 계정의 지금 닉네임입니다. 탈퇴해 프로필이 없으면 빠집니다. 장소 DB 값에 이름을 붙이는 관리자 화면(matdagong-api의 사진·가게
     * 제보)이 씁니다.
     */
    Map<UUID, String> nicknames(Collection<UUID> accountIds);

    /**
     * 그 맛객의 공개 기록 수를 맛객 목록 집계 표(커뮤니티 DB taster_record_stats)에 적습니다. 장소 모듈이 기록을 남기거나 고치거나
     * 공개 범위를 바꾸거나 지운 뒤(장소 DB 트랜잭션이 끝난 뒤) 그 맛객 한 명의 수를 다시 세어 부릅니다(TasterRecordCounts.sync).
     * 맛객 목록은 이 표를 읽기만 하므로 요청마다 모든 공개 기록을 세지 않습니다. 프로필이 없는 계정은 적지 않습니다.
     */
    void saveRecordCounts(UUID accountId, PublicRecordCounts counts);

    /**
     * 집계 표 전체를 장소 DB에서 다시 센 값으로 바꿉니다(서버를 켤 때와 매일 새벽, TasterRecordCounts.syncAll). 기록 저장 뒤 적기가
     * 실패했거나 가게 분류가 바뀌어 카페 수가 달라진 것을 맞춥니다. counts에 없는 맛객은 공개 기록이 없는 것으로 지웁니다.
     */
    void replaceRecordCounts(Map<UUID, PublicRecordCounts> counts);

    /**
     * 보는 사람이 지금 이용 중인 구독의 맛객과 그 구독을 시작한 시각입니다(최근에 구독한 것부터). 커뮤니티 구독 관리 목록·구독 ID 묶음
     * (SubscriptionService.subscriptions·marks)과 같은 조건·순서입니다: 프로필이 있는 맛객이고, 끝난 회차는 예약 작업이 정리하기 전이어도
     * 빠집니다(커뮤니티 SubscriptionQueries.MINE_FROM). 신고로 가려진 맛객도 들어 있으니 쓰는 쪽이 HiddenTasters로 뺍니다. 피드 구독
     * 갈래·스토리 줄(장소 PlaceBrowseService, 2026-12-22: 그동안 화면이 구독 ID를 최대 1000개 요청 본문에 담아 보냄)이 씁니다. viewerId가
     * null이면 비어 있습니다.
     */
    List<SubscribedTaster> subscriptions(UUID viewerId);

    /**
     * subscriptions의 맛객 ID만 모은 것입니다. 발견 목록·지도 핀의 맛객 관계(구독·구독 안 한) 거르기와 추천순(구독한 맛객의 기록을 앞에,
     * 장소 PlaceDiscoverService), 목록 줄의 대표 기록 고르기(PlaceSummaryLoader)에 씁니다. 장소 SQL 안의 배열 값으로만 넘깁니다.
     */
    default Set<UUID> subscribedTasters(UUID viewerId) {
        return subscriptions(viewerId).stream().map(SubscribedTaster::tasterId).collect(Collectors.toUnmodifiableSet());
    }

    /**
     * 지도 핀 가운데에 그릴 맛객 얼굴(닉네임·사진 주소·기본 캐릭터 번호)입니다. 발견 지도 핀(PlaceDiscoverService.pins)이 핀마다 맛객을
     * 하나씩 담아 보내 화면이 핀 수만큼 맛객 정보를 따로 묻지 않게 합니다. 프로필이 없으면 빠집니다.
     */
    Map<UUID, Face> faces(Collection<UUID> accountIds);

    /** 지도 핀에 그릴 맛객 얼굴입니다. avatar는 사진 주소이고 사진이 없으면 null(화면이 기본 캐릭터를 그림)입니다. */
    record Face(String nickname, String avatar, int avatarVariant) {}

    /**
     * 보는 사람이 구독 중인 맛객 한 명입니다. subscribedAt은 이번 구독을 시작한 시각(커뮤니티 user_subscriptions.started_dt)으로, 스토리
     * 줄에서 다른 순서 열쇠가 같은 맛객끼리는 최근에 구독한 맛객을 앞에 두는 데 씁니다(그동안 화면이 구독 ID 묶음 순서로 두던 것과 같음).
     */
    record SubscribedTaster(UUID tasterId, Instant subscribedAt) {}

    /** 기록에 남길 작성자 닉네임과 신고로 가려졌는지입니다. */
    record AuthorProfile(String nickname, boolean hiddenByReports) {}
}
