# AI 작업 지침 (맛다공)

Claude Code, Codex 등 AI 도구는 이 저장소에서 작업하기 전에 이 파일을 따릅니다. 사람도 같은 규칙을 따릅니다.

## 먼저 읽을 문서

- 코딩 스타일: [docs/coding-style.md](docs/coding-style.md) — 서식은 도구가 정하고, 이름·구조·주석 규칙은 이 문서를 따릅니다.
- 개발 환경(다른 PC 세팅 포함): [docs/home-development-setup.md](docs/home-development-setup.md)
- 화면 구조: [docs/frontend-structure.md](docs/frontend-structure.md), UI 기준: [docs/ui/current-design.md](docs/ui/current-design.md)
- 모듈·DB·API 경계: [docs/api-boundaries.md](docs/api-boundaries.md), 유료 구독·포인트 규칙: [docs/subscription-payment.md](docs/subscription-payment.md), [docs/point-security.md](docs/point-security.md)
- 서비스 방향·원칙: [docs/service-direction.md](docs/service-direction.md), 할 일 순서: [docs/roadmap.md](docs/roadmap.md), 아직 만들지 않은 기능 기획: [docs/planned-features.md](docs/planned-features.md)
- 현재 브랜드 A의 파일·사용 기준: [브랜드 가이드](frontend/public/assets/brand/README.md). 새 UI 시안도 이 기준을 따릅니다.
- 공통 로그인은 같은 상위 폴더의 `dagong-auth` 저장소입니다.

## 꼭 지킬 것

- 사용자에게 하는 답변·진행 안내·주석·문서는 **한국어**로 씁니다. 작업 중인지 끝났는지 분명히 알립니다.
- 디자인은 밝은 분위기를 유지합니다(다크 계열 제안 금지, 요청이 있을 때만).
- 비밀 값(.env, .env.local, 키 파일)을 출력·커밋하지 않고, `.env.example`에 실제 값을 넣지 않습니다. `.env` 수정은 사용자 허락 후에만.
- 이미 적용된 Flyway 마이그레이션은 고치지 않고 새 버전 파일을 추가합니다.
- 포트(API 4840·4845, 개발용 화면 5840·5845)와 `localhost` 접속 주소를 바꾸지 않습니다. 새 서버도 API는 48xx, 개발용 화면은 58xx로 둡니다(추후 포인트 4841, 관리자 4842). 사용자가 이미 띄운 서버가 있으면 같은 포트로 또 띄우지 않습니다.
- 커밋·푸시는 사용자가 요청할 때만 합니다.
- 새 기능을 제안·기획할 때는 [서비스 방향](docs/service-direction.md)의 원칙과 견주고, 그 문서에서 장기 검토·보류·빼기로 한 기능은 사용자 승인 없이 개발 범위에 넣지 않습니다.

## 정리는 개발하면서 바로

출시 전 서비스라 옛 버전 화면이나 옛 데이터를 맞춰 주는 호환 코드는 두지 않습니다. 정리를 나중으로 미루지 않고 그 작업 안에서 끝냅니다.

- **기능을 없애거나 바꿀 때**: 관련 데이터가 DB에 있는지 먼저 확인하고, 화면·서버·DB(칼럼·CHECK·색인)·문서·테스트까지 같은 작업에서 끝까지 지웁니다. "혹시 몰라" 남기는 분기·필드·주석을 두지 않습니다. 지우고 나서 새로 쓸모없어진 것(그것만 쓰던 함수·스타일·저장소 키 등)도 따라가 지웁니다.
- **응답·요청 필드를 바꿀 때**: 화면이 더 이상 읽지 않는 응답 필드와 부르지 않는 API는 서버에서도 함께 뺍니다. 화면과 서버를 따로 보지 않고 한 흐름으로 확인합니다.
- **새 기능을 만들 때**: 비슷한 함수·SQL·화면 부품이 이미 있는지 먼저 찾아 재사용합니다(공용 목록은 [docs/coding-style.md](docs/coding-style.md) 3·5장). 같은 코드를 두 번째로 쓰게 되면 그 자리에서 공통으로 빼고 공용 목록에 적습니다.
- **주석은 고치기만 하지 않고 채웁니다**: 기능을 추가·변경하면 그 코드뿐 아니라 영향을 받는 다른 쪽 코드(같은 규칙을 지키는 화면·서버·SQL, 같은 값을 맞춰 둔 상수 등)에도 "어디와 맞춰야 하는지·왜 이렇게 하는지"를 주석으로 남깁니다. 바뀐 동작과 어긋난 주석은 고치고, 쓸모없는 주석은 지우고, 설명이 없어 이해하기 어려운 함수·분기·SQL에는 새로 답니다.
- **정리를 요청받으면**: 참조 없는 코드, 아직 불리지만 필요 없는 호환 코드, 아무도 읽지 않는 필드·API, 쓰지도 읽지도 않는 DB 칼럼·값, 낡은 주석·문서와 빠진 주석(전체 코드 기준), 화면 사이 UI/UX·CSS 일관성(같은 역할 부품의 모양·문구·간격, 겹치거나 덮어쓰는 CSS, 안 쓰는 클래스)을 화면·서버·DB에 걸쳐 한 번에 점검합니다.
- **화면은 코드만 읽지 말고 띄워서 봅니다**: 정리할 때와 보드 하나를 다 맞췄을 때는 캡처 페이지(`http://localhost:5845/board-capture/#<화면>`, [보드 다시 만들기](docs/ui/proposals/README.md#보드-다시-만들기))로 실제 화면을 띄워 같은 역할의 화면을 나란히 봅니다. 코드만 봐서는 안 보이는 것을 찾기 위해서입니다: 같은 역할 줄의 글 순서·여백·아이콘, 바뀐 규칙과 어긋난 안내 문구, 실패·빈 목록·권한 거부 상태(저장 실패를 일부러 일으켜 안내가 한 번만 뜨는지 등). 찾은 어긋남은 고치거나 [할 일 목록](docs/roadmap.md) 3장에 적고, 규칙이 바뀌면 그 규칙을 말하는 화면 문구도 함께 찾아 고칩니다.

## 작업을 마치기 전에

```powershell
npm.cmd run format            # 화면 서식 (저장소 루트)
.\gradlew.bat spotlessApply   # Java 서식 (저장소 루트)
cd frontend; npx tsc --noEmit -p .; cd ..
.\gradlew.bat test
```
