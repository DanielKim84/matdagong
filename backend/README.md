# 백엔드

맛다공 API는 `matdagong-api` 하나로 실행합니다(포트 4845). 장소·커뮤니티는 그 안에서 도는 기능 모듈입니다.

| Gradle 모듈           | 하는 일                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 실행 jar |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `matdagong-api`       | 서버 시작점(`kr.matdagong.MatdagongApplication`), 보안(`SecurityConfig`), 오류 응답(`ApiExceptionHandler`), 로그인 중인 토큰 확인(`ActiveLoginFilter`), 공개 API 요청 수 제한(`PublicApiRateLimitFilter`), 앱 사용 기록(`UserActivityFilter`), 탈퇴(`WithdrawalController`), 약관(`PolicyController`), 다공 관리자 API(`api.admin`), 설정(`application.yml`)                                                                                                                                                                  | 예       |
| `matdagong-place`     | 장소 모듈 — 맛집·기록·하트·다녀온 곳·별로였던 곳·빠른 저장·최근 본 곳·제보, 관리자 처리(기록·메뉴 사진 가리기, 가게 제보), 장소 DB                                                                                                                                                                                                                                                                                                                                                                                            | 아니요   |
| `matdagong-community` | 커뮤니티 모듈 — 프로필·취향·맛객 목록·구독·알림·태그 제안·맛객 신고·이의 신청, 운영 설정·약관·구독 상품, 관리자 처리(프로필 사진 가리기, 신고·이의 신청·태그 요청·태그 사전, 사용자 관리), 앱 사용 기록, 커뮤니티 DB                                                                                                                                                                                                                                                                                                          | 아니요   |
| `matdagong-common`    | 공통 코드 — 로그인 계정 읽기(`AuthenticatedAccount`)·공통 오류(`ApiErrors`)·RestClient 생성·이미지 형식 검사·JDBC 도우미·글자 다듬기·한국 시간대(`KoreaTime`)·취향 태그 분류, 운영 설정 열쇠(`OperationSetting`)·잠깐 담아 두는 값(`CachedValue`)·관리자 처리 공통(`moderation`), 화면과 함께 지키는 고정 규칙(`AppRules`, 빌드 때 `shared/app-rules.json`으로 만듦), 두 모듈이 서로 묻는 인터페이스(`module` 패키지). 토큰 검증·ProblemDetail 오류 응답은 `matdagong-api`(`SecurityConfig`·`ApiExceptionHandler`)에 있습니다 | 아니요   |

- **모듈 경계**: 장소·커뮤니티 모듈은 서로의 코드를 직접 부르지 않습니다(Gradle 의존도 없음). 장소 모듈이 맛객 정보를 물을 때는 `TasterDirectory`(커뮤니티가 구현), 커뮤니티 모듈이 기록 정보를 물을 때는 `PlaceDirectory`(장소가 구현)를 씁니다. 장소 모듈이 태그 사전·운영 설정을 읽을 때는 `TasteTagDirectory`·`OperationSettings`(커뮤니티가 구현)를 씁니다. 두 모듈에 걸친 것(탈퇴처럼 둘 다 지워야 하는 것)만 `matdagong-api`에 둡니다.
- **로그인 확인**: `ActiveLoginFilter`가 `/api/v1/**` 요청마다(공개 API `/api/v1/public/**` 제외) 그 토큰이 아직 로그인 중인지 공통 인증 서버에 물어(토큰별 30초 기억), 다른 기기 로그인·로그아웃·탈퇴로 끝난 토큰을 401로 막습니다. 토큰 서명은 `SecurityConfig`가 확인합니다.
- **관리자 API**: `/api/v1/admin/**`(`api.admin`)는 다공 관리자 서버(`dagong-admin`)가 부릅니다. `SecurityConfig.adminApiSecurity`가 관리자 화면 client(`dagong-admin-web`)에 발급되고 `roles`에 `ADMIN`이 있는 토큰만 받고, `ActiveLoginFilter`가 공통 인증 서버의 `/api/v1/admin/session`으로 아직 로그인 중인지 묻습니다. 누가 언제 무엇을 처리했는지는 처리한 일과 함께 각 모듈 DB에 남깁니다. 목록은 `AdminPage`(20줄)로, 사진은 `AdminPhotoController`가 40장씩 나눠 줍니다. 사용자 관리·현황은 `AdminUserController`입니다([사용자 관리](../docs/api-boundaries.md#사용자-관리)).
- **앱 사용 기록**: `UserActivityFilter`가 로그인한 앱 요청이 잘 끝나면 그 맛객이 앱을 썼다고 남깁니다(`UserActivityRecorder`, 한 사람당 1분에 한 번만 DB에 씀). 관리자 사용자 현황·사용자 관리의 "마지막 사용"에 씁니다.
- **로그인 없이 보기**: 공유 링크로 연 맛집 상세·맛객 프로필이 읽는 `GET /api/v1/public/**`(장소 `PublicPlaceController`, 커뮤니티 `PublicTasterController`)와 누구에게나 같은 공통 정보(태그 사전, 안내 문장 `app-settings`, 구독 상품, 약관)만 토큰 없이 엽니다. `SecurityConfig.publicApiSecurity`가 GET만 열고 토큰은 읽지 않으며, 공개 기록만 돌려줍니다. `PublicApiRateLimitFilter`가 접속 IP마다 1분 60번(`dagong.public-api.rate-limit`)을 넘으면 429로 막습니다. 공통 정보는 세지 않습니다(로그인한 앱도 앱을 열 때 받으므로, 세면 같은 IP 사용자들이 함께 막힘). 프록시 뒤에 배포하면 `X-Forwarded-For`를 믿을지 정해야 합니다(지금은 믿지 않음). 규칙은 [로그인 없이 보기](../docs/api-boundaries.md#로그인-없이-보기)에 있습니다.
- **요청 크기**: 사진 올리기(multipart, 프로필·배경)는 `spring.servlet.multipart` 55MB, 장소 API(`/api/v1/places/**`, base64 사진이 담긴 기록 JSON)는 `RequestSizeLimitFilter` 30MB까지 받습니다.
- 2026-11-25 이전에는 게이트웨이·커뮤니티·장소 서버 세 개(옛 포트 5843·5844·5845)였습니다. 두 서비스가 늘 서로를 불러 장애 격리의 의미가 없어 한 서버로 합쳤고, 서비스 사이 HTTP 호출(`/internal/v1/hidden-tasters`, 신뢰 재료 `/api/v1/places/trust-stats` 등)은 모듈 인터페이스 호출로 바뀌었습니다.

```text
관리자 서버 :4842 ─/api/v1/admin/**─→ matdagong-api   (사진 가리기·신고·이의 신청·태그·가게 제보·운영 설정·사용자 관리·사용자 현황)
브라우저 ─/api/v1/**, /media/**─→ matdagong-api :4845
                                  ├─ 장소 모듈  (/api/v1/places/**, /api/v1/public/places/**, /media/place-record-photos/**, /media/place-menu-photos/**) → 장소 DB
                                  ├─ 커뮤니티 모듈 (/api/v1/{users,tasters,taste-tags/requests,subscriptions,notifications}/**, /api/v1/public/{taste-tags,tasters,app-settings,subscription-plans}, /media/profiles/**) → 커뮤니티 DB
                                  ├─ 약관 /api/v1/public/policies/** (matdagong-api, 데이터는 커뮤니티 DB)
                                  └─ 탈퇴 DELETE /api/v1/users/me → 장소 데이터 → 커뮤니티 데이터 순서로 지움

장소 모듈 ──TasterDirectory──→ 커뮤니티 모듈   (기록 작성자 프로필, 신고로 가려진 맛객, 보는 사람의 피하고 싶은 조건)
장소 모듈 ──RecordNotifier───→ 커뮤니티 모듈   (기록 저장 뒤 등록 완료·새 기록 알림, 메뉴·가격 제보 알림)
장소 모듈 ──TasteTagDirectory·OperationSettings──→ 커뮤니티 모듈   (태그 사전·분류별 고를 수, 운영 설정)
커뮤니티 모듈 ──PlaceDirectory──→ 장소 모듈     (신고한 장소의 공개 기록 확인, 맛객 신뢰 재료)
matdagong-api(관리자 가게 제보 처리) ──NotificationService──→ 커뮤니티 모듈   (제보한 사람에게 처리 알림, 폐업·이전이면 그 가게를 기록한 맛객에게도 알림)
```

호출마다 하는 일은 [도메인 및 API 경계](../docs/api-boundaries.md#현재-흐름)에 있습니다. 작성자 프로필·신고 장소 확인처럼 쓰기 전에 필요한 다른 모듈 값은 컨트롤러에서 먼저 읽습니다. 가린 맛객·피하고 싶은 조건·태그 사전·운영 설정은 장소 서비스 안(장소 DB 트랜잭션 안)에서 바로 읽습니다.

## 데이터베이스

- 장소 모듈은 장소 DB(`PLACE_DB_*`), 커뮤니티 모듈은 커뮤니티 DB(`COMMUNITY_DB_*`)를 따로 씁니다. 다른 모듈 DB의 테이블은 직접 조회하지 않고 모듈 인터페이스로 묻습니다. 개발 PC는 루트 `.env`에 설정한 공유 Neon DB를 사용합니다([개발 환경 설정](../docs/home-development-setup.md)).
- DB가 둘이라 Spring Boot의 단일 DB 자동 설정은 끄고(`application.yml`), 모듈마다 연결·트랜잭션·Flyway를 직접 만듭니다(`PlaceDatabaseConfig`·`CommunityDatabaseConfig`). 모듈 코드는 `@PlaceDatabase`·`@CommunityDatabase`가 붙은 `JdbcTemplate`만 주입받고, 트랜잭션도 `@Transactional(transactionManager = PlaceDatabase.TRANSACTIONS)`처럼 자기 DB 것을 엽니다.
- 사용자의 공통 로그인 ID와 계정 상태는 `dagong-auth`가 소유하고, 맛다공은 공통 계정 UUID를 값으로만 저장합니다(인증 DB와 외래 키 없음).
- 스키마는 Flyway SQL이 관리합니다: 장소 `backend/matdagong-place/src/main/resources/db/migration/place`, 커뮤니티 `backend/matdagong-community/src/main/resources/db/migration/community`. 한 서버에서 두 폴더가 섞이지 않게 나눠 두었습니다. 2026-12-16 운영 전에 그동안의 마이그레이션(장소 V1~V34, 커뮤니티 V1~V59)을 모듈마다 `V1__initial_*_schema.sql` 하나로 합쳤고(옛 구조와 같은지 테스트 DB에서 비교함), 개발 DB는 데이터를 그대로 두고 적용 기록만 V1로 바꿨습니다. 새 파일 번호 규칙은 [코딩 스타일 · Flyway](../docs/coding-style.md#5-java-backend)에 있고, 어느 변경이 어느 파일인지는 이 목록 한 곳에만 번호로 적습니다.
  - 장소: 관리자 기능(사진 가림·가게 제보, `V1_1`·`V1_2`), 정보 제보 넓히기(이전·메뉴·가격 이유, 어느 기록의 메뉴인지 `record_id`, 맛객에게 전달함 FORWARDED, `V1_3`), 메뉴·가격 제보를 맛객이 기록을 고친 뒤 다시 받기(`record_edited_at`)·매장 이용 조건 이름 색인·설명 정리(`V1_4`), 맛객 신뢰 재료를 맛집마다 미리 계산해 두는 `taster_trust_places`(`V1_5`), 발견 서버 나눠 받기의 프로필 취향 태그 복사본 `taster_profile_tags`·검색 trigram 색인(`V1_6`), 내 기록 목록을 계정·기록한 때 순으로 나눠 읽는 색인(`V1_7`, 내 장소 목록 서버 나눠 받기), 피드 스토리에서 본 기록 `story_seen_records`(`V1_8`), 관리자 "새 사진"을 색인으로 찾는 사진·메뉴 사진의 보이기 시작한 시각 `shown_at`·`photo_shown_at`(`V1_9`), 출시 전 정리(`V1_10`: 쓰지 않던 칼럼 `story_seen_records.seen_dt`·`taster_trust_places.upd_dt`와 색인 둘 지우기, 기록 태그 이름 색인 더하기, 가린 사진 색인 방향 맞추기, 설명 고치기), 최근 본 곳 보관 기준을 운영 설정으로 옮기며 설명 고치기(`V1_11`).
  - 커뮤니티: 관리자 기능(사진 가림·맛객 신고·이의 신청·태그 요청, `V1_1`~`V1_3`), 매장 이용 하나만 고르기(`V1_4`), 운영 설정·구독 상품·약관(`V2`), 태그 분류 순서(`V2_1`), 사용자 관리의 계정 막기·앱 사용 기록(`V2_2`), 구독 회차의 쓰지 않던 결제 대기·실패 상태 빼기·사용자 목록 색인·설명 정리(`V2_3`), 알림함·구독자 목록 나눠 받기 색인(`V2_4`), 맛객 탭 서버 나눠 받기의 맛객별 공개 기록 수 `taster_record_stats`와 맛객 신뢰 기준 운영 설정(`V2_5`), 구독 만료를 예약 작업으로 옮기며 구독·회차 상태 설명 고치기(`V2_6`), 내가 구독한 맛객 목록 나눠 받기 색인(`V2_7`), 구독 만료 예약 작업을 1시간마다로 줄이며 상태 설명 고치기(`V2_8`), 맛객 차단 `taster_blocks`(`V2_9`), 출시 전 정리(`V2_10`: 배경 사진 가림·이의 신청 처리 끝 색인 방향 맞추기, `taster_moderations`·`admin_action_logs` 설명 고치기), 코드에 있던 운영 기준(불법·음란 사진 확인 인원·맛객 분야 비율·최근 본 곳과 앱 사용 기록 보관·사용자 현황 기준)을 운영 설정으로 옮기기(`V2_11`).
- 테이블별 역할은 [커뮤니티 DB의 주요 테이블](../docs/api-boundaries.md#커뮤니티-db의-주요-테이블), [장소 DB의 주요 테이블](../docs/api-boundaries.md#장소-db의-주요-테이블)에 한 곳으로 모아 둡니다.
- 화면 개발용 더미 계정·샘플 장소는 V1로 합치기 전에 모두 지웠고 시드 SQL도 두지 않습니다. 시험용 데이터가 필요하면 실제 사용자처럼 기존 테이블에 넣습니다.
- 포인트 테이블은 없습니다(V1로 합치기 전에 지움, [포인트 원장 기준](../docs/point-security.md)).

## 모듈이 제공하는 것

- **장소 모듈**: 인증된 검색·상세, 내 기록(작성·수정·공개 범위·지우기), 하트(가볼 곳)·다녀온 곳·별로였던 곳, 최근 본 장소, 빠른 저장, 가볼 곳 저장(카카오 가게), 가게 정보 제보, 관리자 처리(기록·메뉴 사진 가리기, 제보 처리), 탈퇴 때 장소 데이터 삭제, 커뮤니티 모듈에 주는 본인 기록·경험 신뢰 재료(`PlaceDirectoryAdapter`).
  - 기록 사진은 data URL로 받아 DB에 저장하고, 응답에는 사진 주소만 담습니다. 사진 주소는 공개·나만 보기 기록 모두 무작위 ID의 고정 주소(`PlaceMediaUrls`)입니다.
- **커뮤니티 모듈**: 프로필·이미지·취향·맛객 목록·구독·알림·태그 제안·맛객 신고·이의 신청, 운영 설정·구독 상품·약관(관리자가 고치고 앱은 공개 API로 읽음), 관리자 처리, 탈퇴 때 커뮤니티 데이터 삭제, 장소 모듈에 주는 작성자 프로필·가려진 맛객·피하고 싶은 조건(`TasterDirectoryAdapter`), 태그 사전·분류별 고를 수(`TasteTagDirectoryAdapter`), 운영 설정(`OperationSettingsStore`), 장소 모듈이 알리는 기록 소식으로 알림 만들기(`RecordNotifierAdapter`).

**구독**: 무료 1명 + 유료(정식 결제 전 0원, 자동 연장·해지 예약)입니다. 규칙·API·구현 상태는 [유료 구독·결제 기준](../docs/subscription-payment.md)에 한 곳으로 모아 둡니다.

**태그 추가 요청**: `taste_tag_requests`에 저장합니다.

- `POST /api/v1/taste-tags/requests`는 태그명·분류·사유를 받고, `GET /api/v1/taste-tags/requests/mine?type=TAG|PLACE_INFO`는 본인의 그 종류 제안 최근 20건을 돌려줍니다.
- 같은 사용자의 같은 태그 검토 대기 요청과 이미 목록에 있는 태그는 다시 받지 않습니다.
- 요청은 `PENDING`으로 시작하고 검토 결과·검토자·처리일을 보관합니다. 같은 이름의 요청은 묶어서 다공 관리자 "태그 요청"에서 승인·거절하고, 승인하면 태그 사전에 들어갑니다(`TagRequestModeration`).

## 패키지

```text
kr.matdagong.MatdagongApplication  # (matdagong-api) 서버 시작점
kr.matdagong.api/               # (matdagong-api) 보안, 오류 응답, 로그인 확인(ActiveLoginFilter), 공개 API 요청 수 제한(PublicApiRateLimitFilter), 앱 사용 기록(UserActivityFilter), 탈퇴, 약관(PolicyController)
└─ admin/           # 다공 관리자 API: 사진·맛객 신고·이의 신청·태그 요청·태그 사전·가게 제보·운영 설정·사용자 관리·사용자 현황(AdminUserController)·처리할 것 수(AdminSummaryController, 각 목록의 countOpen을 그대로 씀)

kr.matdagong.common/               # (matdagong-common) 공통 코드
├─ module/          # 두 모듈이 주고받는 인터페이스: TasterDirectory·RecordNotifier·TasteTagDirectory·OperationSettings(커뮤니티가 구현), PlaceDirectory(장소가 구현)
├─ rules/           # (빌드 때 생성) AppRules — 저장소 루트 shared/app-rules.json의 고정 규칙(화면 models/appRules.ts와 같은 값)
├─ setting/         # 운영 설정 열쇠(OperationSetting)
├─ cache/           # 잠깐 담아 두는 값(CachedValue, 1분, 관리자가 고치면 비움)
├─ moderation/      # 관리자 처리 공통: 사진 가리기, 처리 기록, 목록 이어 읽기 위치(ListCursor), 한 묶음 자르기(ListSlice)
├─ security/        # access token subject에서 계정 ID 꺼내기(AuthenticatedAccount)
├─ web/             # 공통 오류 문구(ApiErrors)
├─ http/            # 시간 제한을 둔 RestClient 생성(인증 서버·카카오 호출)
├─ media/           # 이미지 머리 바이트 검사(ImageFiles), 사진 응답(ImageResponses: 1시간 캐시·ETag·가려진 사진)
├─ jdbc/            # timestamptz 읽기(JdbcTimes), 배열 칼럼 읽기(JdbcArrays), LIKE 검색어 이스케이프(LikePatterns), SQL 조각과 인자 묶음(Sql)
├─ time/            # 한국 시간대(KoreaTime: 새벽 정리 @Scheduled·SQL의 한국 날짜), 요청한 기기 시간대(RequestZones), 날마다 수(DayCount)
├─ trust/           # 취향 %·신뢰 % 공식 SQL 조각(TrustFormula)
├─ text/            # 글자 다듬기(Texts)
└─ tag/             # 취향 태그 분류 코드(CUISINE·TASTE·CAFE·TRAVEL·MOOD·OCCASION·VISIT). 순서·고를 수는 커뮤니티 DB taste_tag_groups
                    # testFixtures: EmbeddedPostgresTestSupport(DB 통합 테스트 지원), SchemaDocumentation

kr.matdagong.community/            # (matdagong-community)
├─ CommunityDatabase(Config)  # 커뮤니티 DB 연결·트랜잭션·Flyway
├─ TasterDirectoryAdapter     # 장소 모듈에 주는 맛객 정보
├─ RecordNotifierAdapter      # 장소 모듈이 알리는 기록 소식을 알림으로 만듦
├─ profile/         # 내 프로필·프로필 사진·배경 갤러리, 탈퇴 때 커뮤니티 데이터 지우기(WithdrawalService), 프로필 취향 태그를 장소 DB에 복사(ProfileTagSync)
├─ TasteTagDirectoryAdapter   # 장소 모듈에 주는 태그 사전·분류별 고를 수
├─ admin/           # 관리자 처리: 프로필 사진 가리기, 맛객 신고·이의 신청, 태그 요청·태그 사전(TasteTagDictionary), 사용자 관리·현황(UserAdministration)
├─ activity/        # 앱 사용 기록(UserActivityRecorder: 사용자 관리 "마지막 사용"·사용자 현황, 날짜별 기록 90일 보관)
├─ setting/         # 운영 설정 저장소(OperationSettingsStore), 앱이 읽는 안내 문장(AppSettingsController)
├─ policy/          # 약관 판(이용약관·개인정보 처리방침)
├─ tastetag/        # 취향 태그 목록, 분류별 고를 수(TagGroupLimits), 태그 추가 제안, 태그 이름 정리·있는 이름 확인(TasteTagNames)
├─ taster/          # 맛객 탭 둘러보기·보이는 맛객·프로필 한 명(TasterController), 취향 %·신뢰·분야·정렬을 내는 목록 SQL(TasterQuery), 로그인 없이 보는 맛객(PublicTasterController)
├─ subscription/    # 구독 API·이용 기간·회차·해지 예약 처리, 끝난 회차 정리·자동 연장(1시간마다 예약 작업 expireEndedSubscriptions), "지금 이용 중" SQL 조건(SubscriptionQueries), 구독 상품(SubscriptionPlanCatalog)
├─ notification/    # 알림함·알림 설정 API, 맛집 등록·새 기록·메뉴·가격 제보 알림 만들기(RecordNotifierAdapter가 부름), 보관 기간 지난 알림 지우기(매일 새벽 deleteExpired 한 곳)
├─ report/          # 맛객 신고, 신고 기준(ReportThresholds, 운영 설정), 가린 맛객 목록, 이의 신청(TasterAppealService)
└─ block/           # 맛객 차단·차단 풀기·차단한 맛객 목록(TasterBlockService)

kr.matdagong.place/                # (matdagong-place)
├─ PlaceDatabase(Config)      # 장소 DB 연결·트랜잭션·Flyway
├─ PlaceDirectoryAdapter      # 커뮤니티 모듈에 주는 본인 기록·경험 신뢰 재료
├─ admin/           # 관리자 처리: 기록·메뉴 사진 가리기, 가게 제보 처리
├─ catalog/         # 발견 목록·지도 핀(PlaceDiscoverService), 상세 응답 조립(PlaceViewLoader), 목록 한 줄 응답 조립(PlaceSummaryLoader), 피드·스토리·맛객 추천 맛집·맛객 맛집 지도 핀(PlaceBrowseService), 지도 핀을 배율에 맞춰 핀·묶음으로 나누기(MapPinGrid), 로그인 없이 보는 공개 상세·추천 맛집(PublicPlaceController)
├─ mine/            # 내 장소 갈래·목록·수·ID 묶음·내 지도 핀·기록 달력·카카오 가게 찾기(MyPlaceController·MyPlaceService)
├─ record/          # 맛집 기록 저장·수정·지우기·공개 범위(하트한 곳을 기록하면 하트를 지움)
├─ draft/           # 빠른 저장(나중에 이어 쓸 장소)
├─ like/            # 하트(가볼 곳), 별로였던 곳(방문 근거 확인)
├─ visit/           # 다녀온 곳(빠른 저장·기록한 적 있는 곳)
├─ wish/            # 카카오 가게를 가볼 곳으로 저장
├─ trust/           # 경험 신뢰 재료(인정·엇갈림·태그 일치)를 맛집마다 미리 계산해 두고 바뀐 맛집만 다시 계산(TasteTrustService), 대표 맛객 순서·취향 % SQL(TasterAffinity), 프로필 취향 태그 복사본(TasterProfileTags)
├─ location/        # 기기 위치가 가게 1km 안인지 확인(NearbyPlaceGuard)
├─ recent/          # 최근 본 장소(15일·30곳)
├─ report/          # 가게 정보 제보
├─ account/         # 탈퇴 때 내 장소 데이터 지우기(AccountDataService)
├─ media/           # 기록·메뉴 사진 응답·주소(PlaceMediaUrls), 사진 해석
├─ kakao/           # 카카오 Local API 가게 정보 확인, 가게를 담아 오는 요청의 공통 칸(SubmittedPlaceRequest)
├─ profile/         # 작성자 프로필 확인(AuthorProfiles), 가린 맛객 ID(HiddenTasters), 피하고 싶은 조건으로 뺄 장소(AvoidedPlaces, 운영 설정 기준, SQL 안 NOT EXISTS 조각), 맛객별 공개 기록 수 적기·세기(TasterRecordCounts) — 맛객 정보는 TasterDirectory로 읽음
└─ security/        # 장소 API 요청 본문 크기 제한(RequestSizeLimitFilter)
```

기능 패키지 안의 Controller·Service·`XxxModels` 역할과 오류 응답 규칙은 [코딩 스타일 · Java](../docs/coding-style.md#5-java-backend)를 따릅니다. `@RestControllerAdvice`는 서버에 하나(`ApiExceptionHandler`)이고, `@Valid` 실패는 record 애너테이션의 `message`를, 없으면 공통 안내를 씁니다.

## 테스트

저장소 루트에서 `.\gradlew.bat test`로 실행합니다. DB 테스트(`*IntegrationTest`)는 `matdagong-common`의 `EmbeddedPostgresTestSupport`를 상속해 테스트 클래스마다 빈 DB에 그 모듈의 Flyway 스키마(`classpath:db/migration` 아래, 모듈마다 자기 폴더만 있음)를 적용한 뒤, 테스트마다 쓰는 테이블을 TRUNCATE합니다. 빈 DB는 두 가지입니다.

- **embedded PostgreSQL**(GitHub Actions, 루트 `.env`가 없는 PC, `-PembeddedDb`): 테스트 클래스마다 새로 띄웁니다. Docker나 개발 DB는 필요 없습니다.
- **Neon 테스트 전용 DB `matdagong_test`**(루트 `.env`에 `PLACE_DB_*`가 있으면): 회사 PC는 UAC가 꺼져 모든 프로그램이 관리자 권한으로 돌고 PostgreSQL은 그것을 거부하므로(권한을 낮춘 재실행도 그룹 정책이 막음) 이 방식을 씁니다(2026-12-15). 루트 `build.gradle`이 `PLACE_DB_URL`의 DB 이름만 `matdagong_test`로 바꿔 넘기며(같은 서버·계정, 개발 DB는 건드리지 않음), 모듈마다 스키마(`test_place`·`test_community`)를 씁니다. 마이그레이션이 30초쯤 걸려 테스트 실행마다 한 번만 스키마를 새로 만들고, 마이그레이션이 넣은 기본 데이터는 `스키마_seed`에 복사해 두었다가 테스트 클래스마다 모든 테이블을 비운 뒤 되돌립니다. 전체 테스트는 3분쯤 걸립니다. `matdagong_test` DB가 없으면 Neon 콘솔이나 `CREATE DATABASE matdagong_test`로 만듭니다. DB가 필요 없는 단위 테스트는 `*Test`이고, 다른 모듈 대신 정해 둔 값을 돌려주는 모듈 인터페이스 구현을 넣어 시험합니다(`TestHiddenTasters` 등).
