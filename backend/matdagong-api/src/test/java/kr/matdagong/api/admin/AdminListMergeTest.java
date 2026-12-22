package kr.matdagong.api.admin;

import static kr.matdagong.community.admin.UserAdminModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kr.matdagong.common.moderation.ListSlice;
import kr.matdagong.common.moderation.PhotoModeration.ModeratedPhoto;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlock;
import kr.matdagong.common.moderation.PhotoModeration.PhotoBlockReason;
import kr.matdagong.common.moderation.PhotoModeration.PhotoCursor;
import kr.matdagong.common.moderation.PhotoModeration.PhotoKind;
import kr.matdagong.common.module.TasterDirectory;
import kr.matdagong.community.admin.ProfilePhotoModeration;
import kr.matdagong.community.admin.TasterAppealModeration;
import kr.matdagong.community.admin.TasterReportModeration;
import kr.matdagong.community.admin.UserAdministration;
import kr.matdagong.place.admin.PlaceAdminLookups;
import kr.matdagong.place.admin.PlacePhotoModeration;
import org.junit.jupiter.api.Test;
import org.mockito.stubbing.Answer;

/**
 * 관리자 "사용자 관리" 처리 내역과 맛객 신고 "이 맛객의 사진"이 두 DB의 목록을 합쳐 나눠 줄 때(2026-12-22 점검 15번), 묶음을 끝까지 이어
 * 받으면 모든 줄이 빠지거나 겹치지 않고 최근 순서로 오는지 확인합니다. 각 출처의 SQL(위치 뒤로 묶음 크기+1줄)은 모듈 통합 테스트가
 * 확인하므로(UserAdministrationIntegrationTest·ProfilePhotoModerationIntegrationTest), 여기서는 같은 규칙으로 거르는 가짜 출처를 둡니다.
 * 같은 시각에 여러 출처의 줄이 겹치게 만들어 출처 사이 경계를 봅니다.
 */
class AdminListMergeTest {
    private static final UUID TASTER = UUID.fromString("30000000-0000-0000-0000-000000000001");
    private static final Instant BASE = Instant.parse("2026-12-20T03:00:00Z");

    /** 사진 SQL과 같은 순서(시각, 종류, ID — ID는 PostgreSQL uuid 바이트 순 = 소문자 16진수 글자 순)입니다. */
    private static int comparePhoto(Instant at, PhotoKind kind, UUID id, PhotoCursor cursor) {
        return Comparator.comparing((Object[] row) -> (Instant) row[0])
                .thenComparing(row -> ((PhotoKind) row[1]).name())
                .thenComparing(row -> row[2].toString())
                .compare(new Object[] {at, kind, id}, new Object[] {cursor.at(), cursor.kind(), cursor.id()});
    }

    @Test
    void 처리_내역은_관리_기록과_두_DB의_가린_사진을_20줄씩_이어_주고_끝까지_받으면_빠짐없이_최근_순서다() {
        // 관리 기록 23줄(분마다), 장소 DB 가린 사진 17장·커뮤니티 DB 가린 사진 9장(3분마다)으로 같은 시각이 여러 번 겹칩니다.
        List<HistoryEntry> logs = new ArrayList<>();
        for (int i = 0; i < 23; i++) {
            Instant at = BASE.minusSeconds(60L * i);
            logs.add(new HistoryEntry(
                    new HistoryCursor(at, HistoryCursor.LOG, new UUID(1, i)),
                    new HistoryItem("BLOCK", "BLOCK", "MATDAGONG", null, null, at)));
        }
        List<ModeratedPhoto> placeBlocked = blockedPhotos(17, PhotoKind.RECORD, PhotoKind.MENU);
        List<ModeratedPhoto> profileBlocked = blockedPhotos(9, PhotoKind.AVATAR, PhotoKind.COVER);

        UserAdministration users = mock(UserAdministration.class);
        when(users.detail(TASTER))
                .thenReturn(new UserDetail(TASTER, "맛객", null, BASE, null, null, null, null, 0, 0, 0, null, 0, null));
        when(users.history(eq(TASTER), any(), anyInt())).thenAnswer(invocation -> {
            HistoryCursor before = invocation.getArgument(1);
            int limit = invocation.getArgument(2);
            HistoryEntry bound = new HistoryEntry(before, null);
            return logs.stream()
                    .filter(entry -> HistoryCursor.LATEST_FIRST.compare(entry, bound) > 0)
                    .sorted(HistoryCursor.LATEST_FIRST)
                    .limit(limit)
                    .toList();
        });
        PlacePhotoModeration placePhotos = mock(PlacePhotoModeration.class);
        when(placePhotos.blockedPhotosOf(eq(TASTER), any(), anyInt())).thenAnswer(blockedSource(placeBlocked));
        ProfilePhotoModeration profilePhotos = mock(ProfilePhotoModeration.class);
        when(profilePhotos.blockedPhotosOf(eq(TASTER), any(), anyInt())).thenAnswer(blockedSource(profileBlocked));
        AdminUserController controller =
                new AdminUserController(users, mock(PlaceAdminLookups.class), placePhotos, profilePhotos);

        List<ListSlice<HistoryItem>> pages = new ArrayList<>();
        pages.add(controller.user(TASTER).history());
        while (pages.getLast().nextCursor() != null) {
            pages.add(controller.history(TASTER, pages.getLast().nextCursor()));
        }

        // 49줄은 20·20·9줄 세 묶음입니다. 이어 붙이면 모든 출처를 한 번에 줄 세운 것과 같습니다.
        assertThat(pages).extracting(page -> page.items().size()).containsExactly(20, 20, 9);
        List<HistoryEntry> expected = new ArrayList<>(logs);
        placeBlocked.forEach(photo -> expected.add(new HistoryEntry(HistoryCursor.of(photo), null)));
        profileBlocked.forEach(photo -> expected.add(new HistoryEntry(HistoryCursor.of(photo), null)));
        expected.sort(HistoryCursor.LATEST_FIRST);
        List<String> received = pages.stream()
                .flatMap(page -> page.items().stream())
                .map(item -> item.type() + "|" + item.action() + "|" + item.at())
                .toList();
        assertThat(received)
                .containsExactlyElementsOf(expected.stream()
                        .map(entry -> entry.item() != null
                                ? "BLOCK|BLOCK|" + entry.position().at()
                                : "PHOTO|" + entry.position().source().substring("PHOTO_".length()) + "|"
                                        + entry.position().at())
                        .toList());
    }

    @Test
    void 이_맛객의_사진은_두_DB를_12장씩_이어_주고_끝까지_받으면_빠짐없이_최근_순서다() {
        List<ModeratedPhoto> placeUploaded = uploadedPhotos(15, PhotoKind.RECORD, PhotoKind.MENU);
        List<ModeratedPhoto> profileUploaded = uploadedPhotos(4, PhotoKind.AVATAR, PhotoKind.COVER);
        PlacePhotoModeration placePhotos = mock(PlacePhotoModeration.class);
        when(placePhotos.photosOf(eq(TASTER), any(), anyInt())).thenAnswer(uploadedSource(placeUploaded));
        ProfilePhotoModeration profilePhotos = mock(ProfilePhotoModeration.class);
        when(profilePhotos.photosOf(eq(TASTER), any(), anyInt())).thenAnswer(uploadedSource(profileUploaded));
        TasterDirectory tasters = mock(TasterDirectory.class);
        when(tasters.nicknames(List.of(TASTER))).thenReturn(Map.of(TASTER, "맛객"));
        AdminTasterReportController controller = new AdminTasterReportController(
                mock(TasterReportModeration.class),
                mock(TasterAppealModeration.class),
                mock(PlaceAdminLookups.class),
                placePhotos,
                profilePhotos,
                tasters);

        List<ListSlice<ModeratedPhoto>> pages = new ArrayList<>();
        pages.add(controller.tasterPhotos(TASTER, AdminPhotoController.LATEST_FIRST.encode()));
        while (pages.getLast().nextCursor() != null) {
            pages.add(controller.tasterPhotos(TASTER, pages.getLast().nextCursor()));
        }

        assertThat(pages).extracting(page -> page.items().size()).containsExactly(12, 7);
        List<ModeratedPhoto> expected = new ArrayList<>(placeUploaded);
        expected.addAll(profileUploaded);
        expected.sort(AdminPhotoController.UPLOADED_ORDER.reversed());
        assertThat(pages.stream().flatMap(page -> page.items().stream()))
                .extracting(ModeratedPhoto::id)
                .containsExactlyElementsOf(
                        expected.stream().map(ModeratedPhoto::id).toList());
        assertThat(pages.getFirst().items())
                .allSatisfy(photo -> assertThat(photo.nickname()).isEqualTo("맛객"));
    }

    /** 3분마다 두 종류를 번갈아 가린 사진입니다. 두 번째 장마다 같은 시각에 한 장을 더 둬 종류·ID 순서도 봅니다. */
    private static List<ModeratedPhoto> blockedPhotos(int count, PhotoKind first, PhotoKind second) {
        List<ModeratedPhoto> photos = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            Instant at = BASE.minusSeconds(180L * (i / 2));
            PhotoKind kind = i % 2 == 0 ? first : second;
            photos.add(photo(kind, at, new PhotoBlock(PhotoBlockReason.ADVERTISING, null, null, at)));
        }
        return photos;
    }

    private static List<ModeratedPhoto> uploadedPhotos(int count, PhotoKind first, PhotoKind second) {
        List<ModeratedPhoto> photos = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            photos.add(photo(i % 2 == 0 ? first : second, BASE.minusSeconds(120L * (i / 2)), null));
        }
        return photos;
    }

    private static ModeratedPhoto photo(PhotoKind kind, Instant uploadedAt, PhotoBlock block) {
        return new ModeratedPhoto(kind, UUID.randomUUID(), TASTER, null, null, uploadedAt, "/x", 0, block);
    }

    /** 가린 사진 SQL처럼 (가린 시각, 종류, ID) < before인 사진을 최근 것부터 limit장까지 줍니다. */
    private static Answer<List<ModeratedPhoto>> blockedSource(List<ModeratedPhoto> photos) {
        return invocation -> {
            PhotoCursor before = invocation.getArgument(1);
            int limit = invocation.getArgument(2);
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

    /** 맛객 사진 SQL처럼 (올린 시각, 종류, ID) < before인 사진을 최근 것부터 limit장까지 줍니다. */
    private static Answer<List<ModeratedPhoto>> uploadedSource(List<ModeratedPhoto> photos) {
        return invocation -> {
            PhotoCursor before = invocation.getArgument(1);
            int limit = invocation.getArgument(2);
            return photos.stream()
                    .filter(photo -> comparePhoto(photo.uploadedAt(), photo.kind(), photo.id(), before) < 0)
                    .sorted(AdminPhotoController.UPLOADED_ORDER.reversed())
                    .limit(limit)
                    .toList();
        };
    }
}
