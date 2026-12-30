package kr.matdagong.api.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.api.admin.AdminPhotoController.PhotoPage;
import kr.matdagong.api.admin.AdminPhotoController.PhotoStatus;
import kr.matdagong.api.admin.AdminPlaceReportController.Action;
import kr.matdagong.api.admin.AdminPlaceReportController.PlaceDecision;
import kr.matdagong.api.admin.AdminTagController.TagChange;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlock;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlockReason;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.moderation.PhotoModeration.PhotoKind;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.common.tag.TasteTagGroup;
import kr.matdagong.community.admin.ProfilePhotoModeration;
import kr.matdagong.community.admin.TagModerationModels.ChangedTag;
import kr.matdagong.community.admin.TagRequestModeration;
import kr.matdagong.community.admin.TasteTagDictionary;
import kr.matdagong.community.notification.NotificationService;
import kr.matdagong.community.notification.NotificationService.PlaceReportAnswer;
import kr.matdagong.community.notification.NotificationService.Recipient;
import kr.matdagong.community.notification.NotificationService.RecordedPlaceChange;
import kr.matdagong.community.profile.ProfileTagSync;
import kr.matdagong.community.tastetag.TagGroupLimits;
import kr.matdagong.community.tastetag.TasteTagModels.VisitRole;
import kr.matdagong.place.admin.PlaceAdminLookups;
import kr.matdagong.place.admin.PlacePhotoModeration;
import kr.matdagong.place.admin.PlaceReportModeration;
import kr.matdagong.place.admin.PlaceReportModeration.HandledReports;
import kr.matdagong.place.admin.PlaceReportModeration.PlaceEdit;
import kr.matdagong.place.admin.PlaceReportModeration.ReportOwner;
import kr.matdagong.place.kakao.KakaoAddressLookup;
import kr.matdagong.place.kakao.KakaoAddressLookup.FoundAddress;
import org.junit.jupiter.api.Test;
import org.mockito.stubbing.Answer;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;

/**
 * 관리자 화면 가운데 장소 DB와 커뮤니티 DB를 matdagong-api에서 잇는 곳을 확인합니다: "사진" 목록(두 DB의 새 사진·가린 사진을 한
 * 목록으로), "가게 제보" 처리(주소가 바뀔 때만 카카오 조회, 처리 알림 분기), "태그 관리"(이름·분류를 바꾸면 장소 DB 기록 태그 맞추기,
 * 지우기 전 기록 수 세기). 각 모듈의 SQL은 모듈 통합 테스트가 확인하므로(PlacePhotoModerationIntegrationTest·
 * ProfilePhotoModerationIntegrationTest·PlaceReportModerationIntegrationTest·TagModerationIntegrationTest·
 * PlaceAdminLookupsIntegrationTest) 여기서는 AdminListMergeTest처럼 가짜 출처를 두고 잇는 규칙만 봅니다.
 */
class AdminTwoDatabaseTest {
    private static final UUID ADMIN = UUID.fromString("99999999-9999-9999-9999-999999999999");
    private static final UUID TASTER = UUID.fromString("30000000-0000-0000-0000-000000000001");
    private static final UUID LEFT_TASTER = UUID.fromString("30000000-0000-0000-0000-000000000002");
    private static final UUID PLACE = UUID.fromString("70000000-0000-0000-0000-000000000001");
    private static final Instant BASE = Instant.parse("2026-12-20T03:00:00Z");
    private static final String STORED_ADDRESS = "서울 마포구 연남로 1";

    // ── 사진 ──

    @Test
    void 새_사진은_다_본_위치_뒤부터_두_DB를_먼저_올라온_순서로_40장씩_이어_주고_닉네임과_불법_신고_수를_붙인다() {
        PhotoCursor seenUntil = new PhotoCursor(BASE.minusSeconds(86_400), PhotoKind.COVER, new UUID(5, 5));
        // 다 본 위치 뒤의 장소 DB 30장·커뮤니티 DB 25장(2분마다 두 종류씩이라 같은 시각이 두 DB에 겹침)과, 그 앞의 본 사진 한 장씩입니다.
        List<ModeratedPhoto> placeNew = uploadedPhotos(30, PhotoKind.RECORD, PhotoKind.MENU);
        List<ModeratedPhoto> profileNew = uploadedPhotos(25, PhotoKind.AVATAR, PhotoKind.COVER);
        List<ModeratedPhoto> placeAll = new ArrayList<>(placeNew);
        placeAll.add(photo(PhotoKind.RECORD, TASTER, BASE.minusSeconds(172_800), null));
        List<ModeratedPhoto> profileAll = new ArrayList<>(profileNew);
        profileAll.add(photo(PhotoKind.AVATAR, TASTER, BASE.minusSeconds(172_800), null));
        PlacePhotoModeration placePhotos = mock(PlacePhotoModeration.class);
        when(placePhotos.newPhotos(any(), anyInt())).thenAnswer(newSource(placeAll));
        when(placePhotos.countNewPhotos(seenUntil)).thenReturn(30);
        when(placePhotos.countBlockedPhotos()).thenReturn(5);
        ProfilePhotoModeration profilePhotos = mock(ProfilePhotoModeration.class);
        when(profilePhotos.seenUntil()).thenReturn(seenUntil);
        when(profilePhotos.newPhotos(any(), anyInt())).thenAnswer(newSource(profileAll));
        when(profilePhotos.countNewPhotos(seenUntil)).thenReturn(25);
        when(profilePhotos.countBlockedPhotos()).thenReturn(3);
        when(profilePhotos.illegalPhotoReports(any())).thenReturn(Map.of(TASTER, 2));
        TasterDirectory tasters = mock(TasterDirectory.class);
        when(tasters.nicknames(any())).thenReturn(Map.of(TASTER, "맛객"));
        AdminPhotoController controller = new AdminPhotoController(placePhotos, profilePhotos, tasters);

        PhotoPage first = controller.photos(PhotoStatus.NEW, null);
        PhotoPage second = controller.photos(PhotoStatus.NEW, first.lastPosition());

        // 55장은 40·15장 두 묶음이고, 이어 붙이면 두 DB를 한 번에 줄 세운 것과 같습니다(본 사진은 없음).
        assertThat(first.items()).hasSize(40);
        assertThat(first.hasMore()).isTrue();
        assertThat(first.lastPosition())
                .isEqualTo(first.items().getLast().uploadedPosition().encode());
        assertThat(second.items()).hasSize(15);
        assertThat(second.hasMore()).isFalse();
        List<ModeratedPhoto> expected = new ArrayList<>(placeNew);
        expected.addAll(profileNew);
        expected.sort(AdminPhotoController.UPLOADED_ORDER);
        List<ModeratedPhoto> received = new ArrayList<>(first.items());
        received.addAll(second.items());
        assertThat(received)
                .extracting(ModeratedPhoto::id)
                .containsExactlyElementsOf(
                        expected.stream().map(ModeratedPhoto::id).toList());
        // 위쪽 칩의 수는 묶음과 상관없이 두 DB를 더한 전체 수입니다(새 사진은 다 본 위치 기준).
        for (PhotoPage page : List.of(first, second)) {
            assertThat(page.newCount()).isEqualTo(55);
            assertThat(page.blockedCount()).isEqualTo(8);
            assertThat(page.pageSize()).isEqualTo(40);
        }
        // 장소 DB 사진에도 커뮤니티 DB의 닉네임·신고 수를 붙이고, 프로필이 없는 계정은 탈퇴한 맛객입니다.
        assertThat(received).allSatisfy(photo -> {
            boolean left = photo.accountId().equals(LEFT_TASTER);
            assertThat(photo.nickname()).isEqualTo(left ? "탈퇴한 맛객" : "맛객");
            assertThat(photo.illegalReports()).isEqualTo(left ? 0 : 2);
        });
        assertThat(received).extracting(ModeratedPhoto::accountId).contains(TASTER, LEFT_TASTER);
    }

    @Test
    void 가린_사진은_두_DB를_최근에_가린_것부터_합치고_새_사진이_없으면_위치_없이_빈_묶음을_준다() {
        List<ModeratedPhoto> placeBlocked = blockedPhotos(5, PhotoKind.RECORD, PhotoKind.MENU);
        List<ModeratedPhoto> profileBlocked = blockedPhotos(3, PhotoKind.AVATAR, PhotoKind.COVER);
        PlacePhotoModeration placePhotos = mock(PlacePhotoModeration.class);
        when(placePhotos.blockedPhotos(any(), anyInt())).thenAnswer(blockedSource(placeBlocked));
        when(placePhotos.newPhotos(any(), anyInt())).thenReturn(List.of());
        ProfilePhotoModeration profilePhotos = mock(ProfilePhotoModeration.class);
        when(profilePhotos.seenUntil()).thenReturn(ProfilePhotoModeration.FIRST);
        when(profilePhotos.blockedPhotos(any(), anyInt())).thenAnswer(blockedSource(profileBlocked));
        when(profilePhotos.newPhotos(any(), anyInt())).thenReturn(List.of());
        AdminPhotoController controller =
                new AdminPhotoController(placePhotos, profilePhotos, mock(TasterDirectory.class));

        PhotoPage blocked = controller.photos(PhotoStatus.BLOCKED, null);

        // 처음에는 가장 최근(LATEST_FIRST)부터 두 DB에 한 묶음+1장씩 묻습니다.
        verify(placePhotos).blockedPhotos(AdminPhotoController.LATEST_FIRST, AdminPhotoController.PAGE_SIZE + 1);
        verify(profilePhotos).blockedPhotos(AdminPhotoController.LATEST_FIRST, AdminPhotoController.PAGE_SIZE + 1);
        List<ModeratedPhoto> expected = new ArrayList<>(placeBlocked);
        expected.addAll(profileBlocked);
        expected.sort(
                Comparator.comparing((ModeratedPhoto photo) -> photo.block().blockedAt())
                        .thenComparing(photo -> photo.kind().name())
                        .thenComparing(photo -> photo.id().toString())
                        .reversed());
        assertThat(blocked.items())
                .extracting(ModeratedPhoto::id)
                .containsExactlyElementsOf(
                        expected.stream().map(ModeratedPhoto::id).toList());
        assertThat(blocked.hasMore()).isFalse();
        assertThat(blocked.lastPosition())
                .isEqualTo(blocked.items().getLast().blockedPosition().encode());
        // 마지막 위치 뒤로는 더 없습니다.
        assertThat(controller
                        .photos(PhotoStatus.BLOCKED, blocked.lastPosition())
                        .items())
                .isEmpty();

        PhotoPage empty = controller.photos(PhotoStatus.NEW, null);
        assertThat(empty.items()).isEmpty();
        assertThat(empty.lastPosition()).isNull();
        assertThat(empty.hasMore()).isFalse();
    }

    // ── 가게 제보 ──

    @Test
    void 고친_내용_반영은_주소가_그대로거나_비었으면_카카오를_부르지_않고_제보한_사람에게만_알린다() {
        PlaceReportFixture fixture = new PlaceReportFixture();

        fixture.controller.decide(jwt(), PLACE, new PlaceDecision(Action.APPLY, "연남옥 본점", STORED_ADDRESS, "02-1"));
        fixture.controller.decide(jwt(), PLACE, new PlaceDecision(Action.APPLY, "연남옥 본점", "  ", "02-1"));

        verify(fixture.addresses, never()).find(any());
        verify(fixture.reports, times(2)).apply(PLACE, new PlaceEdit("연남옥 본점", "02-1"), null, ADMIN);
        verify(fixture.notifications, times(2))
                .placeReportAnswered(fixture.recipients, PLACE, "연남옥", PlaceReportAnswer.FIXED);
        // 이름·전화번호만 고친 것은 그 가게를 기록한 맛객에게 알리지 않습니다.
        verify(fixture.notifications, never()).recordedPlaceChanged(any(), any(), any(), any(), any(), any());
    }

    @Test
    void 주소를_바꿔_반영하면_카카오에서_찾은_위치로_고치고_기록한_맛객에게_이전을_알린다() {
        PlaceReportFixture fixture = new PlaceReportFixture();
        FoundAddress found = new FoundAddress("서울 마포구 동교로 9", "서울 마포구 동교로 9", "서울 마포구 연남동 9", 37.56, 126.92);
        when(fixture.addresses.find("서울 마포구 동교로 9")).thenReturn(found);

        // 앞뒤 공백은 떼고 견주고 찾습니다.
        fixture.controller.decide(jwt(), PLACE, new PlaceDecision(Action.APPLY, "연남옥", " 서울 마포구 동교로 9 ", null));

        verify(fixture.reports).apply(PLACE, new PlaceEdit("연남옥", null), found, ADMIN);
        verify(fixture.notifications).placeReportAnswered(fixture.recipients, PLACE, "연남옥", PlaceReportAnswer.FIXED);
        // 한 번의 처리 묶음 열쇠는 처리한 제보 가운데 첫 제보의 ID입니다.
        verify(fixture.notifications)
                .recordedPlaceChanged(
                        fixture.handled.tasters(),
                        PLACE,
                        "연남옥",
                        RecordedPlaceChange.MOVED,
                        "서울 마포구 동교로 9",
                        fixture.handled.owners().getFirst().reportId());
    }

    @Test
    void 폐업으로_표시하면_주소를_보내도_카카오를_부르지_않고_기록한_맛객에게_폐업을_알린다() {
        PlaceReportFixture fixture = new PlaceReportFixture();

        fixture.controller.decide(jwt(), PLACE, new PlaceDecision(Action.CLOSE, null, "서울 마포구 동교로 9", null));

        verify(fixture.addresses, never()).find(any());
        verify(fixture.reports).close(PLACE, ADMIN);
        verify(fixture.reports, never()).apply(any(), any(), any(), any());
        verify(fixture.notifications).placeReportAnswered(fixture.recipients, PLACE, "연남옥", PlaceReportAnswer.CLOSED);
        verify(fixture.notifications)
                .recordedPlaceChanged(
                        fixture.handled.tasters(),
                        PLACE,
                        "연남옥",
                        RecordedPlaceChange.CLOSED,
                        null,
                        fixture.handled.owners().getFirst().reportId());
    }

    @Test
    void 반영_안_함은_제보한_사람에게_그대로_둔다고만_알린다() {
        PlaceReportFixture fixture = new PlaceReportFixture();

        fixture.controller.decide(jwt(), PLACE, new PlaceDecision(Action.REJECT, null, "서울 마포구 동교로 9", null));

        verify(fixture.addresses, never()).find(any());
        verify(fixture.reports).reject(PLACE, ADMIN);
        verify(fixture.notifications).placeReportAnswered(fixture.recipients, PLACE, "연남옥", PlaceReportAnswer.KEPT);
        verify(fixture.notifications, never()).recordedPlaceChanged(any(), any(), any(), any(), any(), any());
    }

    @Test
    void 카카오에서_주소를_찾지_못하면_가게를_고치지도_알리지도_않는다() {
        PlaceReportFixture fixture = new PlaceReportFixture();
        when(fixture.addresses.find("없는 주소")).thenThrow(new ResponseStatusException(HttpStatus.BAD_REQUEST));

        assertThatThrownBy(() ->
                        fixture.controller.decide(jwt(), PLACE, new PlaceDecision(Action.APPLY, "연남옥", "없는 주소", null)))
                .isInstanceOf(ResponseStatusException.class);

        verify(fixture.reports, never()).apply(any(), any(), any(), any());
        verifyNoInteractions(fixture.notifications);
    }

    // ── 태그 관리 ──

    @Test
    void 태그_이름을_바꾸면_장소_DB_기록_태그도_같은_이름으로_맞춘다() {
        TagFixture fixture = new TagFixture();
        when(fixture.dictionary.rename(7, "혼밥 좋은", ADMIN))
                .thenReturn(new ChangedTag("혼밥", "혼밥 좋은", TasteTagGroup.OCCASION));

        fixture.controller.changeTag(jwt(), 7, new TagChange("혼밥 좋은", null, null, null));

        verify(fixture.places).changeRecordTags("혼밥", "혼밥 좋은", TasteTagGroup.OCCASION);
        // 분류가 그대로라 프로필 취향 태그 복사본은 다시 적지 않습니다.
        verifyNoInteractions(fixture.profileTags);
    }

    @Test
    void 태그_분류를_옮기면_장소_DB_기록_태그와_프로필_취향_태그_복사본을_함께_맞춘다() {
        TagFixture fixture = new TagFixture();
        when(fixture.dictionary.move(7, TasteTagGroup.MOOD, ADMIN))
                .thenReturn(new ChangedTag("혼밥", "혼밥", TasteTagGroup.MOOD));

        fixture.controller.changeTag(jwt(), 7, new TagChange(null, TasteTagGroup.MOOD, null, null));

        verify(fixture.places).changeRecordTags("혼밥", "혼밥", TasteTagGroup.MOOD);
        verify(fixture.profileTags).syncAll();
    }

    @Test
    void 바뀐_것이_없거나_숨김_쓰는_곳만_바꾸면_장소_DB는_건드리지_않는다() {
        TagFixture fixture = new TagFixture();

        // 같은 이름·같은 분류면 사전이 null을 돌려줍니다(가짜 사전의 기본값).
        fixture.controller.changeTag(jwt(), 7, new TagChange("혼밥", null, null, null));
        fixture.controller.changeTag(jwt(), 7, new TagChange(null, TasteTagGroup.OCCASION, null, null));
        fixture.controller.changeTag(jwt(), 7, new TagChange(null, null, true, null));
        fixture.controller.changeTag(jwt(), 7, new TagChange(null, null, null, VisitRole.SEEK));

        verify(fixture.dictionary).rename(7, "혼밥", ADMIN);
        verify(fixture.dictionary).move(7, TasteTagGroup.OCCASION, ADMIN);
        verify(fixture.dictionary).setHidden(7, true, ADMIN);
        verify(fixture.dictionary).setVisitRole(7, VisitRole.SEEK, ADMIN);
        verifyNoInteractions(fixture.places, fixture.profileTags);
    }

    @Test
    void 태그를_지울_때는_장소_DB에서_그_이름의_기록_수를_세어_사전에_넘긴다() {
        TagFixture fixture = new TagFixture();
        when(fixture.dictionary.nameOf(7)).thenReturn("혼밥");
        when(fixture.places.tagRecordCount("혼밥")).thenReturn(3);

        fixture.controller.deleteTag(jwt(), 7);

        // 지울 수 있는지(쓴 태그면 409)는 사전이 이 수로 정합니다(TagModerationIntegrationTest).
        verify(fixture.dictionary).delete(7, 3, ADMIN);
    }

    /** 가게 제보 처리 화면의 가짜 출처입니다. 어떤 처리든 제보 두 건·기록한 맛객 한 명인 같은 결과를 돌려줍니다. */
    private static final class PlaceReportFixture {
        final PlaceReportModeration reports = mock(PlaceReportModeration.class);
        final KakaoAddressLookup addresses = mock(KakaoAddressLookup.class);
        final NotificationService notifications = mock(NotificationService.class);
        final HandledReports handled = new HandledReports(
                PLACE,
                "연남옥",
                List.of(new ReportOwner(UUID.randomUUID(), TASTER), new ReportOwner(UUID.randomUUID(), LEFT_TASTER)),
                List.of(UUID.randomUUID()));
        /** 제보한 사람과 그 사람의 제보 ID 짝입니다(알림 중복 방지 열쇠). */
        final List<Recipient> recipients = handled.owners().stream()
                .map(owner -> new Recipient(owner.accountId(), owner.reportId()))
                .toList();

        final AdminPlaceReportController controller =
                new AdminPlaceReportController(reports, addresses, mock(TasterDirectory.class), notifications);

        PlaceReportFixture() {
            when(reports.addressOf(PLACE)).thenReturn(STORED_ADDRESS);
            when(reports.apply(eq(PLACE), any(), any(), eq(ADMIN))).thenReturn(handled);
            when(reports.close(PLACE, ADMIN)).thenReturn(handled);
            when(reports.reject(PLACE, ADMIN)).thenReturn(handled);
        }
    }

    /** 태그 관리 화면의 가짜 출처입니다. */
    private static final class TagFixture {
        final TasteTagDictionary dictionary = mock(TasteTagDictionary.class);
        final PlaceAdminLookups places = mock(PlaceAdminLookups.class);
        final ProfileTagSync profileTags = mock(ProfileTagSync.class);
        final AdminTagController controller = new AdminTagController(
                mock(TagRequestModeration.class), dictionary, places, mock(TagGroupLimits.class), profileTags);
    }

    private static Jwt jwt() {
        return Jwt.withTokenValue("token")
                .header("alg", "none")
                .subject(ADMIN.toString())
                .build();
    }

    /** 2분마다 두 종류를 번갈아 올린 사진입니다(같은 시각에 두 장). 네 장마다 한 장은 프로필이 없는 계정의 사진입니다. */
    private static List<ModeratedPhoto> uploadedPhotos(int count, PhotoKind first, PhotoKind second) {
        List<ModeratedPhoto> photos = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            photos.add(photo(
                    i % 2 == 0 ? first : second,
                    i % 4 == 3 ? LEFT_TASTER : TASTER,
                    BASE.minusSeconds(120L * (i / 2)),
                    null));
        }
        return photos;
    }

    /** 3분마다 두 종류를 번갈아 가린 사진입니다(같은 시각에 두 장). */
    private static List<ModeratedPhoto> blockedPhotos(int count, PhotoKind first, PhotoKind second) {
        List<ModeratedPhoto> photos = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            Instant at = BASE.minusSeconds(180L * (i / 2));
            photos.add(photo(
                    i % 2 == 0 ? first : second,
                    TASTER,
                    at.minusSeconds(3_600),
                    new PhotoBlock(PhotoBlockReason.ADVERTISING, null, ADMIN, at)));
        }
        return photos;
    }

    private static ModeratedPhoto photo(PhotoKind kind, UUID accountId, Instant uploadedAt, PhotoBlock block) {
        return new ModeratedPhoto(kind, UUID.randomUUID(), accountId, null, null, uploadedAt, "/x", 0, block);
    }

    /** 사진 SQL과 같은 순서(시각, 종류, ID — ID는 소문자 16진수 글자 순)로 위치와 견줍니다. */
    private static int comparePhoto(Instant at, PhotoKind kind, UUID id, PhotoCursor cursor) {
        return Comparator.comparing((Object[] row) -> (Instant) row[0])
                .thenComparing(row -> ((PhotoKind) row[1]).name())
                .thenComparing(row -> row[2].toString())
                .compare(new Object[] {at, kind, id}, new Object[] {cursor.at(), cursor.kind(), cursor.id()});
    }

    /** 새 사진 SQL처럼 (올린 시각, 종류, ID) > after인 가리지 않은 사진을 먼저 올라온 것부터 limit장까지 줍니다. */
    private static Answer<List<ModeratedPhoto>> newSource(List<ModeratedPhoto> photos) {
        return invocation -> {
            PhotoCursor after = invocation.getArgument(0);
            int limit = invocation.getArgument(1);
            return photos.stream()
                    .filter(photo -> comparePhoto(photo.uploadedAt(), photo.kind(), photo.id(), after) > 0)
                    .sorted(AdminPhotoController.UPLOADED_ORDER)
                    .limit(limit)
                    .toList();
        };
    }

    /** 가린 사진 SQL처럼 (가린 시각, 종류, ID) < before인 사진을 최근에 가린 것부터 limit장까지 줍니다. */
    private static Answer<List<ModeratedPhoto>> blockedSource(List<ModeratedPhoto> photos) {
        return invocation -> {
            PhotoCursor before = invocation.getArgument(0);
            int limit = invocation.getArgument(1);
            return photos.stream()
                    .filter(photo -> comparePhoto(photo.block().blockedAt(), photo.kind(), photo.id(), before) < 0)
                    .sorted(Comparator.comparing(
                                    (ModeratedPhoto photo) -> photo.block().blockedAt())
                            .thenComparing(photo -> photo.kind().name())
                            .thenComparing(photo -> photo.id().toString())
                            .reversed())
                    .limit(limit)
                    .toList();
        };
    }
}
