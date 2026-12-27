export const NOTIFICATIONS_REFRESH_EVENT = "lendcore:notifications-refresh";

export function triggerNotificationsRefresh(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(NOTIFICATIONS_REFRESH_EVENT));
}
