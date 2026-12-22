export interface SubscribeDraft {
  planId?: string;
  depositAmount?: string;
  referralCode?: string;
}

const STORAGE_KEY = "payflow_subscribe_draft";

export function saveSubscribeDraft(draft: SubscribeDraft): void {
  if (typeof window === "undefined") return;
  try {
    const existing = loadSubscribeDraft();
    const merged = { ...existing, ...draft };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage errors
  }
}

export function loadSubscribeDraft(): SubscribeDraft {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return {
        planId: typeof parsed.planId === "string" ? parsed.planId : undefined,
        depositAmount: typeof parsed.depositAmount === "string" ? parsed.depositAmount : undefined,
        referralCode: typeof parsed.referralCode === "string" ? parsed.referralCode : undefined,
      };
    }
  } catch {
    // Ignore read errors
  }
  return {};
}

export function clearSubscribeDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore errors
  }
}
