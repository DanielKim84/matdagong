/** 맛다공 그림 자산(음식 예시 사진, 맛객 아바타·배경, 지도 위 내 위치·맛객 핀 미리 보기, 큰 안내 화면의 기호)입니다. */
import { useState } from "react";
import type { Place } from "../models/place";
import { stableHash } from "../utils/stableHash";
import MascotArt, { CHARACTER_SHEET, characterViewBox } from "./MascotArt";
import { LOCK_BADGE_SVG, MARKER_SHELL_PATH, TRUST_BADGE_SVG } from "./mapMarkerArt";

/** 등록 사진이 없는 장소도 화면이 비지 않도록 네 장의 음식 시안 중 하나를 장소 ID로 고정해 보여줍니다. */
export function FoodPhoto({ place }: { place: Pick<Place, "id"> }) {
  const cell = stableHash(place.id) % 4;
  return (
    <svg
      className="food-photo"
      viewBox="0 0 512 512"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label="맛집 음식 예시 사진"
    >
      <image
        href="/assets/content/sample-food/food-photos.png"
        width="1024"
        height="1024"
        x={-(cell % 2) * 512}
        y={-Math.floor(cell / 2) * 512}
      />
    </svg>
  );
}

/** 맛객 프로필 사진입니다. 사진이 없거나 불러오지 못하면 variant번 기본 캐릭터를 그립니다. */
export function Avatar({
  className = "",
  src,
  name,
  variant = 1,
}: {
  className?: string;
  src?: string | null;
  name: string;
  variant?: number;
}) {
  const [failedImage, setFailedImage] = useState<string | null>(null);
  // 오래된 업로드 URL이 사라졌으면 기본 캐릭터로 바꿔 깨진 이미지 표시를 막습니다.
  const displayedSrc = src && failedImage === src ? null : src;
  return (
    <span className={`avatar ${className}`} role="img" aria-label={`${name} 프로필`}>
      {displayedSrc ? (
        <img src={displayedSrc} alt="" loading="lazy" decoding="async" onError={() => setFailedImage(displayedSrc)} />
      ) : (
        <svg
          className="brand-art avatar-character"
          viewBox={characterViewBox(variant || 1)}
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <image href={CHARACTER_SHEET.url} width={CHARACTER_SHEET.width} height={CHARACTER_SHEET.height} />
        </svg>
      )}
    </span>
  );
}

/**
 * 맛객 배경 사진입니다. 기본 배경(utils/profileMedia의 "default-cover:N")은 네 장면 묶음 그림에서 N번 장면을,
 * 5번은 따로 둔 그림을 그립니다. 그 밖의 값은 올린 사진 주소입니다.
 */
export function ProfileCover({ src }: { src: string }) {
  const defaultCover = src.match(/^default-cover:(\d)$/);
  const cell = defaultCover ? Number(defaultCover[1]) - 1 : -1;
  if (cell === 4) {
    return <img src="/assets/content/covers/default-cover-5.png" alt="" />;
  }
  if (cell >= 0) {
    return (
      <svg viewBox="0 0 768 512" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <image
          href="/assets/content/covers/default-covers.png"
          width="1536"
          height="1024"
          x={-(cell % 2) * 768}
          y={-Math.floor(cell / 2) * 512}
        />
      </svg>
    );
  }
  return <img src={src} alt="" loading="lazy" decoding="async" />;
}

/**
 * 지도 위 내 위치 표시(내비게이션의 자동차 아이콘처럼). 틀 없이 내 캐릭터가 지도 위에 서 있고,
 * 발밑의 파란 원이 실제 위치입니다(MapCanvas는 이 원의 가운데를 좌표에 맞춥니다).
 */
export function MyPositionMarker({ name, variant }: { name: string; variant: number }) {
  return (
    <span className="my-position-marker" role="img" aria-label={`내 위치 · ${name}`}>
      <span className="my-position-marker__ground" aria-hidden="true" />
      <MascotArt pose={variant} className="my-position-marker__character" />
    </span>
  );
}

/**
 * 지도 마커 안내에서 실제 지도(MapCanvas)와 같은 모양의 맛객 핀을 보여줍니다. 표식 규칙은 지도 마커를 만드는
 * components/mapMarkers.ts의 createPlaceMarker와 같습니다(고칠 때 함께 고침).
 */
export function TasterMapMarker({
  name,
  kind,
  isPrivate = false,
  isTrusted = false,
}: {
  name: string;
  kind: "subscribed" | "other" | "own";
  /** 나만 보는 내 기록(kind="own")이면 내 기록 파랑 핀에 자물쇠 표식을 붙입니다. */
  isPrivate?: boolean;
  /**
   * 믿고 가는 맛객 표식(지도 마커와 같은 모양). 구독 중이면 하트 자리에 같은 색 별을 넣고,
   * 구독하지 않은 맛객이면 오른쪽 위에 주황 바탕 별을 붙입니다.
   */
  isTrusted?: boolean;
}) {
  const variant = kind === "subscribed" ? 4 : 1;
  const isPrivateOwn = kind === "own" && isPrivate;
  const badgeSvg = isPrivateOwn ? LOCK_BADGE_SVG : kind === "subscribed" && isTrusted ? TRUST_BADGE_SVG : null;
  return (
    <span
      className={`taster-map-marker-preview taster-map-marker--${kind}${isPrivateOwn ? " is-private" : ""}`}
      aria-label={name}
    >
      <svg className="taster-map-marker-shell" viewBox="0 0 43 53" aria-hidden="true">
        <path d={MARKER_SHELL_PATH} />
      </svg>
      <span className="taster-map-marker-face">
        <Avatar name={name} variant={variant} />
      </span>
      {badgeSvg ? (
        <i className="taster-map-marker-badge" aria-hidden="true" dangerouslySetInnerHTML={{ __html: badgeSvg }} />
      ) : (
        kind === "subscribed" && (
          <i className="taster-map-marker-badge" aria-hidden="true">
            ♥
          </i>
        )
      )}
      {isTrusted && kind === "other" && (
        <span
          className="taster-map-marker-trust"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: TRUST_BADGE_SVG }}
        />
      )}
    </span>
  );
}

/**
 * 큰 안내 화면의 맛다공 기호: 연한 코랄 구름(보드 07-04) 위 입체 심볼(큰 그림이라 입체형, 브랜드 README)과 오른쪽 위 반짝이입니다.
 * 기록 완료(보드 12-02)와 피드 첫 사용(07-04)이 같은 모양을 씁니다(2026-12-04: 구름이 "함께 나눈다"는 느낌이라 둘 다 구름).
 * 크기·색은 ui.css `.r-brand-mark`에서 한 번에 바꿉니다.
 */
export function BrandMark() {
  return (
    <span className="r-brand-mark" aria-hidden="true">
      {/* 구름: 왼쪽 아래 · 가운데 위 · 오른쪽 봉우리 세 개와 납작한 밑동(보드 07-04) */}
      <svg className="r-brand-mark__cloud" viewBox="0 0 240 150">
        <circle cx="70" cy="95" r="46" />
        <circle cx="128" cy="66" r="58" />
        <circle cx="184" cy="94" r="42" />
        <rect x="58" y="78" width="140" height="64" rx="32" />
      </svg>
      <img src="/assets/brand/brand-symbol-3d.png" alt="" />
      {/* 반짝이: 동그라미 오른쪽 위에서 바깥으로 퍼지는 짧고 굵은 코랄 선 세 개 */}
      <svg className="r-brand-mark__burst" viewBox="0 0 40 40">
        <path d="M5 15 L8 5 M16 21 L23 12 M23 32 L33 27" />
      </svg>
    </span>
  );
}
