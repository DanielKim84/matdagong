package kr.matdagong.place.record;

import static kr.matdagong.place.catalog.PlaceModels.*;
import static kr.matdagong.place.record.PlaceRecordModels.*;

import jakarta.validation.Valid;
import java.util.UUID;
import kr.matdagong.common.module.RecordNotifier;
import kr.matdagong.common.module.RecordNotifier.RecordEvent;
import kr.matdagong.common.security.AuthenticatedAccount;
import kr.matdagong.place.kakao.KakaoPlaceVerifier;
import kr.matdagong.place.profile.AuthorProfiles;
import kr.matdagong.place.profile.TasterRecordCounts;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 로그인 사용자의 맛집 기록 저장·조회·삭제 API를 제공합니다. 하트한 곳을 기록할 때도 같은 저장 API를 씁니다.
 * 작성자 프로필 확인(커뮤니티 모듈)과 카카오 장소 확인(외부 호출)은 장소 DB 트랜잭션(Service)에 들어가기 전에 여기서 먼저 끝냅니다.
 * 새 기록·처음 공개 알림(커뮤니티 모듈 RecordNotifier)은 저장 트랜잭션이 끝난 뒤 여기서 보냅니다. 알림을 만들지 못해도 저장은
 * 성공으로 돌려줍니다(기록이 더 중요하고, 화면은 알림을 따로 만들지 않음). 맛객 탭의 "기록 N곳"·분야 집계(TasterRecordCounts.sync)도
 * 같은 때 그 맛객 한 명만 다시 적습니다(기록을 남기고·고치고·공개 범위를 바꾸고·지울 때).
 */
@RestController
@RequestMapping("/api/v1/places/records")
public class PlaceRecordController {
    private static final Logger log = LoggerFactory.getLogger(PlaceRecordController.class);

    private final PlaceRecordService records;
    private final AuthorProfiles profiles;
    private final KakaoPlaceVerifier kakaoPlaces;
    private final RecordNotifier notifier;
    private final TasterRecordCounts recordCounts;

    public PlaceRecordController(
            PlaceRecordService records,
            AuthorProfiles profiles,
            KakaoPlaceVerifier kakaoPlaces,
            RecordNotifier notifier,
            TasterRecordCounts recordCounts) {
        this.records = records;
        this.profiles = profiles;
        this.kakaoPlaces = kakaoPlaces;
        this.notifier = notifier;
        this.recordCounts = recordCounts;
    }

    /** 새 기록을 남깁니다. 같은 장소에 내 기록이 이미 있으면 덮어쓰지 않고 409입니다(고치기는 PUT). */
    @PostMapping
    public PlaceView create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody CreatePlaceRecordRequest request) {
        UUID accountId = AuthenticatedAccount.id(jwt);
        SavedRecord saved =
                records.createRecord(accountId, profiles.findMine(accountId), kakaoPlaces.verify(request), request);
        recordCounts.sync(accountId);
        notifySafely(() -> notifier.recordCreated(accountId, saved.event()));
        if (saved.isFirstPublished()) notifySafely(() -> notifier.recordPublished(accountId, saved.event()));
        return saved.place();
    }

    /** 내 기록을 요청 내용으로 고칩니다. 같은 장소에 내 기록이 없으면 404입니다. */
    @PutMapping
    public PlaceView update(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody CreatePlaceRecordRequest request) {
        UUID accountId = AuthenticatedAccount.id(jwt);
        SavedRecord saved =
                records.updateRecord(accountId, profiles.findMine(accountId), kakaoPlaces.verify(request), request);
        recordCounts.sync(accountId);
        if (saved.isFirstPublished()) notifySafely(() -> notifier.recordPublished(accountId, saved.event()));
        return saved.place();
    }

    /** 내 기록 여러 곳을 한 번에 공개하거나 나만 보기로 바꿉니다. */
    @PutMapping("/visibility")
    public ChangeVisibilityResponse changeVisibility(
            @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ChangeVisibilityRequest request) {
        UUID accountId = AuthenticatedAccount.id(jwt);
        VisibilityChange change = records.changeVisibility(accountId, request.placeIds(), request.visibility());
        if (change.changed() > 0) recordCounts.sync(accountId);
        for (RecordEvent event : change.firstPublished()) {
            notifySafely(() -> notifier.recordPublished(accountId, event));
        }
        return new ChangeVisibilityResponse(change.changed());
    }

    /** 알림 실패는 기록 저장 응답을 바꾸지 않고 남기기만 합니다. */
    private static void notifySafely(Runnable notify) {
        try {
            notify.run();
        } catch (RuntimeException failure) {
            log.warn("기록 알림을 만들지 못했어요.", failure);
        }
    }

    /** 이 장소의 내 기록을 지웁니다. 이미 없으면 404입니다. */
    @DeleteMapping("/{placeId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@AuthenticationPrincipal Jwt jwt, @PathVariable String placeId) {
        UUID accountId = AuthenticatedAccount.id(jwt);
        if (!records.deleteRecord(accountId, placeId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "지울 내 기록이 없어요.");
        }
        recordCounts.sync(accountId);
    }
}
