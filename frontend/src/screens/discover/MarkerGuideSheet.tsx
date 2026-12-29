import type { ReactNode } from "react";
import { MyPositionMarker, TasterMapMarker } from "../../components/BrandAssets";
import { symbolMarkerHtml, type SymbolMarkerKind } from "../../components/mapMarkerArt";
import Sheet from "../../components/Sheet";
import type { MapMe } from "../../models/map";

type GuideRow = { art: ReactNode; title: string; description: string };
type GuideGroup = { title: string; rows: GuideRow[] };

/** 지도와 같은 기호 마커 원본(고정 SVG 문자열)을 그대로 그립니다. */
function SymbolMarker({ kind }: { kind: SymbolMarkerKind }) {
  return (
    <span
      className={`map-category-marker map-category-marker--${kind}`}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: symbolMarkerHtml(kind) }}
    />
  );
}

/**
 * 지도 마커 안내 시트입니다(아래에서 올라옴). 실제 지도와 같은 모양·크기의 마커를 묶음(작은 제목 + 흰 카드)으로 나눠 이름과 설명을 붙입니다.
 * 보드 05-04의 전체 화면(왼쪽 작은 지도 그림 + 오른쪽 작은 줄)은 "임시 화면 같다"는 의견으로 보드 적용 전 시트 모양으로 되돌렸습니다
 * (2026-12-23 사용자 결정, docs/ui/proposals/board-gaps.md). 정렬은 발견의 올린 목록 위에서 고르므로 여기에는 두지 않습니다.
 * 발견(variant="discover")은 맛객 기록 관계를, 내 지도(variant="mymap")는 가볼 곳·다녀온 곳·내 기록을 설명합니다.
 */
export default function MarkerGuideSheet({
  me,
  variant = "discover",
  onClose,
}: {
  me?: MapMe;
  variant?: "discover" | "mymap";
  onClose: () => void;
}) {
  const others: GuideGroup = {
    title: "그 밖에",
    rows: [
      {
        art: me ? <MyPositionMarker {...me} /> : <span className="position-dot" aria-hidden="true" />,
        title: "내 위치",
        description: "내 캐릭터가 서 있는 곳이에요. 발밑 파란 원이 실제 위치예요.",
      },
    ],
  };
  const discoverGroups: GuideGroup[] = [
    {
      title: "구독 중인 맛객",
      rows: [
        {
          art: <TasterMapMarker kind="subscribed" name="구독 중인 맛객" />,
          title: "구독 중인 맛객",
          description: "하트 표식이 붙은 코랄 핀이에요.",
        },
        {
          art: <TasterMapMarker kind="subscribed" isTrusted name="구독 중인 신뢰 맛객" />,
          title: "구독 중인 신뢰 맛객",
          description: "같은 맛집에서 입맛이 맞아 신뢰가 쌓인 구독 맛객이에요. 하트 대신 별이 붙어요.",
        },
      ],
    },
    {
      title: "구독하지 않은 맛객",
      rows: [
        {
          art: <TasterMapMarker kind="other" name="구독하지 않은 맛객" />,
          title: "구독하지 않은 맛객",
          description: "아직 구독하지 않은 맛객의 기록이에요. 표식 없는 주황 핀이에요.",
        },
        {
          art: <TasterMapMarker kind="other" isTrusted name="구독하지 않은 신뢰 맛객" />,
          title: "구독하지 않은 신뢰 맛객",
          description: "신뢰가 쌓였지만 아직 구독하지 않은 맛객이에요. 주황 별이 붙어요.",
        },
      ],
    },
    others,
  ];
  // 내 지도의 세 갈래(screens/mymap/myMapModel.ts의 MyPlaceCategory)와 같은 묶음·색입니다.
  const myMapGroups: GuideGroup[] = [
    {
      title: "가볼 곳 · 다녀온 곳",
      rows: [
        {
          art: <SymbolMarker kind="liked" />,
          title: "가볼 곳",
          description: "하트를 눌러 저장한 곳이에요. 가 보고 기록하면 내 기록으로 바뀌어요.",
        },
        {
          art: <SymbolMarker kind="visited" />,
          title: "다녀온 곳",
          description: "다녀왔지만 아직 기록을 쓰지 않은 곳이에요(빠른 저장한 곳, 기록을 지운 곳).",
        },
      ],
    },
    {
      title: "내 기록",
      rows: [
        {
          art: <TasterMapMarker kind="own" isPrivate name="나만 보는 내 기록" />,
          title: "내 기록 · 나만 보기",
          description: "자물쇠 표식이 붙은 핀이에요. 나에게만 보여요.",
        },
        {
          art: <TasterMapMarker kind="own" name="공개한 내 기록" />,
          title: "내 기록 · 공개",
          description: "다른 사람의 발견 지도에도 보여요.",
        },
      ],
    },
    others,
  ];
  const groups = variant === "mymap" ? myMapGroups : discoverGroups;

  return (
    <Sheet title="지도 마커 안내" onClose={onClose} className="r-discover-guide">
      <p className="r-discover-guide__intro">
        {variant === "mymap"
          ? "핀 색과 표식으로 내 장소의 종류를 구분해요."
          : "핀 색과 표식으로 누구의 기록인지 구분해요. 맛객이 프로필 사진을 올렸으면 캐릭터 대신 사진이 보여요."}
      </p>
      {groups.map((group) => (
        <section key={group.title} className="r-discover-guide__group" aria-label={group.title}>
          <h3 className="r-discover-guide__group-title">{group.title}</h3>
          <ul className="r-discover-guide__list">
            {group.rows.map((row) => (
              <li key={row.title} className="r-discover-guide__row">
                <span className="r-discover-guide__art">{row.art}</span>
                <span className="r-discover-guide__copy">
                  <b>{row.title}</b>
                  <small>{row.description}</small>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}
