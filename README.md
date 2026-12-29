# 맛다공

React 사용자 화면과 Spring Boot API 서버 하나로 구성한 맛집 공유 앱입니다. 공통 로그인과 계정은 별도 프로젝트인 `dagong-auth`가 맡고, 맛다공은 인증된 공통 계정 ID를 API에서 사용합니다.

기획·디자인 검토 자료는 [UI 시안 자료](docs/ui/proposals/README.md)에 있습니다. 최신 브랜드 A를 반영한 18개 보드·73개 화면/주요 상태와 HTML 열람본·PDF를 담고 있으며, 지금 앱 화면은 이 보드대로 맞춰져 있습니다(보드 08~18은 실제 앱 화면, 2026-12-10에 다시 찍음).

## 프로젝트 구성

```text
C:\workspace\
├─ dagong-auth/                 # 맛다공·여다공 공통 로그인과 계정
├─ dagong-admin/                # 다공 공통 관리자(사진·신고·이의 신청·태그·가게 제보·운영 설정·사용자 관리·사용자 현황)
└─ dagong-matdagong/            # 맛다공 모노레포
   ├─ frontend/                 # React 사용자 화면
   ├─ shared/app-rules.json     # 화면과 서버가 함께 지키는 고정 규칙(글자 수·개수 한도, 사진 형식, 거리 등)
   └─ backend/
      ├─ matdagong-api/         # 맛다공 API 서버(실행 jar). 보안·오류 응답·로그인 확인·탈퇴·관리자 API·약관·공개 API 요청 수 제한·앱 사용 기록
      ├─ matdagong-place/       # 장소 모듈: 맛집·맛객별 기록·지도 조회·하트·제보
      ├─ matdagong-community/   # 커뮤니티 모듈: 맛객 프로필·취향·구독·알림·신고·이의 신청·운영 설정·사용자 관리(계정 막기·앱 사용 기록)
      └─ matdagong-common/      # 공통 코드(로그인 계정 읽기, 공통 오류 문구, 두 모듈이 서로 묻는 인터페이스, 공통 규칙 AppRules 등)
```

맛다공 API는 `matdagong-api` 하나로 실행합니다. 장소·커뮤니티는 그 안에서 도는 기능 모듈(Gradle 모듈)이고, 서로의 코드를 직접 부르지 않고 `matdagong-common`의 `module` 인터페이스(`TasterDirectory`·`PlaceDirectory`·`RecordNotifier`·`TasteTagDirectory`·`OperationSettings`)로만 주고받습니다. 모듈 안은 `profile`, `subscription` 같은 기능별 패키지로 나누고 컨트롤러가 HTTP 요청을, 서비스가 처리 규칙과 DB 작업을 맡습니다.

## 로컬 실행

> 새 PC(집 PC 등)에서 처음부터 똑같이 맞출 때는 **[개발 환경 설정 통합 안내](docs/home-development-setup.md)** 하나만 따르면 됩니다. 공통 인증 서버 설정까지 포함합니다.

Java 21과 Node.js 24.22.1 이상(24 LTS 계열)을 사용합니다. 프런트 패키지는 최초 실행 전에 `frontend` 폴더에서 `npm ci`로 설치합니다. IntelliJ에서 저장소 루트를 Gradle 프로젝트로 열고 맛다공 서버를 실행합니다.

```powershell
.\gradlew.bat :matdagong-api:bootRun
```

맛다공 서버는 루트 `.env`의 `PLACE_DB_*`로 장소 DB에, `COMMUNITY_DB_*`로 커뮤니티 DB에 따로 연결합니다(공유 Neon DB, 로컬 PostgreSQL·Docker 설정은 두지 않음). 스키마는 모듈마다 자기 DB에 Flyway로 적용합니다(장소 `db/migration/place`, 커뮤니티 `db/migration/community`). 공통 로그인 화면 개발 서버(5840)와 인증 API(4840)를 실행한 뒤, 맛다공 저장소 루트에서 `npm run dev`를 실행하고 `http://localhost:5845/`에 접속합니다. 로그인 테스트에는 `localhost`를 사용해야 PKCE 상태와 callback 주소가 같은 브라우저 origin으로 유지됩니다. 관리자 화면까지 볼 때는 `dagong-admin`의 관리자 서버(4842)와 화면(5842)도 켭니다([dagong-admin README](https://github.com/DanielKim84/dagong-admin)).

맛다공 서버는 루트 `.env`에서 다음 값도 읽습니다. 값의 형식은 `.env.example`을 참고합니다.

| 설정                 | 설명                                                                                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `KAKAO_REST_API_KEY` | 가게 기본정보를 카카오 Local API로 다시 확인합니다. 비우면 확인하지 않습니다. 자세한 내용은 [카카오 지도 설정](docs/kakao-map-setup.md)을 참고합니다. |

백엔드 테스트는 저장소 루트에서 실행합니다. DB 통합 테스트는 embedded PostgreSQL로 Flyway 스키마를 적용하고, 루트 `.env`가 있으면(회사 PC) Neon 테스트 전용 DB `matdagong_test`를 씁니다(`backend/README.md` 테스트).

```powershell
.\gradlew.bat test
```

포트는 운영에서도 도는 API 서버가 48xx, 개발 때만 쓰는 화면 서버(Vite)가 58xx입니다. 끝자리가 같으면 같은 서비스라 아래 표는 서비스마다 API와 화면을 붙여 적습니다.

| 서비스                       | 서버                | 포트 | 하는 일                                               |
| ---------------------------- | ------------------- | ---: | ----------------------------------------------------- |
| 공통 로그인 (`dagong-auth`)  | 인증 API            | 4840 | 공통 로그인과 계정(맛다공·관리자 화면 로그인)         |
|                              | 로그인 화면(개발용) | 5840 | 공통 로그인 화면                                      |
| 다공 관리자 (`dagong-admin`) | 관리자 API          | 4842 | 관리자 토큰 확인, 서비스 관리자 API로 전달            |
|                              | 관리자 화면(개발용) | 5842 | 사진·신고·태그·제보 처리, 운영 설정, 사용자 관리·현황 |
| 맛다공 (이 저장소)           | `matdagong-api`     | 4845 | 맛다공 API 전체(장소·커뮤니티 모듈)                   |
|                              | 앱 화면(개발용)     | 5845 | 맛다공 사용자 화면(`/api`·`/media`를 4845로 넘김)     |
| 다공 포인트 (추후)           | `dagong-point` API  | 4841 | 아직 없음. 맛다공·여다공이 함께 쓸 공통 포인트        |

경로·모듈 구성과 요청 크기 한도는 [백엔드](backend/README.md)에 있습니다.

## 배포

아직 운영 서버를 정하지 않아 준비된 것만 적습니다(남은 일은 [할 일 목록](docs/roadmap.md) 출시 준비).

- **API 서버**: 루트에서 `.\gradlew.bat :matdagong-api:bootJar`를 실행하면 `backend/matdagong-api/build/libs/matdagong.jar`가 만들어지고, 루트 `Dockerfile`이 이 jar로 이미지를 만듭니다. DB·인증 서버 주소는 실행할 때 환경 변수로 줍니다(DB · 카카오 키 이름은 `.env.example`, 인증 서버 주소 `AUTH_ISSUER`와 필요하면 `AUTH_CLIENT_ID` · `AUTH_ADMIN_CLIENT_ID` · `SERVER_PORT`는 `backend/matdagong-api`의 `application.yml`).
- **화면**: `frontend`에서 `npm run build`를 실행하면 `frontend/dist`에 정적 파일이 만들어집니다. 화면 코드는 화면마다 따로 받도록 나뉘어 있습니다. 이 파일을 내줄 웹 서버는 `/api`·`/media`를 맛다공 서버로, `/oauth2`·`/auth-api`를 인증 서버로 넘기고(개발 서버 `frontend/vite.config.ts`의 proxy와 같게), 공유 주소 `/place/<id>`·`/taster/<id>`에도 `index.html`을 돌려줘야 합니다.

## 기능 상태

- 지도 화면은 장소 모듈의 인증된 검색·상세 API를 사용합니다. 화면 개발용 샘플 장소·더미 계정은 두지 않으며, 카카오 장소를 선택해 저장한 장소와 맛객별 추천 이유·메뉴·태그·방문 조건·사진은 장소 DB에 저장합니다. 한 장소에 여러 맛객의 기록을 연결하고 공개 기록은 지도와 상세에 함께 표시합니다.
- 비공개 기록은 작성자에게만 보입니다. 하트(가볼 곳), 다녀온 곳(빠른 저장·기록한 적 있는 곳), 별로였던 곳, 빠른 저장, 최근 본 장소(15일, 최대 30곳)도 계정별로 서버에 저장합니다. 화면 규칙은 [현재 UI 기준](docs/ui/current-design.md)에 있습니다.
- 빠른 저장과 새 기록은 기기 위치가 가게 1km 안일 때만 받습니다(다녀온 곳은 위치 없이 기록 가능). 자세한 기준은 [직접 다녀온 곳 확인](docs/api-boundaries.md#직접-다녀온-곳-확인)에 있습니다.
- 기록 작성자 이름·캐릭터는 요청 본문이 아니라 커뮤니티 프로필에서 가져옵니다. 여러 맛객이 함께 쓰는 가게 기본정보는 카카오 Local API로 확인된 값일 때만 갱신하고, 확인하지 못하면 새 가게일 때만 요청 값으로 저장합니다.
- 기록 사진과 메뉴 사진은 응답 JSON에 넣지 않고 `/media/...` 주소로 내려줍니다. 사진 주소는 공개·나만 보기 기록 모두 서명 없는 고정 주소이고, 나만 보기 기록의 사진 주소는 작성자에게 가는 응답에만 담깁니다.
- 프로필·배경 이미지, 소개, 취향 태그(공개)와 나만 보는 피하고 싶은 조건, 구독은 커뮤니티 DB에 저장합니다. 배경 사진은 맛객마다 최대 10장까지 등록합니다. 유료 구독은 정식 결제 전이라 0원으로 받습니다([유료 구독·결제 기준](docs/subscription-payment.md)).
- 알림은 서버가 만듭니다. 화면은 알림 만들기를 따로 요청하지 않고, 장소 모듈이 기록을 저장한 뒤 `RecordNotifier`로 알리면 커뮤니티 모듈(`RecordNotifierAdapter`)이 기록 완료 알림과(처음 공개된 기록이면) 구독자 알림을 저장합니다. 맛집 정보 제보의 메뉴·가격도 같은 길로 그 기록의 맛객에게 "확인하고 고쳐 주세요" 알림을 만듭니다. 새 구독자 알림은 구독 신청 시 만들어지며, 알림은 운영 설정에서 정한 보관 기간(처음 90일)이 지나면 정리됩니다.
- 맛다공 첫 진입은 공통 인증 서버에 Authorization Code + PKCE 로그인을 요청합니다. 로그인하지 않았다면 공통 로그인 화면으로 이동하고, 인증·동의가 끝나면 `/auth/callback`에서 코드를 교환한 뒤 맛다공 홈으로 돌아옵니다. 새 카카오·네이버 계정은 첫 인증 때 공통 계정으로 생성됩니다.
- 공유 링크로 연 맛집 상세·맛객 프로필은 로그인 없이 볼 수 있습니다(`/api/v1/public/**`, 공개 기록만). 하트·구독·신고를 누르면 가입 안내가 뜹니다([로그인 없이 보기](docs/api-boundaries.md#로그인-없이-보기)).
- 신고가 쌓여 가려진 맛객은 나 탭에서 안내를 보고 이의 신청을 할 수 있습니다. 신고·이의 신청·사진 가리기·태그 요청·가게 제보는 다공 관리자(`dagong-admin`)에서 처리하고, 맛다공 서버의 관리자 API(`/api/v1/admin/**`)가 관리자 토큰만 받습니다. 사용자 관리(닉네임·이메일로 찾기, 계정 막기·풀기 — 맛다공만·다공 전체, 관리자 권한 주기·빼기)와 사용자 현황도 다공 관리자에서 봅니다([사용자 관리](docs/api-boundaries.md#사용자-관리)).
- 관리자가 운영 중에 바꾸는 값(신고 기준, 피하고 싶은 조건 안내, 알림, 운영자 정보, 구독 상품, 약관, 태그 분류별 고를 수와 순서)은 DB에 두고 관리자 "운영 설정"·"태그 관리"에서 고칩니다. 앱은 공통 정보(태그 사전·안내 문장·구독 상품)를 앱을 열 때 한 번만 받고, 약관은 화면을 열 때마다 받습니다.
- 바뀌지 않는 규칙(글자 수·개수 한도, 사진 형식, 방문 확인 거리, 카페 판정 낱말, 가려진 맛객 이름)은 `shared/app-rules.json` 한 곳에 두고 화면(`models/appRules.ts`)과 서버(빌드 때 만드는 `AppRules`)가 함께 읽습니다.
- 포인트는 아직 없고 포인트 지갑 화면만 "준비 중"으로 남겨 두었습니다([포인트 원장 기준](docs/point-security.md)).

## 화면과 도메인 문서

- [개발 환경 설정 통합 안내 (다른 PC에서 똑같이 세팅)](docs/home-development-setup.md)
- [코딩 스타일 (세 저장소 공통, 서식 도구와 규칙)](docs/coding-style.md)
- [AI 작업 지침](AGENTS.md)
- [프런트엔드 구조](docs/frontend-structure.md)
- [현재 UI 기준](docs/ui/current-design.md), [테마 관리](docs/ui/theming.md)
- [백엔드](backend/README.md)
- [도메인 및 API 경계](docs/api-boundaries.md)
- [카카오 지도·장소 연동](docs/kakao-map-setup.md)
- [유료 구독·결제 기준](docs/subscription-payment.md), [포인트 원장 기준](docs/point-security.md)
- [서비스 방향과 기획 원칙](docs/service-direction.md), [할 일 목록](docs/roadmap.md), [만들 기능 기획](docs/planned-features.md)
