import { useEffect, useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { go } from "../../app/navigation";
import { Avatar } from "../../components/BrandAssets";
import GroupIcon, { type GroupTone } from "../../components/GroupIcon";
import Icon, { type IconName } from "../../components/Icon";
import { useNotificationDialog } from "../../components/NotificationDialog";
import Sheet from "../../components/Sheet";
import SubScreen from "../../components/SubScreen";
import { EmptyState, Skeleton, TopBar } from "../../components/ui";
import { cancelMembership } from "../../services/auth";
import { deleteMyMatdagongData } from "../../services/account";
import { loadAppSettings, type AppSettings } from "../../services/publicInfo";
import type { NotificationSettings } from "../../models/community";
import { LOGIN_PROVIDERS } from "../../models/loginProviders";
import { accountIdFromAccessToken } from "../../utils/accessToken";
import { errorMessage } from "../../utils/errorMessage";
import { onboardingCompletedKey, removeStorage } from "../../utils/storage";
import { version as APP_VERSION } from "../../../package.json";
import { useNotificationSettings } from "./useNotificationSettings";

// 알림 줄의 왼쪽 코랄 아이콘(보드 17-02: 새 기록 연필 · 새 구독자 사람들 · 서비스 소식 확성기)
// 줄 앞 아이콘은 연한 색 원(GroupIcon)이고, 알림함(NotificationsScreen)의 같은 종류 알림과 같은 색입니다.
const NOTIFICATION_OPTIONS: {
  key: keyof NotificationSettings;
  label: string;
  description: string;
  icon: IconName;
  tone: GroupTone;
  isPending?: boolean;
}[] = [
  {
    key: "tasterNewPlace",
    label: "새 기록",
    description: "구독한 맛객이 새 맛집을 공개하면 알려드려요.",
    icon: "pencil",
    tone: "blue",
  },
  {
    key: "newSubscriber",
    label: "새 구독자",
    description: "새로운 구독자가 생기면 알려드려요.",
    icon: "people",
    tone: "green",
  },
  // 공지를 보내는 기능이 아직 없어 스위치를 잠그고 "준비 중"으로 둡니다(보드 17-02에 있는 줄이라 지우지 않음, 2026-12-29 사용자 결정).
  // 서버는 값을 저장만 하고 알림을 만들 때 보지 않습니다(NotificationService). 공지 기능을 만들면 isPending을 빼고 설명을 되돌립니다.
  {
    key: "serviceNews",
    label: "서비스 소식",
    description: "공지 기능을 준비하고 있어요. 열리면 알려 드릴게요.",
    isPending: true,
    icon: "megaphone",
    tone: "amber",
  },
];

/**
 * 설정(#settings, 보드 17-01): 뒤로 옆 "설정", 내 프로필 줄("나의 맛다공"), 연결 계정(카카오·네이버 아이콘과 연결됨 알약),
 * 바로 가기 줄(프로필 정보 · 알림 설정 · 차단한 맛객 · 이용약관·개인정보 · 사업자 정보 · 맛다공 앱 소개 · 문의하기), 코랄 로그아웃, 맨 아래 작은 "맛다공 탈퇴"와 앱 버전.
 * 사업자 정보는 아래에서 올라오는 시트(상호 · 개인정보 보호책임자 · 문의 메일, 관리자 "운영 설정" 값), 문의하기는 문의 메일로 메일 쓰기를 엽니다.
 * 알림 설정은 알림 수신 설정 화면(17-02), 탈퇴는 탈퇴 확인 화면(18-04)을 전체 화면으로 엽니다.
 * 바로 가기 줄은 나 탭(MeScreen)의 줄(.r-me-links)과 같은 모양입니다.
 */
export default function AccountSettingsScreen() {
  const app = useAppData();
  const { confirm } = useNotificationDialog();
  const notificationSettings = useNotificationSettings();
  const [isWithdrawing, setIsWithdrawing] = useState(false);
  const [open, setOpen] = useState<"alerts" | "withdraw" | "business" | null>(null);
  // 사업자 정보·문의 메일은 관리자 "운영 설정"의 값입니다(공개 정보라 앱을 연 동안 한 번만 받음, services/publicInfo). 못 받으면 null로 둡니다.
  const [operator, setOperator] = useState<AppSettings | null>(null);
  useEffect(() => {
    let active = true;
    loadAppSettings()
      .then((settings) => active && setOperator(settings))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  /** 문의하기: 문의 메일로 메일 쓰기를 엽니다. 메일 주소를 아직 못 받았거나 비어 있으면 알립니다. */
  function contact() {
    if (operator?.contactEmail) {
      window.location.href = `mailto:${operator.contactEmail}?subject=${encodeURIComponent("[맛다공] 문의")}`;
      return;
    }
    app.actions.notify({
      kind: "info",
      title: "문의처를 불러오지 못했어요",
      icon: "clock",
      message: RETRY_LATER_MESSAGE,
    });
  }

  const connectedLabel = LOGIN_PROVIDERS.filter((provider) => app.loginProviders.includes(provider.code))
    .map((provider) => provider.label)
    .join("·");

  async function logout() {
    const isConfirmed = await confirm({
      title: "로그아웃할까요?",
      // 연결된 제공자를 모르면(인증 서버가 알려 주지 않음) 제공자 이름 없이 묻습니다.
      message: connectedLabel
        ? `다시 이용하려면 ${connectedLabel}로 로그인해 주세요.`
        : "다시 이용하려면 로그인해 주세요.",
      confirmLabel: "로그아웃",
      tone: "warning",
      icon: "logout",
    });
    if (isConfirmed) app.actions.logout();
  }

  /**
   * 맛다공 탈퇴: 맛다공 서버의 데이터(장소 기록 → 커뮤니티 순서로 서버가 지움) → 공통 로그인의 맛다공 가입 정보 순서로 지운 뒤
   * 로그아웃합니다. 두 곳 모두 이미 지운 것을 다시 지워도 괜찮게 만들어, 중간에 실패하면 같은 버튼으로 다시 시도하면 됩니다.
   * 공통 계정(소셜 연결)은 다른 다공 서비스가 함께 쓰므로 남기고, 이 브라우저의 소개 완료 표시는 지웁니다. 무엇이 지워지는지는 탈퇴 확인 화면(18-04)이 먼저 보여 줍니다.
   */
  async function withdraw() {
    if (isWithdrawing) return;
    setIsWithdrawing(true);
    try {
      await deleteMyMatdagongData(app.accessToken);
      await cancelMembership(app.accessToken);
      // 같은 공통 계정으로 다시 가입하면 처음처럼 서비스 소개부터 보이도록 이 계정의 소개 완료 표시를 지웁니다(app/startupView).
      removeStorage(onboardingCompletedKey(accountIdFromAccessToken(app.accessToken)), "local");
    } catch (cause) {
      setIsWithdrawing(false);
      app.actions.notify({
        kind: "error",
        title: "탈퇴를 마치지 못했어요",
        message: errorMessage(cause, `${RETRY_LATER_MESSAGE} 이미 지운 정보는 다시 지워도 괜찮아요.`),
      });
      return;
    }
    app.actions.logout();
  }

  // 줄 앞 아이콘은 나 탭 바로 가기와 같은 연한 색 원(GroupIcon)입니다. 로그아웃은 위험한 동작이라 코랄 글자 그대로 둡니다.
  const links: { icon: IconName; tone: GroupTone; label: string; onClick: () => void }[] = [
    { icon: "user", tone: "brand", label: "프로필 정보", onClick: () => go("profile-edit") },
    { icon: "bell", tone: "amber", label: "알림 설정", onClick: () => setOpen("alerts") },
    // 차단한 맛객(보드 17-01에는 없는 줄, board-gaps): 맛객 프로필에서 차단한 맛객을 보고 풉니다(2026-12-29).
    { icon: "ban", tone: "slate", label: "차단한 맛객", onClick: () => go("blocked") },
    { icon: "file-text", tone: "slate", label: "이용약관 · 개인정보", onClick: () => go("policy", "terms") },
    // 보드 17-01의 "서비스 소개" 자리는 사업자 정보(상호 · 개인정보 보호책임자 · 문의 메일)로 씁니다(2026-12-29 사용자 결정, board-gaps).
    { icon: "info", tone: "blue", label: "사업자 정보", onClick: () => setOpen("business") },
    { icon: "help", tone: "teal", label: "맛다공 앱 소개", onClick: () => go("intro") },
    { icon: "message", tone: "green", label: "문의하기", onClick: contact },
  ];

  return (
    <main className="r-screen r-me-settings">
      <TopBar title="설정" fallback="my" aside={<span />} />
      <div className="r-me-body">
        <button type="button" className="r-me-settings__profile" onClick={() => go("profile-edit")}>
          <Avatar
            src={app.myProfile?.profileImgUrl ?? null}
            name={app.nickname}
            variant={app.myProfile?.avatarVariant ?? 1}
          />
          <span>
            <b className="r-display">{app.nickname}</b>
            <small>
              내가 가본 맛집과
              <br />
              가고 싶은 곳을 기록해요.
            </small>
          </span>
          <Icon name="chevron" />
        </button>

        <section className="r-me-group" aria-labelledby="r-me-settings-accounts">
          <h2 id="r-me-settings-accounts" className="r-me-group__title">
            연결 계정
          </h2>
          {/* 한 계정에 다른 소셜 계정을 더 잇는 기능은 아직 없어, 다른 제공자로 로그인하면 새 계정이 됩니다. */}
          <p className="r-me-settings__note">
            <Icon name="info" />
            다른 계정으로 로그인하면 별도 계정이에요.
          </p>
          <div className="r-me-list">
            {LOGIN_PROVIDERS.map((provider) => (
              <div className="r-row r-me-setting" key={provider.key}>
                <span className={`r-me-provider r-me-provider--${provider.key}`} aria-hidden="true">
                  {/* 카카오는 보드 17-01처럼 검은 말풍선, 네이버는 N 글자입니다. */}
                  {provider.key === "kakao" ? <Icon name="message" filled /> : provider.mark}
                </span>
                <span className="r-me-setting__label">{provider.label} 계정</span>
                {app.loginProviders.includes(provider.code) ? (
                  <span className="r-me-setting__state is-ok">연결됨</span>
                ) : (
                  <span className="r-me-setting__state">연결 안 됨</span>
                )}
              </div>
            ))}
          </div>
        </section>

        <ul className="r-me-links">
          {links.map((link) => (
            <li key={link.label}>
              <button type="button" onClick={link.onClick}>
                <GroupIcon look={link} />
                <b>{link.label}</b>
                <Icon name="chevron" />
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="r-me-links__danger" onClick={() => void logout()}>
              <Icon name="logout" />
              <b>로그아웃</b>
            </button>
          </li>
        </ul>
        {/* 탈퇴는 되돌릴 수 없어 목록 밖 아래에 작은 글자 버튼으로 둡니다. */}
        <button type="button" className="r-me-withdraw" onClick={() => setOpen("withdraw")}>
          맛다공 탈퇴
        </button>
        <p className="r-me-version">버전 {APP_VERSION}</p>
      </div>

      {open === "business" && (
        <Sheet title="사업자 정보" onClose={() => setOpen(null)}>
          {/* 관리자가 비워 둔 칸은 줄을 그리지 않습니다. 못 받았으면 서비스 이름만 보입니다. */}
          <dl className="r-me-business">
            <div>
              <dt>서비스</dt>
              <dd>맛다공</dd>
            </div>
            {operator?.operatorName && (
              <div>
                <dt>상호</dt>
                <dd>{operator.operatorName}</dd>
              </div>
            )}
            {operator?.privacyOfficer && (
              <div>
                <dt>개인정보 보호책임자</dt>
                <dd>{operator.privacyOfficer}</dd>
              </div>
            )}
            {operator?.contactEmail && (
              <div>
                <dt>문의</dt>
                <dd>{operator.contactEmail}</dd>
              </div>
            )}
          </dl>
        </Sheet>
      )}

      {open === "alerts" && (
        <SubScreen title="알림 수신 설정" onClose={() => setOpen(null)} className="r-me-alerts">
          <p className="r-me-alerts__notice">
            <Icon name="bell" />
            <span>
              <b>원하는 알림을 선택해 받아보세요.</b>끈 알림은 보내지 않아요. 언제든 다시 켤 수 있어요.
            </span>
          </p>
          {/* 불러오지 못하면 앱 공용 오류 안내(EmptyState)와 "다시 불러오기"를 둡니다. */}
          {notificationSettings.error ? (
            <EmptyState
              tone="error"
              title="알림 설정을 불러오지 못했어요"
              message={notificationSettings.error}
              action={{ label: "다시 불러오기", onClick: notificationSettings.reload }}
            />
          ) : (
            <div className="r-me-list">
              {notificationSettings.settings ? (
                NOTIFICATION_OPTIONS.map((option) => {
                  const isOn = notificationSettings.settings?.[option.key] ?? false;
                  return (
                    <div className="r-row r-me-setting r-me-setting--alert" key={option.key}>
                      <GroupIcon look={option} />
                      <span className="r-row__copy">
                        <b>
                          {option.label}
                          {option.isPending && <em className="r-me-setting__pending">준비 중</em>}
                        </b>
                        <small>{option.description}</small>
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isOn}
                        aria-label={option.label}
                        aria-busy={notificationSettings.savingKey === option.key}
                        disabled={!!notificationSettings.savingKey || option.isPending}
                        className={`r-me-switch ${option.isPending ? "is-pending" : isOn ? "is-on" : ""}`}
                        onClick={() => void notificationSettings.toggle(option.key)}
                      >
                        <span />
                      </button>
                    </div>
                  );
                })
              ) : (
                <Skeleton shape="row" count={3} label="알림 설정을 불러오고 있어요…" />
              )}
            </div>
          )}
          {/* 신고·이의 신청·태그 제안·가게 제보 결과 같은 운영 안내는 설정과 상관없이 보냅니다(NotificationService). */}
          {!notificationSettings.error && (
            <p className="r-me-alerts__fixed">
              <Icon name="info" />
              신고·제안 결과 같은 운영 안내는 끌 수 없어요.
            </p>
          )}
        </SubScreen>
      )}
      {open === "withdraw" && (
        <SubScreen
          title="맛다공 탈퇴"
          isTitleHidden
          // 탈퇴하는 동안에는 뒤로·Esc·취소로 닫지 않습니다(닫혀도 탈퇴는 계속되어, 끝나면 갑자기 로그아웃돼 헷갈림).
          onClose={() => {
            if (!isWithdrawing) setOpen(null);
          }}
          className="r-me-withdraw-screen"
          footer={
            <>
              <button
                type="button"
                className="r-button r-button--secondary"
                disabled={isWithdrawing}
                onClick={() => setOpen(null)}
              >
                취소
              </button>
              <button
                type="button"
                className="r-button r-button--primary"
                disabled={isWithdrawing}
                onClick={() => void withdraw()}
              >
                {isWithdrawing ? "탈퇴하는 중…" : "탈퇴하기"}
              </button>
            </>
          }
        >
          {/* 보드 18-04: 사람 선 아이콘 오른쪽 아래에 코랄로 채운 원 속 흰 × 배지 */}
          <span className="r-me-withdraw-screen__mark" aria-hidden="true">
            <Icon name="user" />
            <span className="r-me-withdraw-screen__badge">
              <Icon name="close" />
            </span>
          </span>
          <h2 className="r-me-withdraw-screen__title">맛다공을 탈퇴할까요?</h2>
          <p className="r-me-withdraw-screen__lead">
            탈퇴하면 맛다공에 저장한 모든 데이터가
            <br />
            지워져요. 이 작업은 되돌릴 수 없어요.
          </p>
          <section className="r-me-withdraw-screen__box is-danger" aria-label="지워지는 데이터">
            <b>
              <Icon name="trash" />
              지워지는 데이터
            </b>
            <ul>
              <li>내가 작성한 모든 기록과 사진, 태그</li>
              <li>프로필 정보(소개, 프로필 사진 등)</li>
              <li>구독 정보</li>
            </ul>
          </section>
          <section className="r-me-withdraw-screen__box" aria-label="다공 공통 계정">
            <b>
              <Icon name="user" />
              다공 공통 계정은 남아요
            </b>
            <p>
              맛다공을 탈퇴해도 다공의 공통 계정은 지워지지 않아요. 다른 다공 서비스는 지금처럼 계속 이용할 수 있어요.
            </p>
          </section>
        </SubScreen>
      )}
    </main>
  );
}
