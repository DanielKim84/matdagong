# 모듈과 데이터 경계

브라우저는 맛다공 서버(`matdagong-api`, 4845) 하나를 호출합니다. 서버 안의 장소·커뮤니티 모듈은 각자 자기 DB만 읽고 쓰고, 계정 연결은 공통 계정 UUID로 하며 DB에 걸친 외래 키는 만들지 않습니다. 다른 모듈의 데이터가 필요하면 DB가 아니라 모듈 인터페이스(`matdagong-common` `module` 패키지의 `TasterDirectory`·`PlaceDirectory`·`RecordNotifier`·`TasteTagDirectory`·`OperationSettings` 다섯 개)로 주고받습니다.

| 도메인                | 모듈(서버)                         | 데이터 책임                                                                                                                |
| --------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 공통 계정·소셜 로그인 | `dagong-auth`                      | 공통 사용자 ID, 소셜 계정 연결, 차단·탈퇴 상태                                                                             |
| 맛객·커뮤니티         | `matdagong-community`              | 서비스 프로필·취향·배경 사진, 구독·구독 회차 이력, 태그 사전·제안, 알림함·알림 설정, 맛객 신고·이의 신청, 운영 설정·구독 상품·약관, 관리자 처리 기록 |
| 장소·지도             | `matdagong-place`                  | 가게 기본정보, 맛객별 기록·메뉴·사진, 하트(가볼 곳)·다녀온 곳·별로였던 곳, 최근 본 장소, 빠른 저장, 가게 정보 제보         |
| API 서버              | `matdagong-api`                    | 두 모듈을 한 서버로 실행, 로그인 중인 토큰인지 확인(`ActiveLoginFilter`), 두 모듈에 걸친 탈퇴·약관(`PolicyController`), 다공 관리자 API(`api.admin`), 공개 API 요청 수 제한. 자기 데이터는 저장하지 않음 |
| 포인트                | (없음, 추후 다공 공통 포인트 서버) | 적립·사용 원장. 맛다공·여다공이 함께 쓰도록 따로 만듦([포인트 원장 기준](point-security.md))                               |

## 현재 흐름

공통 로그인은 `dagong-auth`가 처리합니다. 맛다공은 로그인 토큰의 공통 계정 UUID로 커뮤니티 API를 호출해 프로필·취향·구독 상태를 읽고, 지도와 장소 정보는 같은 서버의 장소 API에서 가져옵니다. 장소 기록·하트·다녀온 곳·별로였던 곳·최근 본 장소는 계정별로 장소 DB에 저장되어 기기 간에 공유됩니다(화면은 이 값들을 브라우저에 따로 두지 않습니다).

모듈끼리 묻고 알리는 것은 여덟 가지이고, 모두 같은 서버 안의 함수 호출입니다(예전 서비스 간 HTTP 호출 대신).

- 장소 → 커뮤니티 `TasterDirectory.authorProfile`: 기록을 저장할 때 로그인한 계정의 작성자 닉네임과 신고로 가려졌는지(`hiddenByReports`)를 읽습니다(`AuthorProfiles`). 요청 본문의 작성자 정보는 받지 않고, 작성자 캐릭터·사진은 화면이 커뮤니티 프로필에서 채웁니다.
- 장소 → 커뮤니티 `RecordNotifier`: 기록을 저장한 뒤(장소 DB 트랜잭션이 끝난 뒤, `PlaceRecordController`) 알립니다. 새 기록이면 본인에게 등록 완료 알림(`recordCreated`), 기록이 처음 공개되면(공개로 새로 남김 · 나만 보기에서 공개로 바꿈) 구독자에게 새 기록 알림(`recordPublished`)을 만듭니다. 처음 공개인지는 `restaurant_records.first_published_at`으로 정해 기록마다 한 번만 알리고, 글·사진만 고치거나 다시 공개해도 또 알리지 않습니다. 알림을 만들지 못해도 기록 저장은 성공입니다. 화면은 알림을 따로 만들지 않습니다.
- 커뮤니티 → 장소 `PlaceDirectory.ownRecord`: 신고할 때 고른 장소에 그 맛객의 공개 기록이 있는지 확인합니다(`TasterReportController`).
- 커뮤니티 → 장소 `PlaceDirectory.trustStats`: 맛객 목록을 만들 때 같은 맛집 경험 신뢰 재료(인정·엇갈림·태그 일치)를 읽습니다. 장소 DB를 읽지 못하면 신뢰는 비워 두고 목록은 취향 %만으로 보여 줍니다. 화면은 `GET /tasters`의 `trustScore`·`trustLevel`만 읽습니다.
- 장소 → 커뮤니티 `TasteTagDirectory.tags`·`recordMax`: 기록을 저장할 때 태그 이름으로 분류를 찾고, 사전에 없는 이름과 분류마다 정한 수를 넘는 것을 거릅니다(`PlaceRecordContentWriter`).
- 장소 → 커뮤니티 `OperationSettings`: 피하고 싶은 조건으로 장소를 빼는 기준(인원·비율)을 운영 설정에서 읽습니다(`AvoidedPlaces`).
- 장소 → 커뮤니티 `TasterDirectory.hiddenTasters`: 장소를 보여 줄 때마다 신고로 가린 맛객 목록을 읽습니다(아래 [신고로 가린 맛객](#커뮤니티-db의-주요-테이블) 설명).
- 장소 → 커뮤니티 `TasterDirectory.excludedConditions`: 발견 지도·피드·스토리·맛객 프로필 목록을 보낼 때 조회하는 사람의 피하고 싶은 조건을 읽어, 공개 기록을 남긴 맛객이 운영 설정 기준(처음 3명 이상, 그중 3분의 2 이상) 이상 그 조건을 고른 장소를 빼고 보냅니다(`profile/AvoidedPlaces`, 2026-12-15, 한 사람의 경험만으로 가게가 계속 숨겨지지 않게). 기준에 못 미쳐 남은 장소는 맛집 상세가 "맛객 N명 중 M명이 골랐어요"로 알립니다(화면 `PlaceInfo`, 기준 문장은 서버가 운영 설정 값으로 만들어 `GET /public/app-settings`의 `avoidRuleText`로 줌). 내가 기록한 곳과 하트·다녀온 곳은 남기고, 신고로 가린 맛객의 기록은 세지 않습니다. 내 지도·맛집 상세·최근 본 곳은 거르지 않습니다.

### 직접 다녀온 곳 확인

직접 다녀온 곳만 근거로 남기도록, 장소 모듈은 요청의 `deviceLocation`(`{ latitude, longitude }`)이 가게와 1km 안인지 다시 확인합니다(`location/NearbyPlaceGuard`, 가게 좌표는 카카오 확인 값 → DB 값 → 요청 값 순).

- **빠른 저장**(`POST /api/v1/places/drafts`): 늘 1km 안이어야 합니다. 저장하면 다녀온 곳(`user_place_visits`, `QUICK_SAVE`)이 됩니다.
- **새 기록**(`POST /api/v1/places/records`)과 **내 기록 고치기**(`PUT /api/v1/places/records`): 새 기록은 같은 가게에 내 기록이 이미 있으면 덮어쓰지 않고 409, 고치기는 내 기록이 없으면 404입니다(2026-12-11). 이 가게가 다녀온 곳이면 위치 없이 받고, 아니면 1km 안이어야 합니다. 빠른 저장과 기록은 늘 다녀온 곳을 함께 남기므로 빠른 저장에서 이어 쓰기, 내 기록 수정, 지운 기록 다시 남기기가 모두 여기에 듭니다. 기록하면 다녀온 곳(`RECORD`)이 되고, 같은 장소의 빠른 저장·하트·별로였던 곳 표시는 지웁니다(하트한 곳을 기록할 때는 화면이 직접 다녀왔는지 먼저 묻습니다).
- **별로였어요**(`PUT /api/v1/places/{placeId}/dislike`): 방문 근거(다녀온 곳·이미 남긴 별로였던 곳)가 있거나 1km 안이어야 합니다. 화면은 `GET /places/visits`와 `GET /places/dislikes`를 합쳐 같은 근거를 알아봅니다(`useMyPlaces`). 내 기록이 있는 곳은 고를 수 없습니다.
- **다녀온 곳에서 빼기**(`DELETE /api/v1/places/visits/{placeId}`): 근거와 상관없이 다녀온 곳에서 빼고, 남아 있으면 다시 근거가 되는 같은 가게의 빠른 저장(`place_quick_drafts`)도 한 트랜잭션에서 지웁니다. 별로였던 곳 표시는 그대로 둡니다(그 자체가 방문 근거). 내 기록이 있는 곳은 409 "내 기록이 있는 곳은 기록을 먼저 지워 주세요.", 장소 ID 형식이 아니면 404, 이미 빠진 곳은 그대로 204입니다.
- **목록 응답**: 하트·별로였던 곳·다녀온 곳 목록(`GET /places/likes`·`dislikes`·`visits`)은 `[{ placeId, markedAt }]`(`PlaceModels.PlaceMarkView`)을 표시한 시각(`reg_dt`) 최신순으로 줍니다. `markedAt`은 ISO-8601 시각이고 화면이 목록을 날짜 띠로 나눌 때 씁니다.

기기 위치는 결국 브라우저가 보내는 값이라 위치 조작까지는 막지 못하고, 화면을 거치지 않은 요청을 걸러 냅니다.

### 가게·추천·구독·태그

여러 맛객이 같은 가게를 등록하면 `restaurant_places` 한 행을 함께 씁니다. 가게 기본정보는 장소 모듈이 카카오 Local API로 같은 장소 ID를 확인했을 때만 갱신하고, 확인하지 못한 요청 값은 새 가게를 만들 때만 저장합니다.

맛객 추천은 내 취향 태그(`user_profile_tags`)를 다른 맛객의 취향 태그와 비교합니다. 취향 태그는 맛객 프로필에 공개되는 태그이자 추천에 쓰는 태그로 하나이고(2026-11-26에 공개 스타일과 추천 취향을 합침), 매장 이용(`VISIT`)을 뺀 모든 분류에서 고릅니다. 취향 일치율(`GET /tasters`의 `matchScore`)은 태그만 재료로, 내 취향 태그를 분류별로 묶어 내가 고른 분류마다 그 맛객 태그와 겹친 비율을 내고 같은 무게로 평균 냅니다(커뮤니티 `TasteMatch`). 내가 고른 취향 태그가 없어 비교할 수 없으면 0이 아니라 `null`이고(2026-12-14), 화면은 0과 `null` 모두 취향 %를 숨깁니다. 맛객이 스스로 고르던 분야(`taster_focus`, 식당·카페·둘 다)와 그 분야 비교 몫은 2026-12-11에 없앴습니다. 맛객 탭의 분야 표시·거르기는 서버가 담지 않고 화면이 그 맛객의 공개 기록 가게 분류로 정합니다(`tasters/tasterData` `tasterKindOf`). 매장 이용(`VISIT`) 태그마다 사전에 역할(`taste_tags.visit_role`)이 있습니다: SEEK(찾아가는 이유, 발견 필터), AVOID(피하는 이유), BOTH(사람마다 다름, 두 곳 모두). `GET /public/taste-tags`가 `visitRole`로 돌려줍니다. 피하고 싶은 조건은 AVOID·BOTH 태그에서만 고르며(서버도 확인) 나만 보는 `user_excluded_tags`에 저장합니다. 기록의 매장 이용은 역할과 관계없이 모두 고릅니다. 이 단계는 태그 일치 기반이며 AI 분석을 전제하지 않습니다.

구독 관계(`user_subscriptions`, 현재 상태)와 회차별 이력(무료·유료 유형, 기간, 금액, 이용 기간)은 따로 둡니다. 규칙과 구현 상태는 [유료 구독·결제 기준](subscription-payment.md)에 한 곳으로 모아 둡니다.

태그 사전은 `tag_group` 하나를 분류 기준으로 사용합니다(7개 분류, 처음 69개 태그이고 그 뒤로는 관리자 "태그 관리"에서 더함. 처음 정리 기록은 [태그 정리안](ui/proposals/taste-tag-catalog-v2.md)). `CUISINE`(음식 종류)·`TASTE`(맛·특징)·`CAFE`(카페·디저트)·`TRAVEL`(여행·나들이)·`MOOD`(뷰·분위기)·`OCCASION`(누구와·언제)은 취향 태그로 모두 고르고(기록하기는 가게 분류로 식당이면 `CAFE`를, 카페·디저트 가게면 `CUISINE`·`TASTE`를 뺌), `VISIT`(매장 이용)은 기록의 매장 이용 조건과 피하고 싶은 조건에만 씁니다. 분류마다 고를 수 있는 수(맛객 프로필·기록 한 건)는 커뮤니티 `taste_tag_groups`에 두고 관리자 "태그 관리"에서 고칩니다(`TagGroupLimits`, 2026-12-17, 아래 [운영 설정](#운영-설정)). 매장 이용 태그 이름은 장소 모듈 `restaurant_record_visit_conditions`의 조건 이름과 같아야 합니다(장소 모듈 `AvoidedPlaces`가 이름으로 비교). 태그 사전 API(`GET /public/taste-tags`, 누구에게나 같은 공통 정보라 로그인 없이 읽음 — 공유 링크로 연 맛객 프로필도 취향 태그를 분류별로 묶어야 해서, 2026-12-17)는 `{ groups, tags }`로 분류마다 고를 수(`profileMax`·`recordMax`)와 태그마다 이름 · `tagGroup` · 숨김(`hidden`) · (매장 이용 태그만) `visitRole`·`pickOneKey`를 돌려주고(태그 제안 응답은 상태 · 제안 이유 · 검토 메모 · 제안·검토 시각을 더함), 매장 이용 태그인지는 `tagGroup`이 `VISIT`인지로 구분합니다(따로 저장·응답하는 상위 분류는 없음).

## 커뮤니티 DB의 주요 테이블

| 테이블                       | 역할                                                                                                                                                                                                           |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `user_profiles`              | 공통 계정 UUID에 연결된 맛다공 프로필, 활동 방식·지역, 프로필 사진과 자기소개. 프로필 사진을 올린 시각(`profile_img_reg_dt`)과 관리자가 가린 표시(`profile_img_blocked_*`). 사진을 바꾸면 가림이 풀림          |
| `user_profile_cover_photos`  | 맛객 프로필 배경 사진(최대 10장)과 표시 순서. 관리자가 가린 표시(`blocked_*`)                                                                                                                                  |
| `taste_tags`                 | 취향 태그·피하고 싶은 조건이 함께 쓰는 태그 사전(7개 분류 `tag_group`). 장소 모듈 기록 태그·매장 이용 조건은 이 이름과 같게 저장. 관리자 "태그 관리"에서 숨긴 태그(`hidden_at`)는 새로 고를 수 없고 이미 고른 사람에게만 남음. 매장 이용 태그는 쓰는 곳(`visit_role`)·하나만 고르기 묶음(`pick_one_key`)도 둠                                                                               |
| `user_profile_tags`          | 취향 태그(프로필에 공개하고 취향 % 계산에도 씀, 공개 스타일과 추천 취향을 하나로 합침)                                                                                                                         |
| `user_excluded_tags`         | 나만 보는 피하고 싶은 조건(매장 이용 태그만, 프로필 편집 `#profile-edit/avoid`). 운영 설정 기준(처음 맛객 3명 이상 중 3분의 2 이상) 이상이 이 조건을 고른 맛집은 장소 모듈이 내 발견 지도·피드·스토리·맛객 프로필 목록에서 빼고 보냅니다 |
| `taste_tag_requests`         | 사용자가 제안한 취향 태그(`TAG`)·매장 이용 조건(`PLACE_INFO`, 분류는 VISIT)과 관리자 검토 결과(처리한 관리자·때·거절 사유). 승인하면 `tag_group`을 관리자가 고른 분류로 덮어씀. 이미 사전에 있는 이름이면 두 종류 모두 409                                                                     |
| `user_subscriptions`         | 사용자와 맛객 사이의 현재 구독 관계. 유료 구독의 자동 연장(`auto_renew`, FALSE면 해지 예약)과 끝나면 무료로 이어 가기(`free_after_end`, 구독자당 한 건)                                                        |
| `user_subscription_history`  | 구독 회차별 유형·기간·금액 이력                                                                                                                                                                                |
| `user_notifications`         | 사용자별 알림 스냅샷과 읽음 상태. 운영 설정 "알림 보관"(처음 90일)만큼 보관, 사용자가 지울 수 있고 탈퇴하면 받은 알림과 그 계정을 가리키는 새 구독자 알림을 지움                                                                               |
| `user_notification_settings` | 알림 종류별 받기 설정. 행이 없으면 새 기록·새 구독자 켬, 서비스 소식 끔. 끈 종류의 알림은 서버가 만들지 않음                                                                                                   |
| `taster_reports` | 맛객 신고(이유·설명·신고한 기록의 장소). 설명은 모든 이유에서 꼭 받고 DB도 빈 설명을 막습니다. 기록에서 신고해도 올린 맛객에게 쌓고, 확인 전(PENDING) 신고는 신고한 사람·맛객마다 한 건. 관리자가 처리하면 신고 맞음(ACTIONED, 계속 셈)·지움(DISMISSED)과 처리한 때·관리자, 이의 신청으로 처리했으면 그 신청(`appeal_id`) |
| `taster_moderations` | 신고 누적 처리 상태. 남은 신고(확인 전 + 신고 맞음)를 낸 사람이 관리자 확인 인원(운영 설정, 처음 3명, 불법·음란 사진은 1건) 이상이고 확인 전 신고가 있으면 `review_requested_at`(관리자 확인 목록), 자동 가림 인원(처음 5명) 이상이면 `hidden_at`(자동 가림). 그 아래가 되면 가림이 저절로 풀림(`ReportThresholds`). 관리자가 사용자 관리에서 계정을 막으면 `blocked_at`(풀면 NULL), 가림과 같이 다른 사람에게 보이지 않음(`ProfileQueries.hiddenFromOthers`) |
| `taster_appeals` | 신고로 가려진 맛객의 이의 신청(300자)과 관리자 답변. 확인 전 신청은 맛객마다 한 건, 처리된 뒤 운영 설정 "이의 다시 신청"(처음 15일)이 지나야 다시 신청. 고른 신고를 지웠으면 ACCEPTED와 지운 수, 아니면 REJECTED |
| `user_activity` | 맛객이 앱을 마지막으로 쓴 시각과 기기(ANDROID·IOS·PC). 맛다공 서버가 로그인한 요청이 끝날 때 한 사람당 1분에 한 번만 씀(`UserActivityFilter` → `UserActivityRecorder`). 탈퇴하면 함께 지움 |
| `user_daily_activity` | 맛객이 앱을 쓴 날(한국 날짜)과 그날 처음 쓴 시각. 사용자 현황의 "오늘 쓴 사람"·"어제 같은 시각보다"를 셈. 90일 보관(매일 새벽 정리), 탈퇴하면 함께 지움 |
| `admin_review_marks`         | 다공 관리자 "여기까지 다 봤어요" 위치(지금은 사진 목록 `PHOTOS` 하나, 관리자 모두 같이 씀). 이 위치 뒤의 사진만 새 사진으로 셉니다                                                                             |
| `admin_action_logs`          | 관리자 처리 기록(가림·되돌림·다 봤어요·맛객 신고 처리·이의 신청 처리·태그 요청 처리·태그 관리·운영 설정·구독 상품·약관·분류별 고를 수 바꾸기, 처리한 관리자 계정 UUID·이유·메모). 대상 ID(`target_id`)는 글자(UUID, 태그 번호, 설정 열쇠·개월 수·문서 종류·분류 코드). 장소 DB에도 같은 모양의 표가 있습니다                                                                                              |

프로필의 공통 계정 UUID는 인증 DB가 소유하므로 이 DB에서 외래 키를 걸지 않습니다.

**신고로 가린 맛객**: 커뮤니티 모듈은 맛객 목록·프로필 응답에서 바로 빼고, 내 프로필 응답에 `hiddenByReports: true`를 담습니다(장소 모듈은 이 값으로 새 기록·수정을 403으로 막음). 장소 모듈은 장소를 보여 줄 때마다 `TasterDirectory.hiddenTasters`로 가린 맛객을 읽어, 본인이 아닌 사람에게 그 맛객의 기록·기록 수(사진 주소 포함)를 빼고 보여 줍니다. 사진 주소 자체는 가림과 관계없이 열려서(서명 없는 고정 주소), 본인은 자기 기록·프로필 사진을 그대로 봅니다. 같은 서버 안의 호출이라 가리는 즉시 지도·피드에서 빠집니다. 화면은 가려진 동안 기록하기 · 기록 수정을 입구에서 안내하고 막고(다 쓴 뒤 403으로 막히지 않게, 빠른 저장은 나만 보는 목록이라 그대로), 공개 범위 바꾸기는 허용하되 공개로 바꾸면 "확인이 끝나면 발견과 피드에 보여요"로 알립니다. 구독 목록 · 나를 구독한 사람 목록에서는 가려진 맛객을 "임시로 가려진 맛객" 줄로 두고 프로필 보기를 막습니다(나를 구독한 사람 목록은 서버가 닉네임 · 사진을 보내지 않음, 2026-12-11 사용자 결정). 가려진 맛객이 나를 구독하면 새 구독자 알림도 닉네임 대신 "임시로 가려진 맛객이 나를 구독했어요."이고, 피드 스토리 링에서도 빠집니다.

**맛객 신고 검토와 이의 신청**(2026-12-16 결정, 12-17 구현): 다공 관리자 "맛객 신고" 메뉴는 확인 목록에 오른 맛객을 보여 주고, "문제 없음"(확인 전 신고를 지움)·"신고 맞음"(남겨 계속 셈) 두 가지로 처리합니다. 가려진 맛객은 나 탭에서 받은 신고를 이유별 건수로만 보고(누가 신고했는지·신고 글은 보여 주지 않음) 이의 신청을 보냅니다. "이의 신청" 메뉴는 해명된 신고만 골라 지우거나(나머지 확인 전 신고는 신고 맞음) 받아들이지 않고, 어느 쪽이든 답변을 앱 알림으로 보냅니다. 신고 받기·두 처리 모두 같은 셈법(`community.report.ReportThresholds`)으로 가림을 걸고 풀며, 관리자가 가림을 직접 푸는 버튼은 없습니다. 맛객 신고 처리로 가림이 풀리면 "다시 보여요" 알림을, 이의 신청 처리는 답변 알림 하나만 보냅니다.

**태그 요청 · 태그 관리 · 가게 제보**(2026-12-16·17 결정, 12-17 구현): "태그 요청"은 같은 이름의 요청을 한 줄로 묶고(분류가 갈리면 많은 쪽이 기본), 관리자가 분류를 바꿔 승인하면 바꾼 분류로 사전에 넣습니다. 매장 이용(`VISIT`) 태그도 다른 태그처럼 사전에만 있고 코드에 적어 둔 목록이 없습니다(2026-12-17 사용자 지시로 앱 `models/place.ts`와 장소 모듈의 고정 목록을 없앰): 매장 이용 제안을 승인하면 쓰는 곳 "둘 다"(`BOTH`)로 사전에 넣고, "태그 관리"에서 쓰는 곳(`visit_role`)과 하나만 고르기 짝(`pick_one_key`, 예: 주차 편리·주차 어려움 — 같은 값끼리는 기록 하나에 하나만)을 정합니다. 피하고 싶은 조건으로 고른 사람이 있는 태그는 "찾을 때"(`SEEK`)로만 바꾸지 못합니다. 매장 이용 태그는 기록에 따로 저장돼(`restaurant_record_visit_conditions`) 다른 분류와 오가지 못합니다. "태그 관리"는 더하기·이름 바꾸기·분류 옮기기·순서·숨기기를 하고, 이름·분류를 바꾸면 장소 DB 기록 태그(매장 이용이면 매장 이용 조건)도 같이 바꿉니다(두 DB라 한 트랜잭션이 아님). 이미 쓰인 태그(프로필·피하고 싶은 조건·기록)는 지우지 못하고 숨기기만 합니다. "가게 제보"는 가게마다 받은 제보를 보고 이름·주소·전화번호를 고쳐 반영하거나(주소를 바꾸면 카카오 주소 검색으로 위치도 다시 찾음 `place.kakao.KakaoAddressLookup`), 폐업으로 표시하거나, 반영하지 않습니다. 폐업한 가게는 발견 지도·목록·검색에서 빠지고 상세와 기록 목록에는 "폐업"이 붙으며 기록은 지우지 않습니다. 태그 요청·가게 제보 처리는 모두 요청한 사람에게 앱 알림을 보냅니다(거절 사유는 앱 "내 제안"에도 보임).

**관리자가 가린 사진**(2026-12-16): 다공 관리자(`dagong-admin`)의 "사진" 메뉴에서 공개 기록의 기록·메뉴 사진과 프로필·배경 사진을 가립니다. 가린 사진도 주소는 그대로이고, 사진 주소(`/media/...`)가 원본 대신 "가려진 사진" 그림을 돌려줍니다(`common.media.ImageResponses.photo`). 그래서 화면·응답은 바꿀 것이 없고 본인에게도 가려진 사진으로 보입니다. 브라우저는 사진을 1시간만 들고 있고 그 뒤에는 바뀌었는지만 묻습니다(ETag = 사진 ID + 가림 여부). 관리자 화면은 `GET /admin/photos/{kind}/{id}/original`로 원본을 봅니다.

**프로필 소개 · 활동 지역**: 새 프로필 소개는 비워 두고, 소개가 없으면 화면이 기본 문구(`DEFAULT_INTRO`)를 보여 주며 편집 칸에는 흐린 예시로 둡니다. 활동 지역은 서버가 법정동 목록과 맞춰 보지 않고 받은 그대로 저장합니다. 화면이 목록(`public/data/kr-legal-dong.json`)에서만 고르게 하고, 잘못 넣어도 자기 프로필 표시만 바뀌며, 목록을 서버에 하나 더 두면 둘을 함께 맞춰야 해서입니다(2026-12-11 사용자 결정).

## 장소 DB의 주요 테이블

| 테이블                               | 역할                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `restaurant_places`                  | 지도 제공자 장소 ID로 중복을 합친 가게 기본정보. 관리자가 제보로 고친 가게(`admin_edited_at`)는 카카오 값으로 다시 덮어쓰지 않고, 폐업으로 표시한 가게(`closed_at`)는 발견 지도·검색에서 빠짐 |
| `restaurant_records`                 | 맛객별 추천 이유와 공개 범위. 계정마다 가게 하나에 기록 하나. 작성자 닉네임은 저장 시점의 커뮤니티 프로필 값(캐릭터는 저장하지 않음)                                                                                                                                                                                                                                 |
| `restaurant_record_menus`            | 기록의 대표 메뉴·가격과 메뉴 사진(메뉴마다 한 장, 이름·가격·사진 모두 필수), 맛객이 이름·가격을 적은 날 `checked_dt`(이름·가격이 바뀔 때만 새로워짐). 메뉴 사진을 올린 시각(`photo_reg_dt`)과 관리자가 가린 표시(`photo_blocked_*`)                                                                                                                                  |
| `restaurant_record_tags`             | 기록의 취향 태그와 분류(`VISIT` 제외 6개). 분류는 화면이 보내지 않고 기록 저장 때 서버가 태그 사전에서 찾습니다(`TasteTagDirectory`, 2026-12-17). 사전에 없거나 `VISIT`인 태그, 분류마다 정한 수를 넘으면 400으로 거부합니다                                                                                                                                                                                                                        |
| `restaurant_record_visit_conditions` | 직접 방문해 확인한 매장 이용 조건. 이름은 커뮤니티 매장 이용(`VISIT`) 태그와 같아야 하고, 장소 모듈이 저장 전에 태그 사전(`common.module.TasteTagDirectory`, 커뮤니티 어댑터)으로 사전에 없는 이름과 하나만 고르기 짝을 둘 고른 경우를 400으로 거부합니다(DB CHECK는 두지 않음)                                                                                                                                 |
| `restaurant_record_photos`           | 기록 사진과 표시 순서. 관리자가 가린 표시(`blocked_*`)                                                                                                                                                                                                                                                                                                               |
| `user_place_likes`                   | 계정별 하트(가볼 곳, 한 가지뿐). 예전 "다녀왔어요 · 입맛에 맞았어요" 하트는 다녀온 곳으로 옮겨 없앴습니다. 내 지도 검색으로 고른 카카오 가게는 `POST /api/v1/places/wishes`가 가게를 저장한 뒤 하트로 넣습니다(방문 확인 없음, 기록 없는 가게는 저장한 사람에게만 보임)                                                                                              |
| `user_place_dislikes`                | 다녀왔지만 별로였던 곳. 발견·내 지도의 지도 마커에서만 빼고, 경험 신뢰에서 엇갈림으로 셉니다. 한 장소는 하트와 별로였던 곳 중 하나만 됩니다                                                                                                                                                                                                                          |
| `user_place_visits`                  | 다녀온 곳. `visit_source`: QUICK_SAVE(빠른 저장, 그 빠른 저장을 지우면 빠짐), RECORD(기록한 적 있음, 기록을 지워도 남음) 두 가지입니다. 다녀온 곳은 위치 확인 없이 기록할 수 있습니다. 내 기록이 없는 곳은 사용자가 직접 뺄 수 있고(`DELETE /api/v1/places/visits/{placeId}`), 이때 같은 가게의 빠른 저장도 지웁니다. 목록 조회는 `GET /api/v1/places/visits`입니다. |
| `user_recent_places`                 | 계정별 최근 본 장소. 15일, 최대 30곳                                                                                                                                                                                                                                                                                                                                 |
| `place_quick_drafts`                 | 빠른 저장: 기록을 나중에 이어 쓰려고 담아 둔 장소(가게 1km 안에서만). 기본 키는 계정·제공자·제공자 장소 ID(한 가게는 한 번만 담음). 저장할 때 가게를 `restaurant_places`에도 만들어 둡니다(기록이 없으면 저장한 사람에게만 보임)                                                                                                                                     |
| `place_reports`                      | 가게 기본정보 오류·폐업 제보와 확인 상태(RECEIVED·APPLIED·REJECTED). 확인 전 같은 사람·장소·이유는 한 건. 관리자 "가게 제보" 메뉴에서 가게별로 묶어 처리하고 처리한 관리자·때(`handled_by`·`handled_at`)를 남김 |
| `admin_action_logs`                  | 관리자 처리 기록(기록·메뉴 사진 가림·되돌림, 가게 제보 반영·반영 안 함, 폐업 표시·되돌림). 커뮤니티 DB의 같은 표와 모양이 같습니다(`common.moderation.AdminActionLogs`) |

사용자가 실제로 등록한 장소와 맛객별 추천 기록은 장소 도메인의 데이터입니다. 화면 개발용 샘플 장소와 더미 계정은 지웠습니다. 하트·별로였던 곳·다녀온 곳·최근 본 장소·제보의 `place_id`는 `restaurant_places.place_id`를 가리키는 UUID 외래 키입니다. API는 장소 ID를 문자열로 주고받고, UUID가 아니거나 없는 장소 ID로 하트·별로였어요를 남기면 400("저장할 맛집을 확인해 주세요."), 상세·최근 본 곳·제보·기록 지우기는 404입니다.

## 주요 API

화면은 맛다공 서버(`/api`, 개발 때는 Vite(5845)가 4845로 넘김)를 부릅니다. 화면 쪽 호출 함수는 `frontend/src/services/places.ts`, `community.ts`, `profile.ts`, 탈퇴는 `account.ts`, 로그인 없이 받는 공통 정보는 `publicInfo.ts`(인증 서버는 `auth.ts`)에 있습니다.

| 모듈     | 경로(`/api/v1` 아래)                                                                                                                                                                        | 하는 일                                                                                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 장소     | `GET /places?q=` 또는 `?south=&west=&north=&east=`(검색어가 있으면 지역과 상관없이, 없으면 그 지도 범위 안만), `GET /places/{id}`                                                           | 발견 지도·목록(검색 최대 100곳·범위 최대 300곳, 기록 많은 순), 상세(공개 기록이 없는 곳(남이 하트만 한 곳 등)도 ID를 알면 기본 정보로 열림 — 공유한 주소를 지인이 열 수 있게, 다른 사람의 나만 보기 기록은 담지 않음, 2026-12-14). 둘 다 없으면 빈 목록 |
| 장소     | `POST /places/feed`(`{ tasterIds?, before?, limit }`), `POST /places/stories`(`{ tasterIds, since }`)                                                                                       | 피드 기록 묶음(최신순, `nextBefore`로 이어 받기)·구독한 맛객 스토리(기간 안 기록 + 맛객마다 최근 3개)                                                                                                                                                   |
| 장소     | `GET /places/tasters/{tasterId}`, `GET /places/marked`, `POST /places/taster-stats`(`{ latitude?, longitude?, areas? }`)                                                                    | 그 맛객 공개 기록 장소(프로필), 내가 표시한 장소(내 지도), 맛객별 기록 수·카페 수·내 주변·내 지역 수                                                                                                                                                    |
| 장소     | `GET /places/records/mine`, `POST /places/records`, `PUT /places/records`                                                                                                                   | 내 기록 목록, 새 기록(이미 있으면 409)·내 기록 고치기(없으면 404), 하트한 곳도 같은 경로                                                                                                                                                                |
| 장소     | `PUT /places/records/visibility`(`{ placeIds, visibility }`), `DELETE /places/records/{placeId}`                                                                                            | 여러 기록의 공개 범위 한 번에 바꾸기, 내 기록 지우기(가게 정보는 남고 다녀온 곳으로 남음)                                                                                                                                                               |
| 장소     | `GET /places/likes`, `PUT /places/{placeId}/like`, `POST /places/wishes`                                                                                                                    | 하트(가볼 곳) 목록(`[{ placeId, markedAt }]`)·저장·풀기, 카카오 가게를 가볼 곳으로 저장                                                                                                                                                                 |
| 장소     | `GET /places/dislikes`, `PUT /places/{placeId}/dislike`                                                                                                                                     | 별로였던 곳 목록(`[{ placeId, markedAt }]`)·남기기·되돌리기                                                                                                                                                                                             |
| 장소     | `GET /places/visits`, `DELETE /places/visits/{placeId}`                                                                                                                                     | 다녀온 곳 목록(`[{ placeId, markedAt }]`), 다녀온 곳에서 빼기(내 기록이 있으면 409)                                                                                                                                                                     |
| 장소     | `GET /places/drafts`, `POST /places/drafts`, `DELETE /places/drafts/{providerPlaceId}`                                                                                                      | 빠른 저장 목록(저장할 때 만든 장소 ID `placeId` 포함, 별로였어요로 바꿀 때 씀)·저장·지우기                                                                                                                                                              |
| 장소     | `GET`·`POST /places/recent`                                                                                                                                                                 | 최근 본 장소(조회는 장소마다 마지막으로 본 시각 `viewedAt`과 장소)                                                                                                                                                                                      |
| 장소     | `POST /places/{placeId}/reports`(`{ reason, memo }`)                                                                                                                                        | 가게 정보 제보. 응답 `{ duplicate, memoUpdated }`는 확인 전 같은 제보가 이미 있었는지와, 그때 새로 적은 설명으로 바꿨는지                                                                                                                               |
| 커뮤니티 | `/users/me/profile`(`POST` 만들기·읽기, `PUT`, `avatar`, `avatar/social`, `covers`, `nickname-availability`)                                                                                | 내 프로필·사진·배경, 가입 때 소셜 프로필 사진 가져오기, 닉네임 미리 확인                                                                                                                                                                                |
| 서버     | `DELETE /users/me`                                                                                                                                                                          | 탈퇴: 내 장소 데이터와 커뮤니티 데이터 지우기(아래 [탈퇴](#탈퇴))                                                                                                                                                                                       |
| 커뮤니티 | `GET /tasters`, `GET /public/taste-tags`(로그인 없이), `/taste-tags/requests`                                                                                                                                   | 맛객 목록·취향 일치율, 태그 사전, 태그 제안                                                                                                                                                                                                             |
| 커뮤니티 | `/subscriptions`(`GET`, `subscribers`, `POST`, 무료 해지 `DELETE /{subscriptionId}`, 유료 해지 예약·취소 `PUT /{subscriptionId}/renewal`)                                                   | 내 구독·나를 구독                                                                                                                                                                                                                                       |
| 커뮤니티 | `/notifications`(`unread-count`, `settings`, 읽음·지우기)                                                                                                                                   | 알림함, 알림 설정(`{ tasterNewPlace, newSubscriber, serviceNews }`)                                                                                                                                                                                     |
| 커뮤니티 | `POST /tasters/{tasterId}/reports`(`{ reason, memo, placeId }`, 204), `GET /users/me/taster-reports`                                                                                        | 맛객 신고, 내가 신고한(확인 전) 맛객                                                                                                                                                                                                                    |
| 커뮤니티 | `GET /users/me/moderation`, `POST /users/me/appeals`(`{ message }`, 204) | 신고로 가려진 내 상태(받은 신고 이유별 건수·최근 이의 신청·다시 신청할 수 있는 때)와 이의 신청 보내기. 가려지지 않았거나 확인 중이거나 다시 신청할 수 있는 날(운영 설정, 처음 15일) 전이면 409 |
| 관리자   | `GET /admin/summary`, `GET /admin/photos?status=NEW\|BLOCKED&cursor=`, `POST /admin/photos/seen`, `POST`·`DELETE /admin/photos/{kind}/{id}/block`, `GET /admin/photos/{kind}/{id}/original` | 다공 관리자 화면(`dagong-admin` 서버가 같은 관리자 토큰으로 넘김, `ADMIN` 역할·관리자 클라이언트 토큰만). 메뉴별 처리할 것 수, 사진 40장씩·다 봤어요·가리기·되돌리기·원본                                                                               |
| 관리자 | `GET /admin/taster-reports?status=OPEN\|DONE&cursor=&q=`, `GET /admin/taster-reports/{accountId}`, `POST /admin/taster-reports/{accountId}/decision`(`{ decision: KEEP\|CLEAR }`), `GET /admin/appeals?status=OPEN\|DONE&cursor=&q=`, `GET /admin/appeals/{appealId}`, `POST /admin/appeals/{appealId}/decision`(`{ removeReportIds, reply }`) | 맛객 신고·이의 신청 20줄씩(응답 `pageSize`, 사진은 40장. 화면은 숫자를 따로 적지 않고 이 값으로 "20건씩 불러와요"를 씀. 확인할 것은 먼저 온 순서, 처리 끝은 최근 순서·닉네임 찾기), 오른쪽 칸(받은 신고·공개 기록 수·맛객 사진), 처리 |
| 관리자 | `GET /admin/tag-requests?status=PENDING\|APPROVED\|REJECTED&cursor=&q=`, `POST /admin/tag-requests/{groupId}/decision`(`{ approve, tagGroup, note }`), `GET`·`POST /admin/taste-tags`, `PATCH /admin/taste-tags/{tagId}`(`{ name \| tagGroup \| hidden \| visitRole }`), `PUT /admin/taste-tags/{tagId}/pick-one`(`{ partnerTagId }`, null이면 짝 풀기), `PUT /admin/taste-tags/order`(`{ tagGroup, tagIds }`), `DELETE /admin/taste-tags/{tagId}`, `GET /admin/place-reports?status=RECEIVED\|APPLIED\|REJECTED&cursor=&q=`, `GET /admin/place-reports/{placeId}`, `POST /admin/place-reports/{placeId}/decision`(`{ action: APPLY\|CLOSE\|REJECT, name, address, phone }`), `POST /admin/place-reports/{placeId}/reopen` | 태그 요청(같은 이름 묶음)·가게 제보(가게별 묶음) 20줄씩과 처리, 태그 사전 전체(맛객 프로필·기록 수)와 고치기 |
| 관리자 | `GET`·`PUT /admin/settings`(`{ values }`), `PUT /admin/subscription-plans/{termMonths}`(`{ priceAmt, onSale }`), `PUT /admin/taste-tag-groups/{group}`(`{ profileMax, recordMax }`), `GET`·`POST /admin/policies/{terms\|privacy}` | 운영 설정 값과 구독 상품, 분류마다 고를 수, 약관 판 보기·새 판 저장(위 [운영 설정](#운영-설정)) |
| 커뮤니티 | `GET /public/app-settings`, `GET /public/subscription-plans` (토큰 없이) | 피하고 싶은 조건 기준 문장, 판매 중인 구독 상품 |
| 서버 | `GET /public/policies/{terms\|privacy}` (토큰 없이, `PolicyController`) | 운영 설정 값과 방문 확인 거리(장소 모듈 값)를 채운 최신 약관. 데이터는 커뮤니티 DB |
| 장소     | `GET /public/places/{id}`, `GET /public/places/tasters/{tasterId}` (토큰 없이)                                                                                                              | 로그인 없이 보는 맛집 상세·맛객 추천 맛집(아래 [로그인 없이 보기](#로그인-없이-보기)). 응답은 `GET /places/{id}`·`/places/tasters/{tasterId}`와 같은 모양, 공개 기록만. 볼 공개 기록이 없는 상세는 404                                                  |
| 커뮤니티 | `GET /public/tasters?ids=<계정UUID>,…` (토큰 없이, 최대 20개)                                                                                                                               | 로그인 없이 보는 맛객 프로필·기록 작성자 이름·사진. `GET /tasters`와 같은 `TasterView`, 보는 사람과 견주는 값은 `null`. 비었거나 형식이 틀리거나 20개를 넘으면 400                                                                                      |

### 운영 설정

운영하며 바꾸는 값은 코드에 적지 않고 커뮤니티 DB에 두어 관리자 "운영 설정" 메뉴에서 고칩니다(2026-12-17 사용자 결정: 비슷한 값이 새로 생기면 이 메뉴에 더함). 서버는 1분 동안 같은 값을 쓰고(공통 `cache/CachedValue`), 관리자가 고치면 바로 비우므로 앱에는 1분 안에 반영됩니다. 고칠 때마다 `admin_action_logs`에 바꾸기 전·뒤 값을 남깁니다.

| 테이블               | 담는 값                                                                                                                                                                                                    | 쓰는 곳                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `operation_settings` | 신고 기준(관리자 확인 3명·자동 가림 5명·이의 신청 다시 15일), 피하고 싶은 조건 기준(맛객 3명 중 3분의 2), 알림 보관 90일, 운영자 정보(상호·연락 메일·개인정보 보호책임자). 괄호는 처음 값, 열쇠·범위는 공통 `setting/OperationSetting` | `ReportThresholds`·`TasterAppealService`·`NotificationService`, 장소 모듈 `AvoidedPlaces`(공통 `OperationSettings`로 읽음), 앱 안내 문장(`AppSettingsController`), 약관 |
| `taste_tag_groups`   | 분류마다 고를 수(맛객 프로필·기록 한 건, 1~30). 매장 이용은 프로필 칸이 피하고 싶은 조건 수                                                                                                                 | 프로필 저장(`UserProfileService`), 기록 저장(`PlaceRecordContentWriter`), 앱 태그 고르기                                            |
| `subscription_plans` | 유료 구독 기간(1·3·6·12개월)마다 판매 여부·가격. 처음엔 1개월만 0원으로 판매                                                                                                                                | 구독 신청(판매 중인 기간만 받음, `SubscriptionPlanCatalog`), 앱 구독 선택                                                           |
| `policy_documents`   | 이용약관·개인정보 처리방침의 판. 저장하면 새 판이 되고 앱은 가장 높은 판을 봄                                                                                                                              | 앱 `#policy/terms\|privacy`                                                                                                        |

약관 본문의 `{{이름}}` 자리는 앱에 보낼 때 운영 설정 값으로 채웁니다(`PolicyDocuments`, 예: `{{자동 가림 인원}}` → "5"(단위 "명"은 본문에 씀), 방문 확인 거리는 장소 모듈 값). 그래서 신고 기준 같은 숫자를 바꾸면 약관도 함께 바뀝니다. 비운 운영자 정보는 "(준비 중)", 시행일이 없으면 "정식 출시일"로 보입니다. 본문은 줄 앞 `## 사용자 관리

다공 관리자 "사용자 관리"·"사용자 현황"(2026-12-18)은 두 서버의 정보를 합칩니다.

- **맛다공 서버**(`AdminUserController`, `community.admin.UserAdministration`): 가입한 맛객 목록(최근 가입 순서, 닉네임 일부·이메일로 찾은 계정 `ids`로 거름, 칩 전체·가려진 맛객·막은 계정), 상세(공개 기록·구독자·남은 신고·이의 신청·마지막 사용 기기), 처리 내역(신고 처리·막기·이의 신청 처리·자동 가림·가린 사진, `admin_action_logs` `TASTER`·`APPEAL`과 사진 칼럼), 사용자 현황 숫자(`GET /api/v1/admin/user-stats`).
- **공통 로그인 서버**(`dagong-auth` `AdminAccountController`): 로그인 방법·이메일(가린 값)·막힌 범위·관리자 여부, 이메일로 찾기, 관리자 권한 주기·빼기와 그 이력(`account_admin_actions`).
- **계정 막기·풀기**: 관리자 서버(`dagong-admin` `AdminUserController`)가 공통 로그인 서버에서 로그인을 먼저 막고(맛다공만이면 `account_services` BLOCKED, 다공 전체면 `accounts` BLOCKED), 그다음 맛다공 서버에서 `taster_moderations.blocked_at`을 채워 신고로 가려진 맛객처럼 다른 사람에게 가립니다. 로그인 중인 기기는 `ActiveLoginFilter`의 로그인 확인(30초 기억)에서 끊깁니다. 두 번째가 실패하면 다시 누르면 됩니다(두 서버 모두 같은 요청을 두 번 받아도 기록을 한 번만 남김). 내 계정과 관리자 계정은 막지 못하고, 내 관리자 권한은 빼지 못합니다.
- **관리자 권한을 빼면** 공통 로그인 서버의 관리자 로그인 확인(`/api/v1/admin/session`)이 권한을 DB로 다시 보므로, 토큰이 남아 있어도 30초 안에 관리자 화면이 막힙니다.
- **앱 사용 기록**: 이 기능 전에 가입하고 아직 앱을 열지 않은 맛객은 기록이 없어 "안 쓴 지 얼마나 됐나"를 가입 시각부터 셉니다.

## `가 조항 제목, `- `가 목록입니다. 앱이 로그인 없이 읽는 공개 값은 `GET /public/app-settings`(피하고 싶은 조건 기준 문장), `GET /public/subscription-plans`(판매 중인 상품), `GET /public/policies/{terms|privacy}`입니다. 화면은 태그 사전·안내 문장·구독 상품을 앱을 연 동안 한 번만 받고, 약관은 관리자가 고친 판이 바로 보이도록 열 때마다 받습니다(`services/publicInfo.ts`).

### 로그인 없이 보기

공유 링크로 연 맛집 상세·맛객 프로필(그 안에서 누르는 맛집·맛객까지)은 로그인 없이 읽기 전용으로 봅니다([기획 2장 외부 공유](planned-features.md#2-외부-공유), 2026-12-16). 서버는 `/api/v1/public/**`만 토큰 없이 엽니다.

- **GET만, 토큰은 읽지 않음**: `SecurityConfig.publicApiSecurity`가 이 경로만 따로 맡아 GET만 열고 다른 방법은 403입니다. 토큰을 읽지 않으므로 로그인했던 브라우저가 만료된 토큰을 보내도 같은 공개 응답을 받고, `ActiveLoginFilter`도 묻지 않습니다. 그 밖의 `/api/v1/**`는 그대로 토큰이 필요합니다.
- **공개 기록만**: 보는 사람이 없으므로 장소는 공개 기록만 담고(`PlaceViewLoader` `PUBLIC_ONLY`, 조회자가 없으면 다른 범위는 쓸 수 없음) 신고로 가려진 맛객의 기록은 모두 뺍니다(`HiddenTasters.idsExcept(null)`). 피하고 싶은 조건은 보는 사람의 것이라 거르지 않습니다(`AvoidedPlaces.idsFor(null, …)`는 빈 값). 하트·다녀온 곳·별로였어요 같은 개인 표시는 원래 `PlaceView`에 없습니다. 링크를 열 때마다 다시 읽으므로 기록을 나만 보기로 바꾸거나 지우면 이미 보낸 링크로도 보이지 않습니다.
- **로그인한 상세와 다른 점**: `GET /places/{id}`는 공개 기록이 없는 곳도 기본 정보로 열지만, 공개 상세는 볼 공개 기록이 하나도 없으면 404입니다(하트만 있는 곳 등). 가려진 맛객의 추천 맛집은 로그인한 목록처럼 빈 목록입니다.
- **맛객**: 전체 목록은 주지 않고 화면이 아는 계정 ID만 최대 20개 묻습니다(`TasterService.MAX_PUBLIC_IDS`). 응답 `TasterView`에서 `matchScore`·`trustScore`·`trustLevel`은 `null`이고, 프로필이 없거나 가려진 맛객은 빠지며, 요청한 순서대로 줍니다. 구독자 수는 로그인한 목록과 같게 만료 회차를 먼저 정리한 뒤 셉니다.
- **요청 수 제한**: `PublicApiRateLimitFilter`(matdagong-api)가 접속 IP(`request.getRemoteAddr()`)마다 1분에 60번까지 받고, 넘으면 429 "요청이 너무 많아요. 잠시 후 다시 시도해 주세요."와 `Retry-After`를 줍니다(`dagong.public-api.rate-limit`). 서버 메모리에서 세고 끝난 칸은 정리합니다. 누구에게나 같은 공통 정보(태그 사전·안내 문장·구독 상품·약관, `SHARED_INFO_PATHS`)는 세지 않습니다: 긁어 갈 목록이 아니고 서버가 1분씩 담아 두며, 로그인한 앱도 앱을 열 때마다 받으므로 세면 같은 IP의 사용자들이 함께 막히기 때문입니다(2026-12-17). `X-Forwarded-For`는 지금 믿지 않으므로, 배포 때 프록시 뒤에 두면 믿을 프록시를 정해 실제 접속 IP가 보이게 해야 합니다.

## 탈퇴

맛다공 탈퇴는 화면이 두 번 부릅니다. 둘 다 다시 불러도 괜찮아 중간에 실패하면 다시 시도합니다.

1. 맛다공 서버 `DELETE /api/v1/users/me`(`WithdrawalController`): 서버가 두 모듈 데이터를 차례로 지웁니다. DB가 둘이라 한 트랜잭션은 아니지만 모듈마다 한 트랜잭션입니다.
   - 장소(`AccountDataService`): 기록(메뉴·태그·방문 조건·사진 포함), 하트, 별로였던 곳, 다녀온 곳, 최근 본 장소, 빠른 저장, 제보. 여러 맛객이 함께 쓰는 가게 행은 남깁니다.
   - 커뮤니티(`WithdrawalService`): 프로필·취향·배경 사진, 내가 한·받은 구독과 회차 이력, 알림·알림 설정, 태그 제안, 내가 낸 신고·나를 향한 신고와 처리 상태, 내 이의 신청.
2. `dagong-auth` `DELETE /api/v1/matdagong/membership`: 맛다공 가입을 `WITHDRAWN`으로 바꾸고, 이 계정이 맛다공 client로 받은 로그인 기록 `oauth2_authorization`을 지웁니다. 브라우저 공개 client라 refresh token이 없어 새 토큰을 더 받을 수 없습니다. 이미 받은 access token은 서명으로는 만료(기본 30분)까지 유효하지만, 맛다공 서버의 `ActiveLoginFilter`가 로그인 기록이 지워진 토큰을 늦어도 30초 안에 401로 막습니다. 이 브라우저의 토큰은 화면이 로그아웃하며 지웁니다.

공통 계정·소셜 연결은 다른 다공 서비스가 함께 쓰므로 남기고, 다시 로그인하면 맛다공 가입 절차부터 시작합니다. 구독자들이 받은 "새 기록" 알림 문구처럼 내 계정 ID 없이 저장된 스냅샷은 운영 설정 "알림 보관"(처음 90일) 뒤 정리됩니다.

## 변경 원칙

- 한 모듈이 다른 모듈의 DB를 직접 조회하지 않고, 다른 모듈의 코드도 직접 부르지 않습니다(`module` 인터페이스로만).
- 구독 회차처럼 이력과 정산 근거가 되는 데이터는 덮어쓰지 않고 거래 단위로 보존합니다.
- Flyway 스크립트는 적용 후 수정·삭제하지 않고 새 버전으로 변경합니다.
- 모듈은 안정적인 ID와 모듈 인터페이스 계약으로 연결되도록 합니다.
