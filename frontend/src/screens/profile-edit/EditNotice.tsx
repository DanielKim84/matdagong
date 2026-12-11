import type { ReactNode } from "react";
import Icon, { type IconName } from "../../components/Icon";

/**
 * 프로필 편집 화면 맨 위의 연한 코랄 안내 상자(보드 15): 이 화면 내용이 공개인지(지구본) 나만 보는지(자물쇠) 먼저 알립니다.
 * 공개 프로필 · 취향 태그 화면이 함께 씁니다. children은 설명 아래 덧붙이는 안내(신고로 가려진 동안의 안내 등)입니다.
 */
export default function EditNotice({
  icon,
  title,
  message,
  children,
}: {
  icon: IconName;
  title: string;
  message: string;
  children?: ReactNode;
}) {
  return (
    <div className="profile-edit-notice">
      <Icon name={icon} />
      <span>
        <b>{title}</b>
        <small>{message}</small>
        {children}
      </span>
    </div>
  );
}
