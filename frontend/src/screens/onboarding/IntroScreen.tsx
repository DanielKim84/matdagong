import { useEffect, type CSSProperties, type ReactNode } from "react";
import Icon from "../../components/Icon";
import { useFitZoom } from "../../hooks/useFitZoom";
import { useHistoryStep } from "../../hooks/useHistoryStep";
import { useSwipe } from "../../hooks/useSwipe";
import { NearbyCards, PlaceCard, RecordCards, ReviewCards, TasterCard, VisitCards } from "./IntroCards";

type Slide = {
  key: string;
  /** 제목 줄들. <mark>로 감싼 부분이 강조색입니다. */
  title: ReactNode[];
  body: string[];
  /** 제목 아래 화면 폭 사진. width·height는 파일 크기로, 비율을 지켜 확대 없이 폭에 맞춥니다. */
  photo: { src: string; width: number; height: number };
  /** 제목 오른쪽 뒤에 비치는 가게 안 풍경(H안 1쪽의 불빛). 없으면 흐린 사진 바탕만 둡니다. */
  scene?: string;
  cards: ReactNode;
};

const PHOTO = "/assets/content/intro";

/**
 * 소개 여섯 쪽(H안 다섯 쪽 내용, 기준 그림 docs/ui/proposals/intro/H-flow-applied.png)에, 3쪽과 지도 쪽 사이에 서비스 핵심
 * "믿는 맛객이 다녀온 곳이면 후기를 찾아 헤매지 않고 바로 간다"는 쪽(nearby, H안에 없음)을 같은 틀로 더했습니다.
 * 사진은 H안 보드에서 쪽마다 사진이 보이던 영역을 잘라 낸 파일이라 구도(그릇이 한쪽으로 비킨 모습)가 H안과 같습니다.
 */
const SLIDES: Slide[] = [
  {
    key: "review",
    title: ["이 리뷰,", <mark key="ad">광고일까?</mark>, <mark key="sponsor">협찬일까?</mark>],
    body: ["맛다공은 헷갈리는 리뷰 속에서", "진짜 방문 후기를 찾아드려요."],
    photo: { src: `${PHOTO}/ramen-hd.jpg`, width: 1024, height: 661 },
    scene: `${PHOTO}/ramen-scene.jpg`,
    cards: <ReviewCards />,
  },
  {
    key: "taster",
    title: [
      "입맛 맞는",
      <>
        <mark>맛객</mark>을 찾아요
      </>,
    ],
    body: ["내 입맛과 비슷한 맛객을 찾아", "믿고 참고할 수 있어요."],
    photo: { src: `${PHOTO}/steak-hd.jpg`, width: 1024, height: 590 },
    cards: <TasterCard />,
  },
  {
    key: "trust",
    title: ["가볼수록", <mark key="trust">믿음이 쌓여요</mark>],
    body: [
      "맛객의 맛집 리스트를 보고,",
      "그 맛집들을 직접 다녀와 좋은 경험이",
      "쌓일수록 더 믿을 수 있는 맛객이 돼요.",
    ],
    photo: { src: `${PHOTO}/stew-hd.jpg`, width: 1024, height: 505 },
    cards: <VisitCards />,
  },
  {
    key: "nearby",
    title: ["믿는 맛객이", "다녀온 곳이면", <mark key="go">바로 출발</mark>],
    body: ["여기저기 후기를 찾아볼 필요 없이", "내 주변 믿는 맛객의 맛집과 카페로", "편하게 다녀올 수 있어요."],
    photo: { src: `${PHOTO}/table-hd.jpg`, width: 1024, height: 683 },
    cards: <NearbyCards />,
  },
  {
    key: "map",
    title: [
      "지도에는",
      <>
        맛객의 <mark>진짜</mark>
      </>,
      <>
        <mark>기록</mark>만
      </>,
    ],
    body: ["내 주변 지도에서 맛객들이", "실제로 다녀온 진짜 방문 기록만", "볼 수 있어요."],
    photo: { src: `${PHOTO}/map-records-hd.jpg`, width: 1024, height: 796 },
    cards: <PlaceCard />,
  },
  {
    key: "record",
    title: ["좋아하는 곳을", "기록하고", <mark key="earn">수익으로</mark>],
    body: ["내가 좋아하는 맛집을 기록하고,", "내 기록을 구독하는 팬들로부터", "구독 수익도 얻을 수 있어요."],
    photo: { src: `${PHOTO}/room-hd.jpg`, width: 1024, height: 384 },
    cards: <RecordCards />,
  },
];

/**
 * 첫 실행과 설정의 "맛다공 앱 소개"에서 함께 쓰는 서비스 소개입니다(H안 내용).
 * 쪽마다 화면 전체에 그 쪽 사진을 흐리게 깔고, 큰 제목·설명 아래로 같은 사진을 선명하게 두되 위쪽은 설명 뒤까지 올라가 은은하게
 * 비치게 합니다. 사진 아래쪽에 앱 모양 카드가 걸치고 → 점 → 버튼입니다.
 * 첫 쪽은 맨 위 자기 줄에 입체 가로 로고와 "건너뛰기 · 다음", 2쪽부터 뒤로 버튼과 "다음", 마지막 쪽은 "맛다공 시작하기"입니다.
 * 건너뛰기는 남은 쪽을 보지 않고 바로 시작합니다.
 */
export default function IntroScreen({ onComplete }: { onComplete: () => void }) {
  const fitZoom = useFitZoom();
  const lastIndex = SLIDES.length - 1;
  // 쪽마다 이동 기록을 쌓아 휴대폰·브라우저 뒤로가기도 앞 쪽으로 돌아갑니다(첫 쪽에서는 앞 화면으로).
  const { step: index, move, finish } = useHistoryStep("intro", lastIndex);
  const isFirst = index === 0;
  const isLast = index === lastIndex;
  const swipe = useSwipe({ onLeft: () => move(1), onRight: () => move(-1) });

  // 키보드 좌우 화살표로도 소개를 넘깁니다.
  useEffect(() => {
    const moveByArrow = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") move(1);
      if (event.key === "ArrowLeft") move(-1);
    };
    window.addEventListener("keydown", moveByArrow);
    return () => window.removeEventListener("keydown", moveByArrow);
  }, [move]);

  return (
    <main className="r-screen r-onboarding r-intro" aria-label="맛다공 소개" style={fitZoom} {...swipe}>
      {/* H안처럼 쪽마다 사진이 화면 전체(로고·제목·버튼 뒤)에 흐리고 은은하게 깔립니다. 지금 쪽 사진만 보이고 넘길 때 바뀝니다. */}
      <div className="r-intro__backdrop" aria-hidden="true">
        {SLIDES.map((item, position) => (
          <img key={item.key} src={item.photo.src} alt="" className={position === index ? "is-on" : ""} />
        ))}
        {SLIDES.map(
          (item, position) =>
            item.scene && (
              <img
                key={`${item.key}-scene`}
                src={item.scene}
                alt=""
                className={`r-intro__scene ${position === index ? "is-on" : ""}`}
              />
            ),
        )}
      </div>
      <header className={`r-intro__top ${isFirst ? "is-first" : ""}`}>
        {isFirst ? (
          <img className="r-intro__logo" src="/assets/brand/brand-logo.png" alt="맛다공" width="2172" height="724" />
        ) : (
          <button type="button" className="r-icon-button" onClick={() => move(-1)} aria-label="이전 소개">
            <Icon name="back" />
          </button>
        )}
      </header>

      <span className="visually-hidden" aria-live="polite">
        {`${SLIDES.length}장 중 ${index + 1}장`}
      </span>
      <div className="r-intro__viewport">
        <div className="r-intro__track" style={{ transform: `translateX(${-index * 100}%)` }}>
          {SLIDES.map((item, position) => {
            const isCurrent = position === index;
            return (
              <section
                key={item.key}
                className={`r-intro__slide r-intro__slide--${item.key}`}
                aria-hidden={!isCurrent}
                inert={!isCurrent}
                aria-label={`${SLIDES.length}장 중 ${position + 1}장`}
              >
                <div className="r-intro__copy">
                  <h1>
                    {item.title.map((line, lineIndex) => (
                      <span key={lineIndex}>{line}</span>
                    ))}
                  </h1>
                  <p>
                    {item.body.map((line, lineIndex) => (
                      <span key={lineIndex}>{line}</span>
                    ))}
                  </p>
                </div>
                <img
                  className="r-intro__photo"
                  src={item.photo.src}
                  alt=""
                  width={item.photo.width}
                  height={item.photo.height}
                  style={{ "--intro-photo-ratio": item.photo.height / item.photo.width } as CSSProperties}
                />
                <div className="r-intro__cards" aria-hidden="true">
                  {item.cards}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      <div className="r-onboarding-footer r-intro__footer">
        <div className="r-intro__dots" aria-hidden="true">
          {SLIDES.map((item, dot) => (
            <span key={item.key} className={dot === index ? "is-on" : ""} />
          ))}
        </div>
        <div className="r-intro__actions">
          {isFirst && (
            <button type="button" className="r-button r-button--secondary" onClick={onComplete}>
              건너뛰기
            </button>
          )}
          <button
            type="button"
            className="r-button r-button--primary r-button--block"
            onClick={() => (isLast ? finish(onComplete) : move(1))}
          >
            {isLast ? "맛다공 시작하기" : "다음"}
          </button>
        </div>
      </div>
    </main>
  );
}
