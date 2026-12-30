package kr.matdagong.community.notification;

import static kr.matdagong.community.notification.NotificationModels.*;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.assertj.core.api.Assertions.tuple;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import kr.matdagong.common.module.RecordNotifier.MenuReportKind;
import kr.matdagong.common.module.RecordNotifier.RecordEvent;
import kr.matdagong.common.test.EmbeddedPostgresTestSupport;
import kr.matdagong.common.time.DayCount;
import kr.matdagong.common.time.KoreaTime;
import kr.matdagong.common.time.RequestZones;
import kr.matdagong.community.setting.OperationSettingsStore;
import kr.matdagong.community.subscription.SubscriptionModels.SubscribeRequest;
import kr.matdagong.community.subscription.SubscriptionModels.SubscriptionType;
import kr.matdagong.community.subscription.SubscriptionPlanCatalog;
import kr.matdagong.community.subscription.SubscriptionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;

/** 맛집 등록 알림의 중복 방지, 구독자 알림, 읽음 처리 범위, 알림함 나눠 받기를 실제 스키마로 확인합니다. */
class NotificationServiceIntegrationTest extends EmbeddedPostgresTestSupport {
    private static final UUID TASTER = UUID.fromString("20000000-0000-0000-0000-000000000001");
    private static final UUID SUBSCRIBER = UUID.fromString("10000000-0000-0000-0000-000000000001");

    private NotificationService service;

    @BeforeEach
    void setUp() {
        truncate("user_profiles, user_subscriptions, user_notifications, user_notification_settings");
        jdbc.update("INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, '골목맛객', 1)", TASTER);
        jdbc.update(
                "INSERT INTO user_profiles (account_id, nickname, avatar_variant) VALUES (?, '구독자', 1)", SUBSCRIBER);
        service = new NotificationService(jdbc, new OperationSettingsStore(jdbc));
        new SubscriptionService(jdbc, service, new SubscriptionPlanCatalog(jdbc))
                .subscribe(SUBSCRIBER, new SubscribeRequest(TASTER, SubscriptionType.FREE, null, false));
    }

    @Test
    void 같은_기록은_여러_번_알려도_본인과_구독자에게_한_번씩만_알린다() {
        RecordEvent record = new RecordEvent(UUID.randomUUID(), "p-001", " 연남옥 ");

        service.recordCreated(TASTER, record);
        service.recordCreated(TASTER, record);
        service.recordPublished(TASTER, record);
        service.recordPublished(TASTER, record);

        assertThat(service.list(TASTER, null, KoreaTime.ZONE).items())
                .filteredOn(item -> item.notificationType() == NotificationType.PLACE_RECORD_CREATED)
                .singleElement()
                .satisfies(item -> assertThat(item.message()).isEqualTo("연남옥의 맛있는 이야기를 확인해 보세요."));
        assertThat(service.list(SUBSCRIBER, null, KoreaTime.ZONE).items())
                .singleElement()
                .satisfies(item -> {
                    assertThat(item.notificationType()).isEqualTo(NotificationType.TASTER_NEW_PLACE);
                    assertThat(item.message()).isEqualTo("골목맛객님이 연남옥을 기록했어요.");
                    assertThat(item.targetId()).isEqualTo("p-001");
                });
    }

    @Test
    void 같은_가게를_지웠다가_다시_기록하면_새_기록으로_다시_알린다() {
        service.recordPublished(TASTER, new RecordEvent(UUID.randomUUID(), "p-001", "연남옥"));
        service.recordPublished(TASTER, new RecordEvent(UUID.randomUUID(), "p-001", "연남옥"));

        assertThat(service.list(SUBSCRIBER, null, KoreaTime.ZONE).items()).hasSize(2);
    }

    @Test
    void 메뉴_가격_제보는_맛객이_기록을_고치기_전까지_종류마다_한_번만_알리고_새_구독자_알림을_꺼도_보낸다() {
        service.updateSettings(TASTER, new NotificationSettings(false, false, false));
        RecordEvent record = new RecordEvent(UUID.randomUUID(), "p-001", "연남옥");

        service.menuReported(TASTER, record, MenuReportKind.WRONG_PRICE, "1000");
        service.menuReported(TASTER, record, MenuReportKind.WRONG_PRICE, "1000");
        service.menuReported(TASTER, record, MenuReportKind.MENU_CHANGED, "1000");
        service.menuReported(TASTER, record, MenuReportKind.WRONG_PRICE, "2000");

        assertThat(service.list(TASTER, null, KoreaTime.ZONE).items())
                .filteredOn(item -> item.notificationType() == NotificationType.SYSTEM_NOTICE)
                .extracting(NotificationView::message)
                .containsExactlyInAnyOrder(
                        "연남옥 기록의 메뉴 가격을 확인하고, 달라졌으면 고쳐 주세요.",
                        "연남옥 기록의 메뉴를 확인하고, 달라졌으면 고쳐 주세요.",
                        "연남옥 기록의 메뉴 가격을 확인하고, 달라졌으면 고쳐 주세요.");
    }

    @Test
    void 기록한_가게의_폐업_이전_소식은_처리마다_한_번만_알리고_알림을_꺼도_보낸다() {
        service.updateSettings(TASTER, new NotificationSettings(false, false, false));
        UUID placeId = UUID.randomUUID();
        UUID batch = UUID.randomUUID();

        service.recordedPlaceChanged(
                List.of(TASTER), placeId, "연남옥", NotificationService.RecordedPlaceChange.CLOSED, null, batch);
        service.recordedPlaceChanged(
                List.of(TASTER), placeId, "연남옥", NotificationService.RecordedPlaceChange.CLOSED, null, batch);
        service.recordedPlaceChanged(
                List.of(TASTER),
                placeId,
                "연남옥",
                NotificationService.RecordedPlaceChange.MOVED,
                "서울 마포구 연남로 1",
                UUID.randomUUID());

        assertThat(service.list(TASTER, null, KoreaTime.ZONE).items())
                .filteredOn(item -> item.notificationType() == NotificationType.SYSTEM_NOTICE)
                .extracting(NotificationView::message)
                .containsExactlyInAnyOrder(
                        "연남옥을 폐업한 가게로 표시했어요. 지도·검색에서는 빠지고 내 기록에는 폐업 표시와 함께 남아요.",
                        "연남옥 주소를 옮긴 곳으로 고쳤어요. 새 주소: 서울 마포구 연남로 1");
    }

    @Test
    void 보관_기간이_지나_정리_전인_알림과_키가_겹치면_새_알림으로_바꿔_쓴다() {
        RecordEvent record = new RecordEvent(UUID.randomUUID(), "p-001", "연남옥");
        service.recordCreated(TASTER, record);
        jdbc.update(
                "UPDATE user_notifications SET expires_at = now() - INTERVAL '1 minute', read_at = now() WHERE recipient_account_id = ?"
                        + " AND event_key = ?",
                TASTER,
                "record-created:" + record.recordId());

        service.recordCreated(TASTER, record);

        assertThat(service.list(TASTER, null, KoreaTime.ZONE).items())
                .filteredOn(item -> item.notificationType() == NotificationType.PLACE_RECORD_CREATED)
                .singleElement()
                .satisfies(item -> assertThat(item.readAt()).isNull());
    }

    @Test
    void 알림_설정은_저장_전에는_기본값이고_바꾼_값을_돌려준다() {
        assertThat(service.settings(SUBSCRIBER)).isEqualTo(new NotificationSettings(true, true, false));

        service.updateSettings(SUBSCRIBER, new NotificationSettings(false, true, true));

        assertThat(service.settings(SUBSCRIBER)).isEqualTo(new NotificationSettings(false, true, true));
    }

    @Test
    void 구독_맛객_새_기록_알림을_끈_구독자에게는_알리지_않는다() {
        service.updateSettings(SUBSCRIBER, new NotificationSettings(false, true, false));

        service.recordPublished(TASTER, new RecordEvent(UUID.randomUUID(), "p-003", "연남옥"));

        assertThat(service.list(SUBSCRIBER, null, KoreaTime.ZONE).items()).isEmpty();
    }

    @Test
    void 새_구독자_알림을_끄면_구독_알림을_만들지_않는다() {
        service.updateSettings(TASTER, new NotificationSettings(true, false, false));

        service.newSubscriber(TASTER, SUBSCRIBER, "구독자", UUID.randomUUID());

        // 설정을 바꾸기 전 구독(setUp)으로 생긴 알림 하나만 남습니다.
        assertThat(service.list(TASTER, null, KoreaTime.ZONE).items())
                .singleElement()
                .satisfies(item -> assertThat(item.notificationType()).isEqualTo(NotificationType.NEW_SUBSCRIBER));
    }

    @Test
    void 안내성_알림만_한꺼번에_읽음_처리하고_이동형_알림은_남긴다() {
        jdbc.update(
                """
                INSERT INTO user_notifications (recipient_account_id, notification_type, title, message, expires_at, event_key)
                VALUES (?, 'SYSTEM_NOTICE', '공지', '점검 안내입니다.', now() + INTERVAL '90 days', 'notice:1')
                """,
                TASTER);
        // 보관 기간이 지난 알림은 목록에도, 안 읽은 수에도 넣지 않습니다.
        jdbc.update(
                """
                INSERT INTO user_notifications (recipient_account_id, notification_type, title, message, expires_at, event_key)
                VALUES (?, 'SYSTEM_NOTICE', '지난 공지', '지난 안내입니다.', now() - INTERVAL '1 minute', 'notice:0')
                """,
                TASTER);
        assertThat(service.list(TASTER, null, KoreaTime.ZONE).unreadCount()).isEqualTo(2);
        assertThat(service.list(TASTER, null, KoreaTime.ZONE).items()).hasSize(2);
        // 알림함 밖에서 받는 안 읽은 수도 목록과 같은 기준입니다.
        assertThat(service.unreadCount(TASTER).unreadCount()).isEqualTo(2);

        service.markPassiveRead(TASTER);

        NotificationFeed feed = service.list(TASTER, null, KoreaTime.ZONE);
        assertThat(feed.unreadCount()).isEqualTo(1);
        assertThat(service.unreadCount(TASTER).unreadCount()).isEqualTo(1);
        assertThat(feed.items())
                .filteredOn(item -> item.readAt() == null)
                .singleElement()
                .satisfies(item -> assertThat(item.notificationType()).isEqualTo(NotificationType.NEW_SUBSCRIBER));
    }

    @Test
    void 하나_읽음은_내_알림만_처음_읽은_시각으로_남기고_모두_읽음은_남은_알림을_읽음으로_한다() {
        // setUp의 구독으로 맛객에게 새 구독자 알림이 하나 있고, 기록 알림을 하나 더합니다.
        service.recordCreated(TASTER, new RecordEvent(UUID.randomUUID(), "p-001", "연남옥"));
        UUID first =
                service.list(TASTER, null, KoreaTime.ZONE).items().getFirst().notificationId();
        assertThat(service.unreadCount(TASTER).unreadCount()).isEqualTo(2);

        // 다른 사람의 알림은 읽음으로 바꾸지 못합니다.
        service.markRead(SUBSCRIBER, first);
        assertThat(service.unreadCount(TASTER).unreadCount()).isEqualTo(2);

        service.markRead(TASTER, first);
        assertThat(service.unreadCount(TASTER).unreadCount()).isEqualTo(1);
        // 다시 눌러도 처음 읽은 시각을 지킵니다.
        jdbc.update(
                "UPDATE user_notifications SET read_at = now() - INTERVAL '1 hour' WHERE notification_id = ?", first);
        service.markRead(TASTER, first);
        assertThat(jdbc.queryForObject(
                        "SELECT read_at < now() - INTERVAL '30 minutes' FROM user_notifications WHERE notification_id = ?",
                        Boolean.class,
                        first))
                .isTrue();

        service.markAllRead(TASTER);
        assertThat(service.unreadCount(TASTER).unreadCount()).isZero();
        assertThat(service.list(TASTER, null, KoreaTime.ZONE).items())
                .hasSize(2)
                .allSatisfy(item -> assertThat(item.readAt()).isNotNull());
    }

    @Test
    void 가림이_풀렸다는_안내는_같은_키로_한_번만_만들고_알림을_꺼도_보낸다() {
        service.updateSettings(SUBSCRIBER, new NotificationSettings(false, false, false));

        service.hidingLifted(SUBSCRIBER, "hiding-lifted:1");
        service.hidingLifted(SUBSCRIBER, "hiding-lifted:1");
        service.hidingLifted(SUBSCRIBER, "hiding-lifted:2");

        // 눌러서 갈 곳이 없는 안내라 대상 종류·ID가 비어 있습니다.
        assertThat(service.list(SUBSCRIBER, null, KoreaTime.ZONE).items())
                .hasSize(2)
                .allSatisfy(item -> {
                    assertThat(item.notificationType()).isEqualTo(NotificationType.SYSTEM_NOTICE);
                    assertThat(item.title()).isEqualTo("내 프로필이 다시 보여요.");
                    assertThat(item.targetType()).isNull();
                    assertThat(item.targetId()).isNull();
                });
    }

    @Test
    void 이의_신청_답변은_신청마다_한_번만_알리고_받아들였는지에_따라_제목이_다르다() {
        UUID accepted = UUID.randomUUID();
        UUID rejected = UUID.randomUUID();

        service.appealAnswered(SUBSCRIBER, accepted, true, "광고로 보기 어려운 신고를 지웠어요.");
        service.appealAnswered(SUBSCRIBER, accepted, true, "한 번 더 보낸 답변");
        service.appealAnswered(SUBSCRIBER, rejected, false, "사진에 쿠폰이 있어 그대로 둘게요.");

        // 답변 글은 관리자가 쓴 그대로 가고, 같은 신청은 처음 보낸 답변만 남습니다.
        assertThat(service.list(SUBSCRIBER, null, KoreaTime.ZONE).items())
                .extracting(NotificationView::title, NotificationView::message)
                .containsExactlyInAnyOrder(
                        tuple("이의 신청을 받아들였어요.", "광고로 보기 어려운 신고를 지웠어요."),
                        tuple("이의 신청 결과를 알려 드려요.", "사진에 쿠폰이 있어 그대로 둘게요."));
    }

    @Test
    void 가게_제보_처리_결과는_제보한_사람마다_제보_하나에_한_번씩_알리고_누르면_그_가게로_간다() {
        UUID placeId = UUID.randomUUID();
        NotificationService.Recipient mine = new NotificationService.Recipient(SUBSCRIBER, UUID.randomUUID());
        NotificationService.Recipient others = new NotificationService.Recipient(TASTER, UUID.randomUUID());

        service.placeReportAnswered(List.of(mine, others), placeId, "연남옥", NotificationService.PlaceReportAnswer.FIXED);
        // 같은 제보를 다시 알려도 늘지 않고, 다른 제보는 따로 알립니다.
        service.placeReportAnswered(List.of(mine), placeId, "연남옥", NotificationService.PlaceReportAnswer.FIXED);
        service.placeReportAnswered(
                List.of(new NotificationService.Recipient(SUBSCRIBER, UUID.randomUUID())),
                placeId,
                "연남옥",
                NotificationService.PlaceReportAnswer.CLOSED);
        service.placeReportAnswered(
                List.of(new NotificationService.Recipient(SUBSCRIBER, UUID.randomUUID())),
                placeId,
                "연남옥",
                NotificationService.PlaceReportAnswer.KEPT);
        // 제보한 사람이 없으면 아무것도 만들지 않습니다.
        service.placeReportAnswered(List.of(), placeId, "연남옥", NotificationService.PlaceReportAnswer.FIXED);

        List<NotificationView> items =
                service.list(SUBSCRIBER, null, KoreaTime.ZONE).items();
        assertThat(items)
                .extracting(NotificationView::title, NotificationView::message)
                .containsExactlyInAnyOrder(
                        tuple("제보해 주신 정보를 반영했어요.", "연남옥 정보를 고쳤어요. 알려 주셔서 고마워요."),
                        tuple("제보해 주신 정보를 반영했어요.", "연남옥을 폐업한 가게로 표시했어요. 알려 주셔서 고마워요."),
                        tuple("제보해 주신 정보를 확인했어요.", "연남옥 정보는 지금 그대로 두기로 했어요. 알려 주셔서 고마워요."));
        assertThat(items).allSatisfy(item -> {
            assertThat(item.targetType()).isEqualTo("PLACE");
            assertThat(item.targetId()).isEqualTo(placeId.toString());
        });
        assertThat(service.list(TASTER, null, KoreaTime.ZONE).items())
                .filteredOn(item -> item.notificationType() == NotificationType.SYSTEM_NOTICE)
                .singleElement()
                .satisfies(item -> assertThat(item.message()).isEqualTo("연남옥 정보를 고쳤어요. 알려 주셔서 고마워요."));
    }

    @Test
    void 태그_제안_검토_결과는_신청한_사람마다_알리고_거절은_관리자_안내가_있으면_그_글을_보낸다() {
        NotificationService.Recipient mine = new NotificationService.Recipient(SUBSCRIBER, UUID.randomUUID());
        NotificationService.Recipient others = new NotificationService.Recipient(TASTER, UUID.randomUUID());

        service.tagRequestAnswered(List.of(mine, others), "혼밥", true, null);
        service.tagRequestAnswered(List.of(mine), "혼밥", true, null);
        service.tagRequestAnswered(
                List.of(new NotificationService.Recipient(SUBSCRIBER, UUID.randomUUID())), "야장", false, null);
        service.tagRequestAnswered(
                List.of(new NotificationService.Recipient(SUBSCRIBER, UUID.randomUUID())),
                "노포",
                false,
                "이미 비슷한 태그가 있어요.");

        assertThat(service.list(SUBSCRIBER, null, KoreaTime.ZONE).items())
                .extracting(NotificationView::title, NotificationView::message)
                .containsExactlyInAnyOrder(
                        tuple("제안한 태그가 추가됐어요.", "이제 '혼밥' 태그를 고를 수 있어요."),
                        tuple("제안한 태그를 넣지 않기로 했어요.", "'야장'은 이번에는 넣지 않기로 했어요. 제안해 주셔서 고마워요."),
                        tuple("제안한 태그를 넣지 않기로 했어요.", "이미 비슷한 태그가 있어요."));
        assertThat(service.list(TASTER, null, KoreaTime.ZONE).items())
                .filteredOn(item -> item.notificationType() == NotificationType.SYSTEM_NOTICE)
                .singleElement()
                .satisfies(item -> assertThat(item.title()).isEqualTo("제안한 태그가 추가됐어요."));
    }

    @Test
    void 매일_정리는_보관_기간이_지난_알림만_지운다() {
        service.recordCreated(TASTER, new RecordEvent(UUID.randomUUID(), "p-001", "연남옥"));
        UUID expired =
                service.list(TASTER, null, KoreaTime.ZONE).items().getFirst().notificationId();
        jdbc.update(
                "UPDATE user_notifications SET expires_at = now() - INTERVAL '1 minute' WHERE notification_id = ?",
                expired);

        service.deleteExpired();

        assertThat(jdbc.queryForList(
                        "SELECT notification_id FROM user_notifications WHERE recipient_account_id = ?",
                        UUID.class,
                        TASTER))
                .hasSize(1)
                .doesNotContain(expired);
    }

    @Test
    void 알림함은_20개씩_최근_것부터_나눠_주고_전체_수와_날마다_수는_묶음과_상관없이_준다() {
        truncate("user_notifications");
        // 같은 시각 알림 둘씩(ID로 가름) 45개: 서울 기준 오늘 30개, 어제 10개, 10일 전 5개입니다. 자정 근처에 돌아도 날짜가
        // 바뀌지 않게 서울 오늘 정오를 기준으로 둡니다.
        for (int index = 0; index < 45; index++) {
            String ago = index < 30 ? (index / 2) + " minutes" : index < 40 ? "1 day" : "10 days";
            jdbc.update(
                    """
                    INSERT INTO user_notifications (recipient_account_id, notification_type, title, message, event_key,
                                                    expires_at, created_at, read_at)
                    VALUES (?, 'SYSTEM_NOTICE', '공지', '안내입니다.', ?, now() + INTERVAL '90 days',
                            (date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') + INTERVAL '12 hours' - ?::interval)
                                AT TIME ZONE 'Asia/Seoul',
                            CASE WHEN ? THEN now() END)
                    """,
                    TASTER,
                    "notice:" + index,
                    ago,
                    index % 3 == 0);
        }

        NotificationFeed first = service.list(TASTER, null, KoreaTime.ZONE);
        NotificationFeed second = service.list(TASTER, first.nextCursor(), KoreaTime.ZONE);
        NotificationFeed last = service.list(TASTER, second.nextCursor(), KoreaTime.ZONE);

        assertThat(first.items()).hasSize(20);
        assertThat(second.items()).hasSize(20);
        assertThat(last.items()).hasSize(5);
        assertThat(last.nextCursor()).isNull();
        List<NotificationView> all = new ArrayList<>(first.items());
        all.addAll(second.items());
        all.addAll(last.items());
        // 겹치거나 빠진 알림 없이 최근 것부터(같은 시각이면 ID 큰 것부터) 이어집니다.
        assertThat(all)
                .extracting(NotificationView::notificationId)
                .doesNotHaveDuplicates()
                .hasSize(45);
        assertThat(all)
                .isSortedAccordingTo(Comparator.comparing(NotificationView::createdAt)
                        .thenComparing(item -> item.notificationId().toString())
                        .reversed());
        // 수는 어느 묶음이든 전체 기준입니다(안 읽은 것은 3으로 나눠떨어지지 않는 30개).
        for (NotificationFeed feed : List.of(first, second, last)) {
            assertThat(feed.totalCount()).isEqualTo(45);
            assertThat(feed.unreadCount()).isEqualTo(30);
            assertThat(feed.dayCounts()).extracting(DayCount::count).containsExactly(30, 10, 5);
        }
        // 날짜는 받은 시간대로 나눕니다.
        LocalDate today = LocalDate.now(KoreaTime.ZONE);
        assertThat(first.dayCounts())
                .extracting(DayCount::day)
                .containsExactly(today, today.minusDays(1), today.minusDays(10));
    }

    @Test
    void 알림함_위치나_시간대가_틀리면_막는다() {
        assertThat(catchThrowable(() -> service.list(TASTER, "not-a-cursor", KoreaTime.ZONE)))
                .isInstanceOf(ResponseStatusException.class);
        assertThat(RequestZones.zoneOf(null)).isEqualTo(KoreaTime.ZONE);
        assertThat(RequestZones.zoneOf("Europe/Paris").getId()).isEqualTo("Europe/Paris");
        assertThat(catchThrowable(() -> RequestZones.zoneOf("+09:00"))).isInstanceOf(ResponseStatusException.class);
    }
}
