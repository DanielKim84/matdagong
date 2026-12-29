# 서비스 소개 사진 새로 만들기 (출시 · 앱 스토어용)

2026-12-15 사용자 요청: 소개(보드 03)는 앱을 처음 열면 보이는 화면이고 앱 스토어 화면으로도 쓸 수 있으니, 사진을 보드 모양 그대로 깔끔한 사진으로 바꿉니다.

## 지금 상태와 남은 일

- 끝(2026-12-15): 1~3쪽 큰 사진을 새 사진 `ramen-hd.jpg` · `steak-hd.jpg` · `stew-hd.jpg`로 바꿨습니다.
- 끝(2026-12-29): 나머지를 모두 바꿨습니다. 4~6쪽 큰 사진은 `table-hd.jpg` · `map-records-hd.jpg` · `room-hd.jpg`(옛 `table.jpg` · `map-records.jpg` · `room.jpg`는 지움), 카드 안 작은 사진 전부와 1쪽 불빛 `ramen-scene.jpg`, 새 파일 `visit-3.jpg` · `subscriber-1.jpg` · `subscriber-2.jpg`, 공통 로그인 화면의 `login-bibimbap.jpg`(1536×768)입니다. 원본 PNG 21장은 저장소 밖 `C:\workspace\_backup\matdagong-intro-originals`로 옮겼습니다.
- 남은 일: 없습니다. 아래는 사진을 다시 만들 때 쓰는 기록입니다("왜 새로 만들어야 하나"는 바꾸기 전 상태 설명).

## 왜 새로 만들어야 하나

- 남은 소개 사진은 H안 보드 그림(`H-flow-applied.png`, 1536×1024에 휴대폰 다섯 대)에서 잘라 냈습니다(보드에 없는 4 · 6쪽은 아래). 보드는 화면 다섯 장을 그림 한 장으로 만든 것이라 사진 원본이 따로 없습니다.
- 그래서 남은 큰 사진도 원래 폭이 300px 안팎입니다. 이를 576px로 키워 두었지만 휴대폰(가로 1170px 안팎)이나 앱 스토어 화면(가로 1290px)에서는 흐리게 보입니다.
- 보드에 없는 4쪽과 6쪽은 우리 테스트 이미지를 씁니다.
  - 4쪽 큰 사진 `table.jpg`와 카페 줄 `nearby-cafe.jpg`는 기본 배경 그림에서, 닭갈비 줄 `nearby-dakgalbi.jpg`는 예시 음식 그림에서 잘랐습니다.
  - 6쪽 구독자 사진은 기본 프로필 캐릭터입니다.
- 3쪽 세 번째 방문 줄은 2쪽 비빔밥 사진(`pick-1.jpg`)을 함께 씁니다. 보드에서는 밤의 가게 앞 사진입니다.

## 만드는 방법

1. 아래 그림마다 이미지 생성 도구(보드를 만든 ChatGPT 이미지 등)에 "공통 조건"과 그 그림의 설명을 함께 넣어 만듭니다. 실제 사람이나 가게가 아닌 생성 이미지여야 합니다.
2. 만든 파일을 `frontend/public/assets/content/intro/new/`에 넣습니다. 지금 받아 둔 파일은 아래 표의 이름에서 `-`를 `_`로, 확장자를 `.png`로 쓴 이름입니다(`thumb_ad.png` · `taster_minji.png` · `pick_1.png` 등). 큰 사진은 `table_hero.png` · `map_hero.png` · `room_hero.png`(이미 적용한 1~3쪽 원본은 `ramen_hero.png` · `steak_hero.png` · `stew_hero.png`)이고 로그인 화면용 `login_bibimbap.png`도 함께 있습니다. 아직 앱에 적용하기 전입니다.
3. 넣은 원본은 Claude가 화면 비율로 잘라 `이름-hd.jpg`로 저장하고, 원본(장당 2MB 안팎)은 배포에 섞이지 않게 저장소 밖 `C:\workspace\_backup\matdagong-intro-originals`로 옮깁니다. 화면 비율에 맞게 자르고 용량을 줄여 지금 파일과 바꾸는 일은 Claude가 합니다. 파일 이름이 바뀌면 브라우저가 옛 사진을 쓰지 않습니다.

### 공통 조건(모든 그림에 붙임)

> Photorealistic food photography for a bright Korean restaurant-discovery app. Warm natural daylight, soft shallow depth of field, clean and appetizing, bright airy tones (no dark or moody look), no text, no logos, no watermarks, no hands unless stated. Generated scene, not a real restaurant or real person.

### 쪽마다 큰 사진(글 아래 화면 폭 사진, 뒤에 흐리게도 깔림)

만들 크기는 세로 1536 × 가로 1024입니다. 위쪽 3분의 1은 제목이 올라가니 흐린 배경만 두고, 음식은 아래쪽 가운데에서 오른쪽으로 둡니다(보드 구도).

| 파일              | 쪽  | 내용(보드 그대로)                                                                                    |
| ----------------- | --- | ---------------------------------------------------------------------------------------------------- |
| `table.jpg`       | 4   | 한식 한상(가운데 찌개, 둘레에 반찬 여러 접시, 밥 두 공기), 밝은 가게 안 창가                         |
| `map-records.jpg` | 5   | 사진이 아닌 밝은 지도 그림(연한 회색 길, 파란 강 한 줄기, 초록 공원). 마커는 앱이 그리므로 넣지 않음 |
| `room.jpg`        | 6   | 햇빛 드는 밝은 카페 · 식당 안(나무 탁자, 화분, 창), 사람 없음                                        |

### 카드 안 작은 사진

만들 크기는 정사각 1024 × 1024입니다. 앱이 카드 칸 비율로 가운데를 자릅니다.

| 파일                  | 쪽  | 내용                                                                                            |
| --------------------- | --- | ----------------------------------------------------------------------------------------------- |
| `thumb-ad.jpg`        | 1   | 광고처럼 보이는 지나치게 보정된 음식 사진(앱이 흐리게 처리하니 무엇이든 됨)                     |
| `thumb-real.jpg`      | 1   | 김이 나는 라멘 한 그릇을 위에서 본 평범한 방문 사진                                             |
| `taster-minji.jpg`    | 2·4 | 20대 후반 한국 여성의 밝은 프로필 사진, 어깨 위까지, 자연스러운 미소, 흰 · 연한 배경(생성 인물) |
| `pick-1.jpg`          | 2   | 돌솥비빔밥(달걀 노른자 가운데)                                                                  |
| `pick-2.jpg`          | 2   | 토마토 파스타 한 접시                                                                           |
| `pick-3.jpg`          | 2   | 저녁 불빛이 켜진 작은 식당 앞모습                                                               |
| `visit-1.jpg`         | 3   | 낮의 아담한 식당 앞모습(나무 간판 자리, 글자 없음)                                              |
| `visit-2.jpg`         | 3   | 칼국수 · 국수 한 그릇                                                                           |
| `visit-3.jpg`         | 3   | 밤에 따뜻한 불빛이 켜진 식당 앞모습(보드 3번째 방문). 새로 만드는 파일                          |
| `nearby-dakgalbi.jpg` | 4   | 철판 닭갈비(양배추, 떡, 고추)                                                                   |
| `nearby-cafe.jpg`     | 4   | 창가 자리의 라테와 조각 케이크                                                                  |
| `place-yukmi.jpg`     | 5   | 숯불에 구운 소고기 몇 점과 꽈리고추                                                             |
| `subscriber-1.jpg`    | 6   | 30대 한국 남성 프로필 사진(생성 인물). 지금 기본 캐릭터 자리에 씀. 새로 만드는 파일             |
| `subscriber-2.jpg`    | 6   | 20대 한국 여성 프로필 사진(생성 인물, 민지와 다른 사람). 새로 만드는 파일                       |

1쪽 제목 오른쪽 뒤의 불빛(`ramen-scene.jpg`)은 아직 보드에서 잘라 낸 것이라, 새 라멘 원본(`C:\workspace\_backup\matdagong-intro-originals`)의 뒤쪽 가게 불빛을 잘라 다시 만듭니다.

## 바꾼 뒤 할 일

- `frontend/public/assets/README.md` 소개 사진 설명과 [보드와 다른 점](../board-gaps.md)의 서비스 소개(03) 항목 "나머지 사진은 아직 H안 보드에서 잘라 쓴 것이라 출시 전에 바꿉니다"를 고칩니다.
- 공통 로그인(dagong-auth) 로그인 화면의 비빔밥 사진(`login-bibimbap.jpg`, 768×392)도 보드에서 잘라 낸 것이라 같은 방법으로 바꿉니다. 크기는 가로 1536 × 세로 1024이고, 돌솥비빔밥을 비스듬히 위에서 보며 뒤에 반찬이 흐리게 보이게 합니다.
