import { existsSync } from "node:fs";
import { getGlobalSettingsPath, readGlobalSettingsUnlocked, updateGlobalSettings } from "./global-settings-file";

// Settings › General 的「运行时防止系统休眠」开关，存在全局 settings.json 的 piWebPreventSleep 里。
// 这是 pi-web 自己的键：pi 的 SettingsManager 写回设置时会保留它不认识的键，所以不会被冲掉。
// 默认关，关就是删键（和 showCacheMissNotices 一样），没有设置文件时「关」什么都不用建。

export const PREVENT_SLEEP_KEY = "piWebPreventSleep";

/**
 * 不拿 settings.json 的锁：这个读取发生在 agent 事件的热路径上（每次运行状态转换），
 * 和 pi 的 SettingsManager 抢同一把锁会拖住会话本身（首读时曾让子会话重新打开拿不到 packages）。
 * 写入是整文件覆盖，可能读到写了一半的内容；那时就当没这个键（默认关）。
 */
export function readPreventSleep(settingsPath = getGlobalSettingsPath()): Promise<boolean> {
  return Promise.resolve(
    readGlobalSettingsUnlocked(settingsPath, (settings) => settings[PREVENT_SLEEP_KEY] === true, false),
  );
}

export async function writePreventSleep(enabled: boolean, settingsPath = getGlobalSettingsPath()): Promise<void> {
  if (!enabled && !existsSync(settingsPath)) return;
  await updateGlobalSettings(settingsPath, (settings) => {
    if (enabled) settings[PREVENT_SLEEP_KEY] = true;
    else delete settings[PREVENT_SLEEP_KEY];
  });
}
