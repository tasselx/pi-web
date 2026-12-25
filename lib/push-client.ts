/**
 * Client-side Web Push subscription. Set up once the Notification permission
 * is granted; silently no-ops on unsupported browsers (e.g. iOS Safari < 16.4
 * or non-PWA contexts) so the existing in-page notification path keeps working
 * as a fallback.
 *
 * The notification switches (lib/notification-preferences.ts) decide what the
 * server pushes: the subscription carries the kinds it wants, and the master
 * switch off removes it. The service worker shows every push it gets (iOS
 * revokes a subscription whose push shows nothing), so nothing is filtered
 * there.
 */

import { pushNotificationKinds, type NotificationPreferences } from "./notification-preferences";

// The last subscription sent from this page and what it said; the same request is not sent again.
let sent: { request: string; promise: Promise<boolean> } | null = null;
// Subscribing and unsubscribing run one at a time, so a quick off and on lands in that order.
let queue: Promise<unknown> = Promise.resolve();

function serialized<T>(operation: () => Promise<T>): Promise<T> {
  const run = queue.then(operation, operation);
  queue = run.catch(() => {});
  return run;
}

// 一次注册最多等这么久，超时按失败算（见 setupPushSubscription）。
const PUSH_SETUP_TIMEOUT_MS = 15_000;

// Standard base64url → Uint8Array conversion for applicationServerKey.
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported(): boolean {
  return typeof window !== "undefined"
    && "serviceWorker" in navigator
    && "PushManager" in window
    && "Notification" in window;
}

/**
 * 这个页面有没有 service worker 注册：Web Push 靠它，没有就谈不上推送。
 * 开发环境不注册（components/PwaRegistration.tsx），生产里注册失败时也一样。
 */
export async function hasPushRegistration(): Promise<boolean> {
  if (!isPushSupported()) return false;
  try {
    return Boolean(await navigator.serviceWorker.getRegistration());
  } catch {
    return false;
  }
}

/**
 * Subscribe this browser and send the subscription with the kinds it wants.
 * Does nothing while the master switch is off; sends again when the locale or
 * a kind changes (the server upserts by endpoint).
 */
export function setupPushSubscription(locale: string, preferences: NotificationPreferences): Promise<boolean> {
  if (!preferences.enabled || !isPushSupported() || Notification.permission !== "granted") return Promise.resolve(false);
  const kinds = pushNotificationKinds(preferences);
  const request = JSON.stringify({ locale, ...kinds });
  if (sent?.request === request) return sent.promise;

  const attempt = serialized(async () => {
    try {
      // navigator.serviceWorker.ready 只在页面有注册时才会完成。没有注册（开发环境就是这样）
      // 还去等它，设置页的“注册中…”会永远转下去，缓存在 sent 里的这次尝试也永远结束不了。
      if (!(await hasPushRegistration())) return false;
      const configResponse = await fetch("/api/push/config");
      if (!configResponse.ok) return false;
      const { publicKey } = await configResponse.json() as { publicKey?: string };
      if (!publicKey) return false;

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      const response = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: subscription.toJSON(), locale, ...kinds }),
      });
      return response.ok;
    } catch {
      return false;
    }
  });

  // 等浏览器推送服务的时间有上限：Chrome 的推送服务（FCM）连不上时 subscribe() 可以一直不返回，
  // 设置页的“注册中…”就一直转，缓存在 sent 里的这次尝试还会拦住之后每一次重试。
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), PUSH_SETUP_TIMEOUT_MS);
  });
  const bounded = Promise.race([attempt, timeout]).finally(() => clearTimeout(timer));
  const entry = { request, promise: bounded };
  sent = entry;
  // Retry on the next trigger (e.g. the next permission grant) rather than
  // caching a transient failure forever.
  void bounded.then((ok) => {
    if (!ok && sent === entry) sent = null;
  });
  return bounded;
}

/**
 * The master switch went off: drop this browser's subscription on the server
 * and in the browser. A browser with none does nothing.
 */
export function removePushSubscription(): Promise<boolean> {
  if (!isPushSupported()) return Promise.resolve(false);
  sent = null;
  return serialized(async () => {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) return true;
      // The server's record first: if that request fails, the subscription stays and the next
      // page load (AppShell, master off) tries both again.
      const response = await fetch("/api/push/subscribe", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
      if (!response.ok) return false;
      return await subscription.unsubscribe();
    } catch {
      return false;
    }
  });
}
