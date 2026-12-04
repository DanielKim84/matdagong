import { go } from "../../app/navigation";
import Icon from "../../components/Icon";
import PlaceCard from "../../components/PlaceCard";
import VisibilityPill from "../../components/VisibilityPill";
import { useGrantedPosition } from "../../hooks/useGrantedPosition";
import { splitReason } from "../record/recordModel";
import { placeRowMeta } from "./placeQuote";
import type { DiaryEntry } from "./diary";

/**
 * 기록 달력의 기록 한 줄(보드 14-01): 공용 맛집 카드로 사진 · 장소 이름 · "분류 · 거리 · 동네" · 내가 남긴 한 줄 추천 · 공개 범위
 * 알약(4줄, 내 기록 목록의 공개 범위와 같은 색) · >입니다. 거리는 위치 권한이 이미 있을 때만(다른 나 탭 목록과 같음).
 */
export default function DiaryEntryCard({ entry }: { entry: DiaryEntry }) {
  const { place, record, photo, isPublic } = entry;
  const position = useGrantedPosition();
  const note = record?.note.trim() ?? "";
  const headline = splitReason(note).headline || note;
  return (
    <PlaceCard
      place={place}
      photo={photo}
      meta={placeRowMeta(place, position)}
      detail={headline && <q className="r-place-card__note">{headline}</q>}
      status={<VisibilityPill isPublic={isPublic} />}
      trailing={<Icon name="chevron" />}
      onOpen={() => go("place", place.id)}
    />
  );
}
