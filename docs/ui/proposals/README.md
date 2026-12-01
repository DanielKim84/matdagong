# 맛다공 UI/UX 화면 보드

화면 보드 18장(화면 73개, 보드 03 서비스 소개만 5쪽)과 전달 자료입니다. 보드 11~18은 다듬기를 마친 뒤 실제 앱 화면을 찍어 다시 만들었고(2026-12-01), 01~10은 아직 2026-11-18 시안입니다. 02~10도 [할 일 목록](../../roadmap.md) 1장 순서대로 다듬을 때마다 실제 화면으로 다시 만듭니다. 시안과 다르게 둔 곳은 [보드와 다른 점](board-gaps.md)에 적습니다.

## 프로젝트 내 보관 위치

이 폴더는 앱 런타임에서 읽지 않는 화면 보드와 전달 자료를 보관합니다. UI 규칙은 [현재 UI 기준](../current-design.md)과 [테마 문서](../theming.md)에 있고, 앱의 현재 동작은 코드가 기준입니다. 이 폴더는 규칙 문서나 백업이 아닙니다.

- [HTML 열람본](index.html): 화면 보드 확대·검색과 화면별 설명
- [PDF 전달본](matdagong-uiux-handoff.pdf): 회의·전달·인쇄용
- [화면별 설명 목록](screens.json): 73개 화면/상태의 ID·목적·주요 동작·동작 기준·주소·코드 위치. 보드 제목·이름표도 여기서 읽습니다
- `boards/`: 보드 PNG. 기획서나 디자인 문서에 그대로 넣을 수 있습니다
- [앱 소개 기준 그림 · H안 수정본](intro/H-flow-applied.png)([설명](intro/README.md)): 앱 서비스 소개(IntroScreen)의 기준(2026-11-24)
- [기능 단계에서 화면과 다르게 둔 곳](board-gaps.md), 프로필 편집 태그 사전 기준 [taste-tag-catalog-v2.md](taste-tag-catalog-v2.md)(커뮤니티 V49 마이그레이션이 이 경로를 가리킴)
- [현재 브랜드 원본과 사용 기준](../../../frontend/public/assets/brand/README.md): 아이콘·로고·배너·브랜드 사용 보드·캐릭터 소개판

## 보는 순서

1. `index.html`을 열어 18개 화면 보드를 확대하고 화면별 설명을 확인합니다.
2. `matdagong-uiux-handoff.pdf`는 회의·전달·인쇄용입니다.
3. 화면 ID(예: 13-03)로 [현재 UI 기준](../current-design.md)과 코드 주석을 찾습니다. 코드 확인 링크는 저장소 안에서 열 때 씁니다.

## 범위

- 5개 하단 탭, 공통 계정/서비스 구분, 저장·방문·기록의 의미, 공개/비공개, 맛객별 기록 경계를 지킵니다.
- 실제 화면으로 만든 보드(11~18)의 사람·가게·사진·수는 캡처용 예시 데이터이고, 지도 바탕과 동네 이름만 실제 카카오 지도입니다.
- 01~10 시안 속 인물·장소·점수·수량도 문서용 예시이고, 이미지 속 작은 문구보다 화면 설명과 코드의 동작이 기준입니다.
- 유료 구독은 정식 결제 전까지 0원으로 받고 정산·교환·후원은 연결되지 않았습니다. 정책 문서는 법률 검토 전 초안입니다.

## 보드 다시 만들기

보드는 실제 앱을 예시 데이터로 띄워 찍습니다. 로그인·서버·DB 없이 개발용 화면 서버(5845)만 있으면 됩니다.

1. 개발용 화면 서버를 띄우고 `http://localhost:5845/board-capture/#<화면>`을 엽니다(예: `#drafts`, `#profile-edit/taste`). 이 페이지(`frontend/board-capture/`)는 실제 `App`을 그리되 서버 응답·현재 위치·카카오 가게 검색만 `capture.tsx`의 예시 데이터로 바꿉니다. 맛객·내 프로필 사진과 이름에 맞는 메뉴 사진은 `frontend/board-capture/photos/`의 생성 이미지(실제 인물·가게 아님)이고, 일부 맛객은 실제 서비스처럼 음식 사진을 프로필로 씁니다. 위치 거부는 `?loc=denied`를 붙입니다. 배포 빌드에는 들어가지 않습니다.
2. 브라우저 화면을 390×844로 두고 찍어(2배 해상도 780×1688) 화면 ID 이름(`13-03.jpg`)으로 한 폴더에 모읍니다.
3. `screens.json`의 그 보드 화면 설명을 지금 앱에 맞게 고친 뒤 보드를 합칩니다.

```powershell
powershell -ExecutionPolicy Bypass -File frontend/board-capture/compose-board.ps1 -Board 13 -Shots <캡처 폴더>
```

4. HTML·PDF를 다시 만듭니다. Python 3에 reportlab, Pillow가 있어야 하고 글꼴은 Windows 맑은 고딕입니다.

```powershell
python docs/ui/proposals/build.py
```

전달용 ZIP이 필요하면 `python docs/ui/proposals/package.py`로 만듭니다(이 폴더 자료와 브랜드 자산 사본, 크기가 커서 저장소에 올리지 않음).
