import Icon from "../../components/Icon";

/**
 * 상세 위쪽 맨 아래 영업시간 · 휴무 · 좌석 줄(보드 09-01)입니다. 서버가 아직 이 정보를 주지 않아 보드 자리에 "준비 중"으로만
 * 둡니다(docs/ui/proposals/board-gaps.md). 정보를 받게 되면 같은 자리에 값을 채웁니다.
 */
export default function PlaceHours() {
  return (
    <section className="r-place-hours" aria-label="영업 정보, 준비 중">
      <Icon name="bookmark" />
      <ul>
        <li>
          <Icon name="clock" />
          영업시간 준비 중
        </li>
        <li>
          <Icon name="book" />
          휴무 정보 준비 중
        </li>
        <li>
          <Icon name="people" />
          좌석 정보 준비 중
        </li>
      </ul>
    </section>
  );
}
