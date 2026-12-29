# 테마 구조

현재 앱은 밝은 브랜드 A 기본 테마 하나만 사용합니다. 실제 화면 색을 바꿀 필요가 생길 때를 위해 토큰 구조만 유지하며, 시즌 테마·기간 예약·미리보기 테마는 두지 않습니다.

## 파일 역할

```text
frontend/src/theme/
├─ index.css          테마 CSS 진입점
├─ fonts.css          앱 글꼴 가족 Matdagong(보통=티머니 둥근바람, 굵게=주아), 소개 보조 설명 전용 MatdagongIntroBody(나눔스퀘어라운드 Bold)
├─ base.css           화면에서 쓰는 의미 토큰과 기본 글꼴
├─ themes/
│  └─ default.css     기본 팔레트·글꼴·반경 토큰
├─ themes.ts          사용 가능한 테마와 브라우저 상단 색
└─ applyTheme.ts      빌드 설정을 읽어 data-theme 적용
```

- `themes/default.css`는 색 계열과 반경 값을 관리합니다.
- `base.css`는 `--color-primary`, `--color-surface`, `--color-ink`처럼 화면 역할을 나타내는 토큰을 팔레트에 연결합니다.
- `base.css`의 크기 토큰(`--control-height`·`--control-font` 기본 버튼, `--option-height`·`--option-title-font`·`--option-text-font` 고르기 줄, `--pill-height`·`--pill-font` 칩, `--row-title-font` 목록 줄 제목, `--icon-stroke` 선 아이콘 굵기, `--screen-gutter` 화면 좌우 여백, `--list-chip-*` 목록 거르기 칩 폭, `--card-pill-*` 카드 안 알약, `--card-action-*` 카드 안 동작 버튼)은 공용 부품(`styles/screens/ui.css`)과 영역 CSS가 읽습니다. 상태 뱃지 색(`--badge-public-*` 공개 · `--badge-private-*` 나만 보기 · `--badge-visited-*` 다녀온 곳 · `--badge-wish-*` 가볼 곳)도 `base.css`에서 팔레트에 연결해, 공개 범위 알약·기록 완료 배지·맛집 상세 관계 알약·목록 상태 알약·내 지도 이름표가 함께 바뀝니다(2026-12-04). 앱 전체를 더 크게·작게 할 때나 테마마다 다르게 할 때 화면 CSS가 아니라 이 값만 바꿉니다. 글꼴 굵기 600~900은 같은 주아 한 굵기라 강조는 굵기가 아니라 크기·색으로 합니다.
- 강조색(`--color-primary`, `--color-primary-strong`)은 보드의 쨍한 코랄 `brand-500`(#ef365b) 하나입니다. 진한 빨강(600·700)은 칙칙해 보여 강조에 쓰지 않고 뜻이 다른 곳에만 씁니다: `brand-600`은 오류 글자(`--color-danger`)뿐이고, `brand-700`은 오류 상자(`.r-error-box`)·"별로였어요" 알약·지도 마커 테두리에만 씁니다.
- 화면 CSS는 직접 색을 지정하기보다 의미 토큰을 사용합니다. 현재 기본 화면 배치 규칙은 `styles/screens/`에 둡니다.
- `applyTheme.ts`는 `VITE_APP_THEME`가 등록된 테마 ID일 때 적용하고, 그 외에는 기본 테마를 씁니다. 현재는 기본 테마만 등록되어 있습니다.

## 나중에 테마를 추가할 때

1. `themes/<id>.css`를 만들고 `[data-theme="<id>"]` 범위에서 바뀌는 색 계열·글꼴·반경 토큰만 정의합니다. 정의하지 않은 토큰은 기본값을 이어 씁니다.
2. `index.css`에서 새 테마 파일을 `base.css`보다 먼저 불러옵니다.
3. `themes.ts`의 `THEMES`에 ID와 브라우저 상단 색을 등록합니다.
4. 필요하면 개발 환경의 `VITE_APP_THEME=<id>`로 확인합니다. 등록하지 않은 ID는 기본 테마로 처리됩니다.

대비와 색의 역할은 [현재 UI 기준](current-design.md#색-역할)을 따릅니다. 테마를 추가할 때 화면별 CSS를 복사하거나 기존 화면 스타일을 고치지 않고 토큰만 조정합니다.
