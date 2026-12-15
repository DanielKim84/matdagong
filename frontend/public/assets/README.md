# 앱 이미지

- `brand/app-icon.png`: 열린 원형 접시·포크 A안 입체 앱 아이콘.
- `brand/brand-logo.png`: A안 한글 가로 로고. 영문·평면·반전형과 배너의 용도는 [브랜드 가이드](brand/README.md)를 따릅니다.
- `brand/characters/chef.png`: 현재 사용하는 셰프 캐릭터 시트.
- `content/covers/`: 프로필 배경 콘텐츠(기본 배경 네 장면 묶음 `default-covers.jpg`, 5번 `default-cover-5.jpg`, 편집 화면 기본 `profile-cover.jpg`). 화면에 자주 뜨는 그림이라 PNG 대신 JPEG(품질 85)로 둡니다(2026-12-15).
- `content/subscription-offer.jpg`: 구독 선택 화면(보드 16-03) 위 사진. 보드 `docs/ui/proposals/boards/16-subscriptions.png`에서 그대로 잘라 큰 글이 사진에 들어 있습니다(374×192라 조금 흐림, 출시 전 원본 사진으로 바꿈).
- `content/intro/`: 서비스 소개 6장(H안 5쪽 + 4쪽 하나 추가)의 사진 — 쪽마다 큰 사진 `ramen-hd.jpg` · `steak-hd.jpg` · `stew-hd.jpg`(2026-12-15 새로 만든 1024px 사진, 원본은 저장소 밖 `C:\workspace\_backup\matdagong-intro-originals`) · `map-records.jpg` · `room.jpg`(매장 이용 조건 제안 화면 위 사진으로도 씀)와 카드 안 작은 사진(`thumb-ad.jpg`, `thumb-real.jpg`, `taster-minji.jpg`, `pick-1~3.jpg`, `visit-1~2.jpg`, `place-yukmi.jpg`, 1쪽 제목 오른쪽 불빛 `ramen-scene.jpg`). 3쪽 세 번째 맛집 방문 줄은 `pick-1.jpg`를 함께 씁니다. H안에 없는 4쪽(믿는 맛객이 다녀온 곳이면 바로 출발)의 큰 사진 `table.jpg`와 가게 줄 사진 `nearby-cafe.jpg`는 `content/covers/default-covers.png`에서, `nearby-dakgalbi.jpg`는 `content/sample-food/food-photos.png`에서 잘라 만들었습니다. 1~3쪽 큰 사진을 뺀 나머지는 원본이 없어 H안 보드(`docs/ui/proposals/intro/H-flow-applied.png`)나 위 그림에서 잘라 2배로 키운 파일이라 조금 흐립니다. 출시 전에 바꿀 사진과 만드는 방법은 [소개 사진 새로 만들기](../../../docs/ui/proposals/intro/image-prompts.md)에 있습니다. 같은 폴더의 `cold-noodles.jpg`는 태그 제안 화면 띠, `map.svg`는 지도 마커 안내의 작은 지도 그림에 씁니다.
- 소개 이미지는 `IntroScreen.tsx`(큰 사진)와 `IntroCards.tsx`(카드 안 작은 사진)에서 사용합니다. 미가입 계정의 가입 전 소개와 설정의 "맛다공 앱 소개"(`#intro`)로 열립니다. 가입 완료 계정은 시작 시 소개를 건너뜁니다.
- `content/sample-food/`: 사진 없는 장소에 사용하는 음식 사진 시트(`food-photos.jpg`, 네 칸).

브랜드 자료는 [캐릭터·굿즈 소개판](brand/brand-guide.png)과 [로고·색상·여백 사용 가이드](brand/brand-identity.png)를 용도별로 유지합니다. 구버전 비교판은 두지 않습니다.
