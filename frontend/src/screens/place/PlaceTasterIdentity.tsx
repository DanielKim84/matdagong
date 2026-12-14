import TasteScore from "../../components/TasteScore";
import TasterAvatar from "../../components/TasterAvatar";
import { isMyTaster } from "../../models/place";
import type { PlaceRecord } from "./placeRecords";

/**
 * 맛집 상세의 맛객 표시(얼굴 · 이름 · 신뢰·취향 %)입니다. 위쪽 대표 한마디(PlaceTasterLead)와 "맛객의 추천 이유"의 맛객 바꾸기 줄
 * (PlaceTasterSwitcher)이 같이 씁니다. 내 기록이면 이름 대신 "내 기록"이고 점수는 두지 않습니다.
 */
export default function PlaceTasterIdentity({
  record,
  nameClassName,
}: {
  record: PlaceRecord;
  nameClassName?: string;
}) {
  const isMine = isMyTaster(record);
  return (
    <>
      <TasterAvatar taster={record} />
      <span className={nameClassName}>
        <b>{isMine ? "내 기록" : record.tasterName}</b>
        {!isMine && <TasteScore taster={record} />}
      </span>
    </>
  );
}
