import { useEffect, useState } from "react";
import { RETRY_LATER_MESSAGE, useAppData } from "../../app/AppData";
import { getNotificationSettings, updateNotificationSettings } from "../../services/community";
import type { NotificationSettings } from "../../models/community";
import { errorMessage } from "../../utils/errorMessage";

/** 알림 수신 설정. 스위치를 누르면 바로 바꿔 보여 주고 저장하며, 저장에 실패하면 이전 값으로 되돌립니다. */
export function useNotificationSettings() {
  const app = useAppData();
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [error, setError] = useState("");
  const [savingKey, setSavingKey] = useState<keyof NotificationSettings | null>(null);
  // "다시 불러오기"를 누를 때마다 올려 아래 effect가 다시 받게 합니다.
  const [loadCount, setLoadCount] = useState(0);

  useEffect(() => {
    let active = true;
    getNotificationSettings(app.accessToken)
      .then((loaded) => {
        if (!active) return;
        setSettings(loaded);
        setError("");
      })
      .catch((cause: unknown) => {
        // 제목("알림 설정을 불러오지 못했어요")은 화면이 붙이므로 여기에는 이유만 둡니다.
        if (active) setError(errorMessage(cause, RETRY_LATER_MESSAGE));
      });
    return () => {
      active = false;
    };
  }, [app.accessToken, loadCount]);

  /** 불러오기에 실패했을 때 다시 받습니다(오류를 지워 그동안 불러오는 중으로 보임). */
  function reload() {
    setError("");
    setLoadCount((count) => count + 1);
  }

  async function toggle(key: keyof NotificationSettings) {
    if (!settings || savingKey) return;
    const previous = settings;
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    setSavingKey(key);
    try {
      setSettings(await updateNotificationSettings(app.accessToken, next));
    } catch (cause) {
      setSettings(previous);
      app.actions.notify({
        kind: "error",
        title: "알림 설정을 바꾸지 못했어요",
        message: errorMessage(cause, RETRY_LATER_MESSAGE),
      });
    } finally {
      setSavingKey(null);
    }
  }

  return { settings, error, savingKey, toggle, reload };
}
