/**
 * 취향·매장 태그 하나의 공통 모양입니다. 흰 바탕 · 회색 테두리 · 회색 글자에 앞에 코랄 #을 붙입니다(ui.css .r-hashtag).
 * 고르는 칩(버튼)은 r-chip을 쓰고, 안에 HashMark만 넣어 같은 # 모양을 맞춥니다.
 */
export default function HashTag({ tag }: { tag: string }) {
  return (
    <span className="r-hashtag">
      <HashMark />
      {tag}
    </span>
  );
}

/** 태그 앞 코랄 #. 화면 읽기 프로그램에는 읽히지 않습니다. */
export function HashMark() {
  return (
    <i className="r-hashtag__hash" aria-hidden="true">
      #
    </i>
  );
}
