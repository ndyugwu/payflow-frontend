import { describe, expect, it, beforeEach } from "vitest";
import { saveSubscribeDraft, loadSubscribeDraft, clearSubscribeDraft } from "../src/lib/subscribe-draft";

describe("subscribe draft storage", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("saves and loads plan ID, deposit amount, and referral code", () => {
    saveSubscribeDraft({
      planId: "12",
      depositAmount: "50",
      referralCode: "REF123",
    });

    const draft = loadSubscribeDraft();
    expect(draft.planId).toBe("12");
    expect(draft.depositAmount).toBe("50");
    expect(draft.referralCode).toBe("REF123");
  });

  it("does not save wallet address even if passed", () => {
    // @ts-expect-error testing security constraint
    saveSubscribeDraft({ planId: "1", address: "G123..." });
    const draft = loadSubscribeDraft();
    expect(draft).not.toHaveProperty("address");
  });

  it("clears draft on clearSubscribeDraft", () => {
    saveSubscribeDraft({ planId: "5" });
    clearSubscribeDraft();
    expect(loadSubscribeDraft()).toEqual({});
  });
});
