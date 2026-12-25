"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useBackToClose } from "@/hooks/useBackToClose";
import { useI18n } from "@/hooks/useI18n";
import type { MessageKey } from "@/lib/i18n/types";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useTheme } from "@/hooks/useTheme";
import { THEME_OPTIONS } from "@/lib/theme";
import {
  CHAT_CONTENT_WIDTH_DEFAULT,
  CHAT_CONTENT_WIDTH_MAX,
  CHAT_CONTENT_WIDTH_MIN,
  CHAT_CONTENT_FONT_SIZE_DEFAULT,
  CHAT_CONTENT_FONT_SIZE_MAX,
  CHAT_CONTENT_FONT_SIZE_MIN,
  useChatAppearance,
} from "@/hooks/useChatAppearance";
import { useEnterSendMode, setEnterSendMode } from "@/hooks/useEnterSendMode";
import { useFilesPlacement, setFilesPlacement } from "@/hooks/useFilesPlacement";
import { sendAgentCommand } from "@/lib/agent-client";
import { clearStoredDrafts } from "@/lib/draft-store";
import {
  COMPACTION_TRIGGER_MAX_PERCENT,
  COMPACTION_TRIGGER_MIN_PERCENT,
  compactionTriggerPercent,
  reserveTokensForTriggerPercent,
} from "@/lib/compaction-settings";
import { formatCompactCount } from "@/lib/session-stats-format";
import type { AppUpdateResponse, ProjectTrustStatus, SleepInhibitStatus, ToolSettingsResponse } from "@/lib/api-types";
import { SETTINGS_BUILTIN_TOOLS } from "@/lib/tool-presets";
import { NOTICE_SETTING_KEYS, type NoticeSettingKey, type NoticeSettings } from "@/lib/transcript-notices";
import {
  setLastSettingsSection,
  settingsSectionRequiresProject,
  type ModelsSettingsTarget,
  type SettingsSection,
} from "@/lib/settings-navigation";
import { focusModalPanel, listenForPanelEscape } from "@/lib/stacked-dialog";
import {
  isThinkingExpandedByDefault,
  setThinkingExpandedByDefault,
} from "@/lib/thinking-expansion-preference";
import { HotkeysSectionsList } from "./HotkeysDialog";
import { ModelsConfig } from "./ModelsConfig";
import { getNotificationState, type NotificationState } from "@/lib/browser-notifications";
import { hasPushRegistration, setupPushSubscription } from "@/lib/push-client";
import { setNotificationPreference, useNotificationPreferences } from "@/hooks/useNotificationPreferences";
import { SkillsConfig } from "./SkillsConfig";
import { AgentsConfig } from "./AgentsConfig";
import { PluginsConfig } from "./PluginsConfig";
import { McpConfig } from "./McpConfig";
import { ConfigButton, ConfigDetailNavigationContext, ConfigSwitch, type ConfigDetailNavigation } from "./SettingsUi";
import { sleepInhibitNote } from "./settings-ui-helpers";
import { FontSettings } from "./FontSettings";
import { HttpProxyForm } from "./HttpProxyForm";
import { SettingsSectionIcon } from "./SettingsSectionIcon";
import { readJsonOrThrow } from "@/lib/fetch-json";
import { errorMessage } from "@/lib/errors";

interface Props {
  cwd: string | null;
  sessionId: string | null;
  initialSection: SettingsSection;
  /** The pane Settings › Models opens on, when `initialSection` is "models". */
  modelsTarget?: ModelsSettingsTarget | null;
  /** A phone opens on the list of sections instead of `initialSection` (the plain Settings button). */
  openAtHome?: boolean;
  onClose: () => void;
  onSessionReloaded: () => void;
  quoteSelectionEnabled: boolean;
  onQuoteSelectionChange: (enabled: boolean) => void;
  /** The page's trust status for `cwd`; Settings › MCP reloads when it changes, as after trusting. */
  projectTrust?: ProjectTrustStatus | null;
  /** Opens the page's trust dialog for `cwd`, above Settings; Settings › MCP's trust notice offers it. */
  onOpenTrustDialog?: () => void;
  /** Settings › MCP added a project server, which changed `cwd`'s trust (and may have trusted a fresh folder). */
  onProjectTrustChanged?: (cwd: string, status: ProjectTrustStatus) => void;
}

// 通知现状在设置页里的说法（granted：页面在后台时会弹出系统通知）。
const NOTIFICATION_STATE_LABELS: Record<NotificationState, MessageKey> = {
  granted: "settings.notificationsOn",
  default: "settings.notificationsOff",
  denied: "settings.notificationsBlocked",
  unsupported: "settings.notificationsUnsupported",
};
type QueueMode = "one-at-a-time" | "all";
type QueueModes = { steeringMode: QueueMode; followUpMode: QueueMode };
const QUEUE_MODE_SETTINGS = [
  ["steeringMode", "settings.steeringMode"],
  ["followUpMode", "settings.followUpMode"],
] as const;
const QUEUE_MODES = [
  ["one-at-a-time", "settings.queueModeOneAtATime"],
  ["all", "settings.queueModeAll"],
] as const;
const NOTIFICATION_KIND_SWITCHES = [
  ["turnComplete", "settings.notifyTurnComplete"],
  ["needsInput", "settings.notifyNeedsInput"],
] as const;

function GeneralSettings({ sessionId, onSessionReloaded, quoteSelectionEnabled, onQuoteSelectionChange }: Pick<Props, "sessionId" | "onSessionReloaded" | "quoteSelectionEnabled" | "onQuoteSelectionChange">) {
  const { locale, setLocale, supportedLocales, t } = useI18n();
  const { preference, setThemePreference } = useTheme();
  const { width: chatContentWidth, setWidth: setChatContentWidth, fontSize, setFontSize } = useChatAppearance();
  const enterSendMode = useEnterSendMode();
  const filesPlacement = useFilesPlacement();
  const [shellSettings, setShellSettings] = useState<ToolSettingsResponse | null>(null);
  const [shellSaving, setShellSaving] = useState(false);
  const [shellError, setShellError] = useState<string | null>(null);
  const [builtinToolsSaving, setBuiltinToolsSaving] = useState(false);
  const [builtinToolsError, setBuiltinToolsError] = useState<string | null>(null);
  const [thinkingExpanded, setThinkingExpanded] = useState(false);
const [autoCompaction, setAutoCompaction] = useState<boolean | null>(null);
  const [autoCompactionSaving, setAutoCompactionSaving] = useState(false);
  const [autoCompactionError, setAutoCompactionError] = useState<string | null>(null);
  const [compactionModel, setCompactionModel] = useState<{ provider: string; modelId: string; contextWindow: number } | null>(null);
  const [compactionTokens, setCompactionTokens] = useState<{ reserveTokens: number; modelOverride: boolean } | null>(null);
  const [thresholdDraft, setThresholdDraft] = useState<number | null>(null);
  const [thresholdSaving, setThresholdSaving] = useState(false);
  // 「运行时防止系统休眠」：开关和它在服务端那台机器上的真实状态都以服务端的回复为准。
  const [sleepInhibit, setSleepInhibit] = useState<SleepInhibitStatus | null>(null);
  const [sleepInhibitSaving, setSleepInhibitSaving] = useState(false);
  const [sleepInhibitError, setSleepInhibitError] = useState<string | null>(null);
  const sleepNote = sleepInhibitNote(sleepInhibit);
  const [notices, setNotices] = useState<NoticeSettings | null>(null);
  const [noticeSaving, setNoticeSaving] = useState<NoticeSettingKey | null>(null);
  const [noticesError, setNoticesError] = useState<string | null>(null);
  const [queueModes, setQueueModes] = useState<QueueModes | null>(null);
  const [queueModesSaving, setQueueModesSaving] = useState(false);
  const [queueModesError, setQueueModesError] = useState<string | null>(null);
  const notificationPreferences = useNotificationPreferences();
  const [pushRegistering, setPushRegistering] = useState(false);
  // 浏览器的授权提示还没人回应：和“注册推送”分开，那段时间不能写成“注册中…”。
  const [permissionWaiting, setPermissionWaiting] = useState(false);
  const [pushStatus, setPushStatus] = useState<{ kind: "ok" | "error"; message: string } | null>(null);
  // 通知权限只有浏览器里读得到：挂载后再读，之前是 null。
  const [notificationState, setNotificationState] = useState<NotificationState | null>(null);
  // 页面有 service worker 注册时才有 Web Push 可注册（开发环境没有）。
  const [pushAvailable, setPushAvailable] = useState(false);
  // 「更新」小节：只在用户点击后才联网检查，不随设置页打开自动发请求。
  const [updateChecking, setUpdateChecking] = useState(false);
  const [updateResult, setUpdateResult] = useState<AppUpdateResponse | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [webAuthEnabled, setWebAuthEnabled] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    setThinkingExpanded(isThinkingExpandedByDefault());
    setNotificationState(getNotificationState());
    void hasPushRegistration().then(setPushAvailable);
    void fetch("/api/web-auth")
      .then((response) => response.ok ? response.json() : null)
      .then((data: { enabled?: boolean } | null) => setWebAuthEnabled(data?.enabled === true))
      .catch(() => {});
  }, []);

  // 授权提示被收起、或权限改在地址栏的站点设置里时，requestPermission() 可能一直不返回：
  // 权限一变，状态行和按钮就跟着变，不靠那个返回值。
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.permissions) return;
    let cancelled = false;
    let status: PermissionStatus | null = null;
    navigator.permissions.query({ name: "notifications" }).then((result) => {
      if (cancelled) return;
      status = result;
      result.onchange = () => {
        setNotificationState(getNotificationState());
        setPermissionWaiting(false);
      };
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (status) status.onchange = null;
    };
  }, []);

  const logOut = async () => {
    setLoggingOut(true);
    setLogoutError("");
    try {
      const response = await fetch("/api/web-auth", { method: "DELETE" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      // Unsent text stays in this browser's storage otherwise.
      clearStoredDrafts();
      window.location.replace("/login");
    } catch {
      setLogoutError(t("auth.logoutFailed"));
    } finally {
      setLoggingOut(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/tools/settings")
      .then(async (response) => {
        const data = await readJsonOrThrow<ToolSettingsResponse>(response);
        if (!cancelled) setShellSettings(data);
      })
      .catch((cause) => {
        if (!cancelled) setShellError(errorMessage(cause));
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/notices")
      .then(async (response) => {
        const data = await readJsonOrThrow<{ notices: NoticeSettings }>(response);
        if (!cancelled) setNotices(data.notices);
      })
      .catch((cause) => {
        if (!cancelled) setNoticesError(errorMessage(cause));
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/queue-modes")
      .then(async (response) => {
        const data = await readJsonOrThrow<QueueModes>(response);
        if (!cancelled) setQueueModes(data);
      })
      .catch((cause) => {
        if (!cancelled) setQueueModesError(errorMessage(cause));
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      // The trigger slider is per model, so it needs the live session's model and
      // window; the switch works without one.
      let model: { provider: string; modelId: string; contextWindow: number } | null = null;
      if (sessionId) {
        try {
          const response = await fetch(`/api/agent/${sessionId}?systemPrompt=0`);
          const data = await response.json() as {
            running?: boolean;
            state?: {
              model?: { provider?: string; id?: string; contextWindow?: number };
              contextUsage?: { contextWindow?: number } | null;
            };
          };
          const stateModel = data.running ? data.state?.model : undefined;
          const contextWindow = data.state?.contextUsage?.contextWindow ?? stateModel?.contextWindow ?? 0;
          if (stateModel?.provider && stateModel.id && contextWindow > 0) {
            model = { provider: stateModel.provider, modelId: stateModel.id, contextWindow };
          }
        } catch {
          // A session without a live wrapper has no model to bind the slider to.
        }
      }
      if (cancelled) return;
      setCompactionModel(model);
      const query = model
        ? `?provider=${encodeURIComponent(model.provider)}&modelId=${encodeURIComponent(model.modelId)}`
        : "";
      const response = await fetch(`/api/compaction${query}`);
      const data = await response.json() as {
        enabled?: boolean;
        reserveTokens?: number;
        modelOverride?: boolean;
        error?: string;
      };
      if (!response.ok || data.error) throw new Error(data.error ?? `HTTP ${response.status}`);
      if (cancelled) return;
      setAutoCompaction(data.enabled === true);
      setCompactionTokens(typeof data.reserveTokens === "number"
        ? { reserveTokens: data.reserveTokens, modelOverride: data.modelOverride === true }
        : null);
      setThresholdDraft(null);
    })().catch((cause) => {
      if (!cancelled) setAutoCompactionError(cause instanceof Error ? cause.message : String(cause));
    });
    return () => { cancelled = true; };
  }, [sessionId]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/sleep-inhibit")
      .then(async (response) => {
        const data = await response.json() as SleepInhibitStatus & { error?: string };
        if (!response.ok) throw new Error(data.error ?? `HTTP ${response.status}`);
        if (!cancelled) setSleepInhibit(data);
      })
      .catch((cause) => {
        if (!cancelled) setSleepInhibitError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => { cancelled = true; };
  }, []);

const toggleSleepInhibit = async (enabled: boolean) => {
    setSleepInhibitSaving(true);
    setSleepInhibitError(null);
    try {
      const response = await fetch("/api/sleep-inhibit", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const data = await response.json() as SleepInhibitStatus & { error?: string };
      // 回复里的 failure 是「拿锁失败」的状态，不是请求失败；只有 HTTP 错误才算请求失败。
      if (!response.ok) throw new Error(data.error ?? `HTTP ${response.status}`);
      setSleepInhibit(data);
    } catch (cause) {
      setSleepInhibitError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSleepInhibitSaving(false);
    }
  };

  // pi's steeringMode (#1771) and followUpMode; the server applies them to the open sessions too.
  const chooseQueueMode = async (key: keyof QueueModes, mode: QueueMode) => {
    setQueueModesSaving(true);
    setQueueModesError(null);
    try {
      const response = await fetch("/api/queue-modes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: mode }),
      });
      setQueueModes(await readJsonOrThrow<QueueModes>(response));
    } catch (cause) {
      setQueueModesError(errorMessage(cause));
    } finally {
      setQueueModesSaving(false);
    }
  };

  // pi's notices.* (#1265); the open chat is read again to show or drop them.
  const toggleNotice = async (key: NoticeSettingKey, shown: boolean) => {
    setNoticeSaving(key);
    setNoticesError(null);
    try {
      const response = await fetch("/api/notices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, shown }),
      });
      const data = await readJsonOrThrow<{ notices: NoticeSettings }>(response);
      setNotices(data.notices);
      if (sessionId) onSessionReloaded();
    } catch (cause) {
      setNoticesError(errorMessage(cause));
    } finally {
      setNoticeSaving(null);
    }
  };

  // pi's compaction.enabled: the global file covers new sessions, the open chat is told now.
  const toggleAutoCompaction = async (enabled: boolean) => {
    setAutoCompactionSaving(true);
    setAutoCompactionError(null);
    try {
      const response = await fetch("/api/compaction", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const data = await response.json() as { enabled?: boolean; error?: string };
      if (!response.ok || data.error) throw new Error(data.error ?? `HTTP ${response.status}`);
      const next = data.enabled === true;
      setAutoCompaction(next);
      if (sessionId) {
        try {
          await sendAgentCommand(sessionId, { type: "set_auto_compaction", enabled: next });
        } catch (cause) {
          // The global setting is saved; this session keeps the old value until it restarts.
          setAutoCompactionError(cause instanceof Error ? cause.message : String(cause));
        }
      }
    } catch (cause) {
      setAutoCompactionError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setAutoCompactionSaving(false);
    }
  };

  // The trigger is per model: write its reserveTokens override, then re-read
  // settings in the open session without reloading its extensions.
  const reloadCompactionSettings = async () => {
    if (!sessionId) return;
    try {
      await sendAgentCommand(sessionId, { type: "reload_settings" });
    } catch (cause) {
      // The file is saved; this session picks it up on its next reload.
      setAutoCompactionError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const saveCompactionThreshold = async (percent: number) => {
    if (!compactionModel || thresholdSaving) return;
    const reserveTokens = reserveTokensForTriggerPercent(compactionModel.contextWindow, percent);
    if (compactionTokens && reserveTokens === compactionTokens.reserveTokens) {
      setThresholdDraft(null);
      return;
    }
    setThresholdSaving(true);
    setAutoCompactionError(null);
    try {
      const response = await fetch("/api/compaction", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: compactionModel.provider,
          modelId: compactionModel.modelId,
          reserveTokens,
        }),
      });
      const data = await response.json() as { reserveTokens?: number; modelOverride?: boolean; error?: string };
      if (!response.ok || data.error) throw new Error(data.error ?? `HTTP ${response.status}`);
      setCompactionTokens({
        reserveTokens: data.reserveTokens ?? reserveTokens,
        modelOverride: data.modelOverride === true,
      });
      setThresholdDraft(null);
      await reloadCompactionSettings();
    } catch (cause) {
      // The thumb snaps back to the saved trigger, which the error above explains.
      setThresholdDraft(null);
      setAutoCompactionError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setThresholdSaving(false);
    }
  };

  const resetCompactionThreshold = async () => {
    if (!compactionModel || thresholdSaving) return;
    setThresholdSaving(true);
    setAutoCompactionError(null);
    try {
      const response = await fetch("/api/compaction", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: compactionModel.provider,
          modelId: compactionModel.modelId,
          reserveTokens: null,
        }),
      });
      const data = await response.json() as { reserveTokens?: number; modelOverride?: boolean; error?: string };
      if (!response.ok || data.error) throw new Error(data.error ?? `HTTP ${response.status}`);
      setCompactionTokens({
        reserveTokens: data.reserveTokens ?? compactionTokens?.reserveTokens ?? 0,
        modelOverride: data.modelOverride === true,
      });
      setThresholdDraft(null);
      await reloadCompactionSettings();
    } catch (cause) {
      setAutoCompactionError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setThresholdSaving(false);
    }
  };

  const togglePowerShell = async (enabled: boolean) => {
    setShellSaving(true);
    setShellError(null);
    try {
      const response = await fetch("/api/tools/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const data = await readJsonOrThrow<ToolSettingsResponse>(response);
      setShellSettings(data);
      if (sessionId) {
        await sendAgentCommand(sessionId, { type: "reload" });
        onSessionReloaded();
      }
    } catch (cause) {
      setShellError(errorMessage(cause));
    } finally {
      setShellSaving(false);
    }
  };

  // The global defaultTools the configured preset follows: new sessions only.
  const toggleBuiltinTool = async (name: string, enabled: boolean) => {
    if (!shellSettings) return;
    setBuiltinToolsSaving(true);
    setBuiltinToolsError(null);
    try {
      const builtinTools = enabled ? [...shellSettings.builtinTools, name] : shellSettings.builtinTools.filter((tool) => tool !== name);
      const response = await fetch("/api/tools/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ builtinTools }),
      });
      const data = await readJsonOrThrow<ToolSettingsResponse>(response);
      setShellSettings(data);
    } catch (cause) {
      setBuiltinToolsError(errorMessage(cause));
    } finally {
      setBuiltinToolsSaving(false);
    }
  };

  const registerPush = async () => {
    if (pushRegistering || permissionWaiting) return;
    setPushStatus(null);
    try {
      if (typeof window === "undefined" || !("Notification" in window)) {
        throw new Error("unsupported or not permitted");
      }
      if (Notification.permission === "default") {
        // 权限必须在这次点击里申请：Firefox 和 Safari 不理会没有用户手势的请求，
        // AppShell 在任务完成时自动申请的那次在它们上不会弹出授权提示。
        // 授权提示可能一直没人理（Chrome 的静默提示只在地址栏留一个图标）：这段时间按钮写
        // “等待授权…”并告诉用户去哪里点，不能写成“注册中…”让人以为程序卡住了。
        setPermissionWaiting(true);
        try {
          await Notification.requestPermission();
        } finally {
          setPermissionWaiting(false);
        }
        // 不用 requestPermission() 的返回值：老 Safari 的它是 undefined，读回当前状态才稳。
        const permission = getNotificationState();
        setNotificationState(permission);
        // 没授权（关掉了提示或点了拒绝）不是出错：状态行已经写明是未开启还是被屏蔽。
        // 刚开启：页面通知已经可用，推送放到后台注册（任务完成时 AppShell 也会补注册），
        // 按钮不挂在等推送服务上；要看结果的是之后那个“注册推送”。
        if (permission === "granted" && pushAvailable && notificationPreferences.enabled) void setupPushSubscription(locale, notificationPreferences);
        return;
      }
      setPushRegistering(true);
      const ok = await setupPushSubscription(locale, notificationPreferences);
      if (!ok) throw new Error("unsupported or not permitted");
      setPushStatus({ kind: "ok", message: t("settings.pushRegistered") });
    } catch (cause) {
      setPushStatus({ kind: "error", message: `${t("settings.pushRegisterFailed")} ${errorMessage(cause)}` });
    } finally {
      setPushRegistering(false);
    }
  };

  // ?refresh=1 绕过服务端 12h 缓存，并让失败如实返回而不是回退旧缓存
  // （见 app/api/app-update/route.ts），所以这里显示的就是此刻 npm 上的真实状态。
  const checkForUpdates = async () => {
    if (updateChecking) return;
    setUpdateChecking(true);
    setUpdateResult(null);
    setUpdateError(null);
    try {
      const response = await fetch("/api/app-update?refresh=1");
      const data = await response.json() as AppUpdateResponse & { error?: string };
      if (!response.ok || data.error) throw new Error(data.error ?? `HTTP ${response.status}`);
      setUpdateResult(data);
    } catch (cause) {
      setUpdateError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setUpdateChecking(false);
    }
  };

  const compactionContextWindow = compactionModel?.contextWindow ?? 0;
  const savedTriggerPercent = compactionTokens
    ? compactionTriggerPercent(compactionContextWindow, compactionTokens.reserveTokens)
    : null;
  const thresholdValue = thresholdDraft ?? savedTriggerPercent;
  const thresholdReserve = thresholdDraft === null
    ? compactionTokens?.reserveTokens ?? null
    : thresholdValue === null ? null : reserveTokensForTriggerPercent(compactionContextWindow, thresholdValue);
  const thresholdTriggerTokens = thresholdReserve === null || compactionContextWindow <= 0
    ? null
    : Math.max(0, compactionContextWindow - thresholdReserve);

  return (
    <div className="settings-general">
      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.appearance")}</h3>
        <div role="radiogroup" aria-label={t("settings.appearance")} className="settings-theme-options">
          {THEME_OPTIONS.map((option) => {
            const selected = preference === option.id;
            return (
              <label
                key={option.id}
                className="settings-theme-option"
                data-system={option.id === "auto" || undefined}
                data-wide={option.id === "contrast-light" || option.id === "contrast-dark" || option.id === "zenburn" || undefined}
              >
                <input
                  type="radio"
                  name="theme"
                  value={option.id}
                  checked={selected}
                  onChange={() => setThemePreference(option.id)}
                  className="sr-only"
                />
                {/* A data-theme span paints with that theme's own variables. System is a switch, not a
                    palette: a neutral tile with a light and a dark chip beside its name. */}
                {option.id === "auto" ? (
                  <span className="settings-theme-swatch settings-theme-system" aria-hidden="true">
                    <span data-theme="light" className="settings-theme-chip" />
                    <span data-theme="dark" className="settings-theme-chip" />
                    <span className="settings-theme-system-name">{t(option.label)}</span>
                  </span>
                ) : (
                  <span className="settings-theme-swatch" aria-hidden="true">
                    <span data-theme={option.id} className="settings-theme-fill">
                      <span className="settings-theme-name">{t(option.label)}</span>
                    </span>
                  </span>
                )}
                <span className="sr-only">{t(option.label)}</span>
              </label>
            );
          })}
        </div>
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.typography")}</h3>
        <p id="settings-typography-description" className="settings-general-description">{t("settings.fontDescription")}</p>
        <div className="settings-chat-options">
          <FontSettings />
          <div className="settings-chat-option settings-chat-range-option">
            <div className="settings-chat-range-header">
              <label htmlFor="settings-chat-content-font-size">{t("settings.chatContentFontSize")}</label>
              <output htmlFor="settings-chat-content-font-size">{fontSize}px</output>
              <ConfigButton
                variant="ghost"
                size="small"
                className="settings-chat-reset"
                title={t("settings.resetChatContentFontSize")}
                aria-label={t("settings.resetChatContentFontSize")}
                disabled={fontSize === CHAT_CONTENT_FONT_SIZE_DEFAULT}
                onClick={() => setFontSize(CHAT_CONTENT_FONT_SIZE_DEFAULT)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                </svg>
              </ConfigButton>
            </div>
            <input
              id="settings-chat-content-font-size"
              type="range"
              min={CHAT_CONTENT_FONT_SIZE_MIN}
              max={CHAT_CONTENT_FONT_SIZE_MAX}
              step={1}
              value={fontSize}
              onChange={(event) => setFontSize(Number(event.target.value))}
            />
          </div>
          <div className="settings-chat-option settings-chat-range-option">
            <div className="settings-chat-range-header">
              <label htmlFor="settings-chat-content-width">{t("settings.chatContentWidth")}</label>
              <output htmlFor="settings-chat-content-width">{chatContentWidth}px</output>
              <ConfigButton
                variant="ghost"
                size="small"
                className="settings-chat-reset"
                title={t("settings.resetChatContentWidth")}
                aria-label={t("settings.resetChatContentWidth")}
                disabled={chatContentWidth === CHAT_CONTENT_WIDTH_DEFAULT}
                onClick={() => setChatContentWidth(CHAT_CONTENT_WIDTH_DEFAULT)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                </svg>
              </ConfigButton>
            </div>
            <input
              id="settings-chat-content-width"
              type="range"
              min={CHAT_CONTENT_WIDTH_MIN}
              max={CHAT_CONTENT_WIDTH_MAX}
              step={10}
              value={chatContentWidth}
              onChange={(event) => setChatContentWidth(Number(event.target.value))}
            />
          </div>
        </div>
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.chat")}</h3>
        <div className="settings-chat-options">
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{t("settings.thinkingExpandedDefault")}</span>
            <ConfigSwitch
              checked={thinkingExpanded}
              label={t("settings.thinkingExpandedDefault")}
              onChange={(enabled) => {
                setThinkingExpandedByDefault(enabled);
                setThinkingExpanded(enabled);
              }}
            />
          </div>
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{t("settings.quoteSelection")}</span>
            <ConfigSwitch
              checked={quoteSelectionEnabled}
              label={t("settings.quoteSelection")}
              onChange={onQuoteSelectionChange}
            />
          </div>
          <div className="settings-chat-option settings-chat-switch-option" role="radiogroup" aria-label={t("settings.enterSendMode")}>
            <span>{t("settings.enterSendMode")}</span>
            <div className="settings-send-mode-options">
              <label className="settings-send-mode-option">
                <input
                  type="radio"
                  name="enter-send-mode"
                  value="enter"
                  checked={enterSendMode === "enter"}
                  onChange={() => setEnterSendMode("enter")}
                  className="sr-only"
                />
                <span className="settings-send-mode-label">{t("settings.enterSendModeEnter")}</span>
              </label>
              <label className="settings-send-mode-option">
                <input
                  type="radio"
                  name="enter-send-mode"
                  value="ctrlEnter"
                  checked={enterSendMode === "ctrlEnter"}
                  onChange={() => setEnterSendMode("ctrlEnter")}
                  className="sr-only"
                />
                <span className="settings-send-mode-label">{t("settings.enterSendModeCtrlEnter")}</span>
              </label>
            </div>
          </div>
          {QUEUE_MODE_SETTINGS.map(([key, heading]) => (
            <div key={key} className="settings-chat-option settings-chat-switch-option" role="radiogroup" aria-label={t(heading)}>
              <span>{t(heading)}</span>
              <div className="settings-send-mode-options">
                {QUEUE_MODES.map(([mode, label]) => (
                  <label key={mode} className="settings-send-mode-option">
                    <input
                      type="radio"
                      name={key}
                      value={mode}
                      checked={queueModes?.[key] === mode}
                      disabled={queueModes === null || queueModesSaving}
                      onChange={() => void chooseQueueMode(key, mode)}
                      className="sr-only"
                    />
                    <span className="settings-send-mode-label">{t(label)}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        {queueModesError && <p role="alert" className="settings-general-error">{queueModesError}</p>}
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.notices")}</h3>
        <div className="settings-chat-options">
          {NOTICE_SETTING_KEYS.map((key) => (
            <div key={key} className="settings-chat-option settings-chat-switch-option">
              <span>{t(`settings.notice.${key}`)}</span>
              <ConfigSwitch
                checked={notices?.[key] === true}
                loading={(notices === null && !noticesError) || noticeSaving === key}
                disabled={noticeSaving !== null}
                label={t(`settings.notice.${key}`)}
                describedBy="settings-notices-description"
                onChange={(shown) => void toggleNotice(key, shown)}
              />
            </div>
          ))}
        </div>
        <p id="settings-notices-description" className="settings-general-description">{t("settings.noticesDescription")}</p>
        {noticesError && <p role="alert" className="settings-general-error">{noticesError}</p>}
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.context")}</h3>
        <div className="settings-chat-options">
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{t("settings.autoCompaction")}</span>
            <ConfigSwitch
              checked={autoCompaction === true}
              loading={(autoCompaction === null && !autoCompactionError) || autoCompactionSaving}
              label={t("settings.autoCompaction")}
              describedBy="settings-auto-compaction-description"
              onChange={(enabled) => void toggleAutoCompaction(enabled)}
            />
          </div>
          {compactionModel && thresholdValue !== null && thresholdTriggerTokens !== null && (
            <div className="settings-chat-option settings-chat-range-option">
              <div className="settings-chat-range-header">
                <label htmlFor="settings-auto-compaction-threshold">{t("settings.autoCompactionThreshold")}</label>
                <output htmlFor="settings-auto-compaction-threshold">{thresholdValue.toFixed(1)}%</output>
                <ConfigButton
                  variant="ghost"
                  size="small"
                  className="settings-chat-reset"
                  title={t("settings.autoCompactionThresholdReset")}
                  aria-label={t("settings.autoCompactionThresholdReset")}
                  disabled={!compactionTokens?.modelOverride || thresholdSaving}
                  onClick={() => void resetCompactionThreshold()}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                  </svg>
                </ConfigButton>
              </div>
              <input
                id="settings-auto-compaction-threshold"
                type="range"
                min={COMPACTION_TRIGGER_MIN_PERCENT}
                max={COMPACTION_TRIGGER_MAX_PERCENT}
                step={0.1}
                value={thresholdValue}
                disabled={thresholdSaving}
                aria-valuetext={t("settings.autoCompactionThresholdValue", { percent: thresholdValue.toFixed(1) })}
                aria-describedby="settings-auto-compaction-threshold-description"
                onChange={(event) => setThresholdDraft(Number(event.target.value))}
                onPointerUp={(event) => void saveCompactionThreshold(Number(event.currentTarget.value))}
                onKeyUp={(event) => void saveCompactionThreshold(Number(event.currentTarget.value))}
                onBlur={() => { if (thresholdDraft !== null) void saveCompactionThreshold(thresholdDraft); }}
              />
              <p id="settings-auto-compaction-threshold-description" className="settings-general-description">
                {t("settings.autoCompactionThresholdHint", {
                  tokens: formatCompactCount(thresholdTriggerTokens),
                  context: formatCompactCount(compactionContextWindow),
                })}
              </p>
            </div>
          )}
        </div>
        <p id="settings-auto-compaction-description" className="settings-general-description">{t("settings.autoCompactionDescription")}</p>
        {autoCompactionError && <p role="alert" className="settings-general-error">{autoCompactionError}</p>}
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("hotkeys.dialogTitle")}</h3>
        <div style={{ maxWidth: 420, marginTop: 8 }}>
          <HotkeysSectionsList enterSendMode={enterSendMode} idPrefix="settings-hotkeys-section" />
        </div>
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.sidebar")}</h3>
        <div className="settings-chat-options">
          <div
            className="settings-chat-option settings-chat-switch-option"
            role="radiogroup"
            aria-label={t("settings.filesPlacement")}
            aria-describedby="settings-files-placement-description"
          >
            <span>{t("settings.filesPlacement")}</span>
            <div className="settings-send-mode-options">
              <label className="settings-send-mode-option">
                <input
                  type="radio"
                  name="files-placement"
                  value="below"
                  checked={filesPlacement === "below"}
                  onChange={() => setFilesPlacement("below")}
                  className="sr-only"
                />
                <span className="settings-send-mode-label">{t("settings.filesPlacementBelow")}</span>
              </label>
              <label className="settings-send-mode-option">
                <input
                  type="radio"
                  name="files-placement"
                  value="tab"
                  checked={filesPlacement === "tab"}
                  onChange={() => setFilesPlacement("tab")}
                  className="sr-only"
                />
                <span className="settings-send-mode-label">{t("settings.filesPlacementTab")}</span>
              </label>
            </div>
          </div>
        </div>
        <p id="settings-files-placement-description" className="settings-general-description">{t("settings.filesPlacementDescription")}</p>
      </section>

      {shellSettings && (
        <section className="settings-general-section">
          <h3 className="settings-general-heading">{t("settings.builtinTools")}</h3>
          <p id="settings-builtin-tools-description" className="settings-general-description">{t("settings.builtinToolsDescription")}</p>
          <div className="settings-send-mode-options settings-builtin-tools" role="group" aria-label={t("settings.builtinTools")} aria-describedby="settings-builtin-tools-description">
            {SETTINGS_BUILTIN_TOOLS.map((name) => (
              <label key={name} className="settings-send-mode-option">
                <input
                  type="checkbox"
                  checked={shellSettings.builtinTools.includes(name)}
                  disabled={builtinToolsSaving}
                  onChange={(event) => void toggleBuiltinTool(name, event.target.checked)}
                  className="sr-only"
                />
                <span className="settings-send-mode-label">{name === "bash" && shellSettings.powerShellEnabled ? "powershell" : name}</span>
              </label>
            ))}
          </div>
          {builtinToolsError && <p role="alert" className="settings-general-error">{builtinToolsError}</p>}
        </section>
      )}

      {shellSettings?.isWindows && (
        <section className="settings-general-section">
          <h3 className="settings-general-heading">{t("settings.shellTool")}</h3>
          <p className="settings-general-description">{t("settings.shellToolDescription")}</p>
          <div className="settings-shell-option">
            <span>{t("settings.usePowerShell")}</span>
            <ConfigSwitch
              checked={shellSettings.powerShellEnabled}
              loading={shellSaving}
              label={t("settings.usePowerShell")}
              onChange={(enabled) => void togglePowerShell(enabled)}
            />
          </div>
          {shellError && <p role="alert" className="settings-general-error">{shellError}</p>}
        </section>
      )}

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.power")}</h3>
        <div className="settings-chat-options">
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{t("settings.preventSleep")}</span>
            <ConfigSwitch
              // 开关亮着就必须是真的：这台机器不能防休眠时一律显示为关并禁用，原因写在下面。
              checked={sleepInhibit?.enabled === true && sleepInhibit.supported}
              disabled={sleepInhibit?.supported === false}
              loading={(sleepInhibit === null && !sleepInhibitError) || sleepInhibitSaving}
              label={t("settings.preventSleep")}
              describedBy={sleepNote ? "settings-prevent-sleep-description settings-prevent-sleep-note" : "settings-prevent-sleep-description"}
              onChange={(enabled) => void toggleSleepInhibit(enabled)}
            />
          </div>
        </div>
        <p id="settings-prevent-sleep-description" className="settings-general-description">{t("settings.preventSleepDescription")}</p>
        {sleepNote && (
          <p
            id="settings-prevent-sleep-note"
            role={sleepNote.kind === "failed" ? "alert" : "status"}
            className="settings-general-error"
            style={sleepNote.kind === "failed" ? undefined : { color: "var(--text-dim)" }}
          >
            {t(sleepNote.kind === "failed" ? "settings.preventSleepFailed" : "settings.preventSleepUnavailable", { reason: sleepNote.reason })}
          </p>
        )}
        {sleepInhibitError && <p role="alert" className="settings-general-error">{sleepInhibitError}</p>}
      </section>

      <section className="settings-general-section">
        <HttpProxyForm label={t("settings.httpProxy")} />
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.notifications")}</h3>
        {/* AppShell follows these: it re-sends the push subscription or removes it (#2165). */}
        <div className="settings-chat-options">
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{t("settings.browserNotifications")}</span>
            <ConfigSwitch
              checked={notificationPreferences.enabled}
              label={t("settings.browserNotifications")}
              onChange={(on) => {
                setPushStatus(null);
                setNotificationPreference("enabled", on);
              }}
            />
          </div>
          {NOTIFICATION_KIND_SWITCHES.map(([kind, label]) => (
            <div
              key={kind}
              className={`settings-chat-option settings-chat-switch-option is-nested${notificationPreferences.enabled ? "" : " is-disabled"}`}
            >
              <span>{t(label)}</span>
              <ConfigSwitch
                checked={notificationPreferences[kind]}
                disabled={!notificationPreferences.enabled}
                label={t(label)}
                onChange={(on) => setNotificationPreference(kind, on)}
              />
            </div>
          ))}
        </div>
        <div className="settings-shell-option">
          <span>{notificationState ? t(NOTIFICATION_STATE_LABELS[notificationState]) : ""}</span>
          {/* 没开通知时是“开启”；已授权且页面有 Web Push 时保留“注册推送”（重试 / iOS 主屏应用重注册），主开关关闭时禁用以与上游一致。 */}
          {(permissionWaiting || notificationState === "default" || (notificationState === "granted" && pushAvailable)) && (
            <button
              type="button"
              className="config-button config-button-small config-button-secondary"
              disabled={pushRegistering || permissionWaiting || (notificationState !== "default" && !notificationPreferences.enabled)}
              onClick={() => void registerPush()}
            >
              {permissionWaiting
                ? t("settings.notificationsWaiting")
                : pushRegistering
                  ? t("settings.pushRegisterLoading")
                  : t(notificationState === "default" ? "settings.notificationsEnable" : "settings.pushRegister")}
            </button>
          )}
        </div>
        {permissionWaiting && (
          <p role="status" className="settings-general-description">{t("settings.notificationsWaitingHint")}</p>
        )}
        {pushStatus && (
          <p
            role="status"
            className="settings-general-error"
            style={pushStatus.kind === "ok" ? { color: "var(--accent)" } : undefined}
          >
            {pushStatus.message}
          </p>
        )}
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("common.language")}</h3>
        <div role="radiogroup" aria-label={t("common.language")} className="settings-language-options">
          {supportedLocales.map((plugin) => {
            const selected = locale === plugin.id;
            return (
              <button
                key={plugin.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setLocale(plugin.id as typeof locale)}
                className="settings-language-option"
              >
                <span className="settings-language-radio">
                  {selected && <span className="settings-language-radio-dot" />}
                </span>
                <span className="settings-language-label">{plugin.label}</span>
                <span className="settings-language-code">{plugin.id}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 版本更新检查：沿用「通知」小节的按钮 + 状态行写法，不新增 CSS。 */}
      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.updates")}</h3>
        <p className="settings-general-description">{t("settings.updatesDescription")}</p>
        <div className="settings-shell-option">
          <span>{t("settings.updatesCurrent", { version: process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0" })}</span>
          <button
            type="button"
            className="config-button config-button-small config-button-secondary"
            // 被环境变量关闭时服务端只回占位结果，再点也无意义。
            disabled={updateChecking || updateResult?.disabled === true}
            onClick={() => void checkForUpdates()}
          >
            {updateChecking ? t("settings.updatesChecking") : t("settings.updatesCheck")}
          </button>
        </div>
        {updateResult && (
          <p
            role="status"
            className="settings-general-error"
            style={{ color: updateResult.disabled ? "var(--text-dim)" : "var(--accent)" }}
          >
            {updateResult.disabled ? (
              t("settings.updatesDisabled")
            ) : updateResult.updateAvailable ? (
              // 整句都是链接：加下划线，免得和「已是最新」那行纯文字长得一样、看不出能点。
              <a href={updateResult.releaseUrl} target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>
                {t("appUpdate.releaseNotes", { version: updateResult.latestVersion })}
              </a>
            ) : (
              t("settings.updatesUpToDate", { version: updateResult.currentVersion })
            )}
          </p>
        )}
        {updateError && <p role="alert" className="settings-general-error">{t("settings.updatesFailed")} {updateError}</p>}
      </section>

      {webAuthEnabled && (
        <section className="settings-general-section">
          <ConfigButton variant="secondary" disabled={loggingOut} onClick={() => void logOut()}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10 17l5-5-5-5M15 12H3M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
            </svg>
            {loggingOut ? t("auth.loggingOut") : t("auth.logOut")}
          </ConfigButton>
          {logoutError && <p role="alert" className="settings-general-error">{logoutError}</p>}
        </section>
      )}
    </div>
  );
}

// A phone shows Settings one level at a time: the sections, a section (its list), a row's detail.
type PhoneLevel = "home" | "section" | "detail";

const PHONE_PARENT_LEVEL: Record<PhoneLevel, PhoneLevel> = { home: "home", section: "home", detail: "section" };
const PHONE_LEVEL_DEPTH: Record<PhoneLevel, number> = { home: 0, section: 1, detail: 2 };
const PHONE_LEVEL_EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/**
 * A phone's level change slides the new level in: from the right going in,
 * from the left (a shorter way, fading up) going back, as a navigation stack
 * does. The header's Back and title fade in with it. Only the new level moves
 * (the old one is gone at once), so the main area clips it; nothing moves
 * under prefers-reduced-motion.
 */
function animatePhoneLevelChange(main: HTMLElement | null, header: HTMLElement | null, from: PhoneLevel, to: PhoneLevel) {
  if (!main || typeof main.animate !== "function") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const forward = PHONE_LEVEL_DEPTH[to] > PHONE_LEVEL_DEPTH[from];
  main.animate(forward
    ? [
      { transform: "translateX(100%)", boxShadow: "-12px 0 24px rgba(0, 0, 0, 0.12)" },
      { transform: "translateX(0)", boxShadow: "-12px 0 24px rgba(0, 0, 0, 0)" },
    ]
    : [{ transform: "translateX(-30%)", opacity: 0.4 }, { transform: "translateX(0)", opacity: 1 }], {
    duration: 280,
    easing: PHONE_LEVEL_EASING,
  });
  header?.querySelectorAll<HTMLElement>(".settings-phone-back, .settings-dialog-title").forEach((element) => {
    element.animate([
      { opacity: 0, transform: `translateX(${forward ? 16 : -16}px)` },
      { opacity: 1, transform: "translateX(0)" },
    ], { duration: 220, easing: PHONE_LEVEL_EASING });
  });
}

/**
 * The phone's level, with an entry in the browser history for each level
 * entered, so the system Back gesture goes up one level instead of leaving the
 * page. The entry copies the current history state (Next's router reads it)
 * and keeps the URL. Closing Settings drops the entries it added.
 */
function usePhoneSettingsLevel(isPhone: boolean, openAtHome: boolean) {
  const [level, setLevel] = useState<PhoneLevel>(openAtHome ? "home" : "section");
  // A desktop shows a section, so a window narrowed to a phone's width stays
  // on it instead of falling back to the level the panel opened at.
  if (!isPhone && level !== "section") setLevel("section");
  const levelRef = useRef(level);
  levelRef.current = level;
  const pushedRef = useRef(0);
  // At the level the panel opened at there is no entry of its own to go back over.
  const [atEntryLevel, setAtEntryLevel] = useState(true);

  useEffect(() => {
    if (!isPhone) return;
    const onPopState = () => {
      if (pushedRef.current === 0) return;
      pushedRef.current -= 1;
      setAtEntryLevel(pushedRef.current === 0);
      setLevel((current) => PHONE_PARENT_LEVEL[current]);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [isPhone]);

  const enter = useCallback((next: PhoneLevel) => {
    if (!isPhone) return;
    window.history.pushState(window.history.state, "");
    pushedRef.current += 1;
    setAtEntryLevel(false);
    setLevel(next);
  }, [isPhone]);

  const goUp = useCallback(() => {
    // An entry this panel added: popstate goes up, as the system Back does.
    if (pushedRef.current > 0) window.history.back();
    else setLevel((current) => PHONE_PARENT_LEVEL[current]);
  }, []);

  const dropHistory = useCallback(() => {
    const pushed = pushedRef.current;
    pushedRef.current = 0;
    if (pushed > 0) window.history.go(-pushed);
  }, []);

  return { level, levelRef, atEntryLevel, enter, goUp, dropHistory };
}

export function SettingsPanel({
  cwd,
  sessionId,
  initialSection,
  modelsTarget = null,
  openAtHome = false,
  onClose: closeSettings,
  onSessionReloaded,
  quoteSelectionEnabled,
  onQuoteSelectionChange,
  projectTrust,
  onOpenTrustDialog,
  onProjectTrustChanged,
}: Props) {
  const { t } = useI18n();
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [mountedSections, setMountedSections] = useState<ReadonlySet<SettingsSection>>(
    () => new Set([section]),
  );
  // Which sections need a project is decided once, in lib/settings-navigation.ts.
  const sections: { id: SettingsSection; label: string; requiresProject: boolean }[] = ([
    { id: "general", label: t("settings.general") },
    { id: "models", label: t("common.models") },
    { id: "skills", label: t("common.skills") },
    { id: "agents", label: t("common.agents") },
    { id: "plugins", label: t("common.plugins") },
    { id: "mcp", label: t("settings.mcp") },
  ] as const).map((item) => ({ ...item, requiresProject: settingsSectionRequiresProject(item.id) }));
  const sectionRequiresProject = settingsSectionRequiresProject(section);
  const isPhone = useIsMobile();
  const phone = usePhoneSettingsLevel(isPhone, openAtHome);
  const { dropHistory, enter: enterPhoneLevel, goUp: goUpPhoneLevel, levelRef: phoneLevelRef } = phone;
  const headerRef = useRef<HTMLDivElement>(null);
  const backdropPressRef = useRef(false);
  const mainRef = useRef<HTMLElement>(null);
  /** Sections whose draft would be lost by closing, reported by their panels. */
  const dirtySectionsRef = useRef(new Set<SettingsSection>());
  const reportDirty = useCallback((section: SettingsSection, dirty: boolean) => {
    if (dirty) dirtySectionsRef.current.add(section);
    else dirtySectionsRef.current.delete(section);
  }, []);
  const reportModelsDirty = useCallback((dirty: boolean) => reportDirty("models", dirty), [reportDirty]);
  const reportAgentsDirty = useCallback((dirty: boolean) => reportDirty("agents", dirty), [reportDirty]);
  const shownPhoneLevelRef = useRef(phone.level);
  // Before paint, so the new level never shows in place first.
  useLayoutEffect(() => {
    const from = shownPhoneLevelRef.current;
    shownPhoneLevelRef.current = phone.level;
    if (isPhone && from !== phone.level) animatePhoneLevelChange(mainRef.current, headerRef.current, from, phone.level);
  }, [isPhone, phone.level]);
  const onClose = useCallback(() => {
    if (dirtySectionsRef.current.size > 0 && !window.confirm(t("settings.discardChanges"))) return;
    dropHistory();
    closeSettings();
  }, [closeSettings, dropHistory, t]);
  // The system Back where the history has no level left: up to the sections
  // when the panel opened inside one, as the header's Back, then out of Settings.
  useBackToClose(isPhone && phone.atEntryLevel, () => {
    if (phone.level === "home") onClose();
    else goUpPhoneLevel();
  });
  const sectionLabel = sections.find((item) => item.id === section)?.label ?? t("settings.title");
  // Named by the detail's active row (ConfigSidebarItem); none until one reports.
  const [detailTitle, setDetailTitle] = useState<string | null>(null);
  const detailNavigation = useMemo<ConfigDetailNavigation>(() => ({
    detailOpen: phone.level === "detail",
    openDetail: () => {
      if (phoneLevelRef.current !== "section") return;
      setDetailTitle(null);
      enterPhoneLevel("detail");
    },
    closeDetail: () => {
      if (phoneLevelRef.current === "detail") goUpPhoneLevel();
    },
    reportDetailTitle: setDetailTitle,
  }), [enterPhoneLevel, goUpPhoneLevel, phone.level, phoneLevelRef]);

  useEffect(() => setLastSettingsSection(initialSection), [initialSection]);

  // Bubble phase, unless something nearer handled the key. The trust dialog,
  // which opens above Settings, takes Escape in the capture phase and stops it,
  // so one Escape closes that dialog and leaves Settings open.
  useEffect(() => listenForPanelEscape(document, onClose), [onClose]);

  // Focus moves into Settings as it opens and back to what had it once it closes. Left
  // on the chat composer (a bare /mcp opens Settings from there), Escape would reach the
  // composer first and stop a running agent, which also kept Settings open. A layout
  // effect, so the opener is read before a section focuses its own search box.
  const dialogRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => focusModalPanel(document, dialogRef.current, {
    restoreTextEntry: !window.matchMedia?.("(pointer: coarse)").matches,
  }), []);

  useEffect(() => {
    if (cwd || !sectionRequiresProject) return;
    setSection("general");
    setMountedSections((current) => new Set(current).add("general"));
    setLastSettingsSection("general");
  }, [cwd, sectionRequiresProject]);

  const activateSection = (nextSection: SettingsSection) => {
    setMountedSections((current) => new Set(current).add(nextSection));
    setSection(nextSection);
    setLastSettingsSection(nextSection);
  };

  const openSectionFromHome = (nextSection: SettingsSection) => {
    activateSection(nextSection);
    enterPhoneLevel("section");
  };

  const sectionHost = (id: SettingsSection, content: ReactNode) => mountedSections.has(id) ? (
    <div
      key={id}
      hidden={section !== id || phone.level === "home"}
      data-phone-level={isPhone ? phone.level : undefined}
      className="settings-section-host"
    >
      {content}
    </div>
  ) : null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t("settings.title")}
      tabIndex={-1}
      onPointerDown={(event) => {
        backdropPressRef.current = event.target === event.currentTarget;
      }}
      onPointerCancel={() => { backdropPressRef.current = false; }}
      onClick={(event) => {
        const pressedBackdrop = backdropPressRef.current;
        backdropPressRef.current = false;
        if (pressedBackdrop && event.target === event.currentTarget) onClose();
      }}
      className="settings-dialog-backdrop motion-open-backdrop"
    >
      <div className="settings-dialog-surface motion-open-dialog">
        <div ref={headerRef} className="settings-dialog-header">
          {isPhone && phone.level !== "home" && (() => {
            const backName = phone.level === "detail" ? sectionLabel : t("settings.title");
            return (
              <button
                type="button"
                className="settings-phone-back"
                onClick={goUpPhoneLevel}
                aria-label={t("settings.backTo", { name: backName })}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 18-6-6 6-6" />
                </svg>
                <span>{backName}</span>
              </button>
            );
          })()}
          {/* A phone names the level it shows: Settings, the section, the detail's row. */}
          <strong className="settings-dialog-title">
            {!isPhone || phone.level === "home"
              ? t("settings.title")
              : phone.level === "section" ? sectionLabel : detailTitle}
          </strong>
          <nav aria-label={t("settings.title")} className="settings-section-tabs">
            {sections.map((item) => {
              const selected = section === item.id;
              const disabled = item.requiresProject && !cwd;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="settings-section-tab"
                  disabled={disabled}
                  title={disabled ? t("settings.projectRequired") : item.label}
                  aria-current={selected ? "page" : undefined}
                  onClick={() => activateSection(item.id)}
                >
                  <SettingsSectionIcon section={item.id} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <button type="button" onClick={onClose} title={t("i18n.close")} aria-label={t("i18n.close")} className="config-close-button settings-dialog-close">×</button>
        </div>

        <main ref={mainRef} className="settings-dialog-main">
          {isPhone && phone.level === "home" && (
            <nav aria-label={t("settings.title")} className="settings-phone-home">
              {sections.map((item) => {
                const disabled = item.requiresProject && !cwd;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="settings-phone-home-item"
                    disabled={disabled}
                    aria-describedby={disabled ? `settings-phone-home-${item.id}-note` : undefined}
                    onClick={() => openSectionFromHome(item.id)}
                  >
                    <SettingsSectionIcon section={item.id} size={20} />
                    <span className="settings-phone-home-label">
                      <span>{item.label}</span>
                      {disabled && (
                        <span id={`settings-phone-home-${item.id}-note`} className="settings-phone-home-note">
                          {t("settings.projectRequired")}
                        </span>
                      )}
                    </span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="settings-phone-home-chevron">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                );
              })}
            </nav>
          )}
          <ConfigDetailNavigationContext.Provider value={detailNavigation}>
          {sectionHost("general", <GeneralSettings sessionId={sessionId} onSessionReloaded={onSessionReloaded} quoteSelectionEnabled={quoteSelectionEnabled} onQuoteSelectionChange={onQuoteSelectionChange} />)}
          {sectionHost("models", <ModelsConfig embedded cwd={cwd} onClose={onClose} onDirtyChange={reportModelsDirty} initialTarget={initialSection === "models" ? modelsTarget : null} />)}
          {/* Visited sections stay mounted, so the ones whose answer depends on trust take the page's
              status and load again in place when trusting from Settings › MCP changes it. */}
          {cwd && sectionHost("skills", <SkillsConfig embedded key={cwd} cwd={cwd} trust={projectTrust} onClose={onClose} />)}
          {cwd && sectionHost("agents", <AgentsConfig embedded key={cwd} cwd={cwd} sessionId={sessionId} trust={projectTrust} onClose={onClose} onReloaded={onSessionReloaded} onDirtyChange={reportAgentsDirty} />)}
          {cwd && sectionHost("plugins", <PluginsConfig embedded key={cwd} cwd={cwd} sessionId={sessionId} trust={projectTrust} onClose={onClose} onReloaded={onSessionReloaded} />)}
          {/* No project needed: the global mcp.json is listed alone, and a project adds its group. */}
          {sectionHost("mcp", <McpConfig embedded key={cwd ?? ""} cwd={cwd} trust={projectTrust} onTrustProject={onOpenTrustDialog} onProjectTrustChanged={onProjectTrustChanged} onClose={onClose} />)}
          </ConfigDetailNavigationContext.Provider>
        </main>
      </div>
    </div>
  );
}
