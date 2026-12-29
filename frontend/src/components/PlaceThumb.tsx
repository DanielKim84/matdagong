import type { ReactNode } from "react";
import { isCafeCategory, type PlaceInfo } from "../models/place";
import { FoodPhoto } from "./BrandAssets";
import Icon from "./Icon";

/**
 * 장소 사진 칸입니다. 사진은 models/place.ts의 placePhoto()로 고른 값을 넘깁니다.
 * 사진이 없으면 fallback="photo"는 음식 그림(FoodPhoto), "icon"은 회색 칸에 그림 아이콘과 "사진 없음"(보드 06-04)을 채웁니다.
 * 목록 카드의 사진 없는 칸은 어느 목록이든(맛집 기록이 아직 없는 카카오 가게·빠른 저장한 곳 포함) 이 "icon" 모양 하나로 그립니다
 * (2026-12-04: 칸 모양이 목록마다 달랐음). 모양은 같고 아이콘만 가게 종류에 맞게 식당은 포크, 카페·디저트는 커피입니다
 * (분류를 모르면 그림). 장소 정보가 없는 칸은 place 없이 category만 넘깁니다.
 * 크기는 기본 64px이고, 영역 CSS에서 className으로 바꿉니다. badge는 사진 왼쪽 위에 얹는 표시입니다(SubscribedPhotoBadge).
 */
export default function PlaceThumb({
  place,
  photo,
  fallback = "photo",
  category,
  className = "",
  badge,
}: {
  place?: Pick<PlaceInfo, "id" | "category">;
  /** place가 없을 때 아이콘을 고를 가게 분류(카카오 category_name 등) */
  category?: string | null;
  photo?: string;
  fallback?: "photo" | "icon";
  className?: string;
  badge?: ReactNode;
}) {
  return (
    <span className={`r-place-thumb ${photo ? "" : `r-place-thumb--${place ? fallback : "icon"}`} ${className}`}>
      {photo ? (
        <img src={photo} alt="" loading="lazy" decoding="async" />
      ) : fallback === "icon" || !place ? (
        <>
          <Icon name={iconFor(category ?? place?.category)} />
          <small>사진 없음</small>
        </>
      ) : (
        <FoodPhoto place={place} />
      )}
      {badge}
    </span>
  );
}

/** 사진 없는 칸 아이콘: 식당 포크 · 카페·디저트 커피, 분류를 모르면 그림 */
function iconFor(category?: string | null) {
  if (!category) return "image";
  return isCafeCategory(category) ? "coffee" : "fork";
}
