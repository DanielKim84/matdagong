import { useState, type Ref } from "react";
import { ProfileCover } from "../../components/BrandAssets";
import PaginationDots from "../../components/PaginationDots";
import { useSwipe } from "../../hooks/useSwipe";

/**
 * 맛객 프로필 맨 위 배경 사진(크기는 tasters.css의 .r-tasters-profile__cover).
 * 여러 장이면 옆으로 넘겨 봅니다. 맛객 프로필에서는 아래 본문이 위가 둥근 흰 판으로 사진 위에 올라옵니다(tasters.css).
 */
export default function ProfileCoverGallery({ covers, ref }: { covers: string[]; ref: Ref<HTMLDivElement> }) {
  const [index, setIndex] = useState(0);
  const hasMany = covers.length > 1;
  const swipe = useSwipe({
    onLeft: () => setIndex((current) => Math.min(covers.length - 1, current + 1)),
    onRight: () => setIndex((current) => Math.max(0, current - 1)),
    isEnabled: hasMany,
  });
  return (
    <div className="r-tasters-profile__cover" ref={ref} {...swipe}>
      <div className="r-tasters-profile__cover-track" style={{ transform: `translateX(-${index * 100}%)` }}>
        {covers.map((src, position) => (
          <ProfileCover key={`${src}-${position}`} src={src} />
        ))}
      </div>
      {hasMany && (
        <PaginationDots
          activeIndex={index}
          total={covers.length}
          onSelect={setIndex}
          label="배경 사진"
          className="r-tasters-profile__cover-dots"
        />
      )}
    </div>
  );
}
