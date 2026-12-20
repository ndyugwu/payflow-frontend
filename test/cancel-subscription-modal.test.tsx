// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CancelSubscriptionModal } from "@/components/CancelSubscriptionModal";
import { I18nProvider } from "@/i18n/provider";

afterEach(cleanup);

describe("CancelSubscriptionModal", () => {
  it("renders confirmation details explaining immediate cancellation and fund retention", () => {
    const onClose = vi.fn();
    const onConfirmCancel = vi.fn();

    render(
      <I18nProvider>
        <CancelSubscriptionModal
          open
          onClose={onClose}
          onConfirmCancel={onConfirmCancel}
          subscriptionName="Pro Plan"
        />
      </I18nProvider>,
    );

    expect(screen.getByRole("dialog", { name: "Cancel Pro Plan?" })).toBeTruthy();
    expect(
      screen.getByText(/Cancellation is immediate\. Any unspent funds remain yours\./),
    ).toBeTruthy();
  });

  it("handles loading and successful cancellation", async () => {
    const onClose = vi.fn();
    let resolvePromise: () => void = () => {};
    const promise = new Promise<void>((res) => {
      resolvePromise = res;
    });
    const onConfirmCancel = vi.fn().mockReturnValue(promise);

    render(
      <I18nProvider>
        <CancelSubscriptionModal
          open
          onClose={onClose}
          onConfirmCancel={onConfirmCancel}
          subscriptionName="Pro Plan"
        />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    expect(screen.getByRole("button", { name: /Cancelling/ })).toBeTruthy();

    resolvePromise();
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("handles error states when cancellation fails", async () => {
    const onClose = vi.fn();
    const onConfirmCancel = vi.fn().mockRejectedValue(new Error("Network error"));

    render(
      <I18nProvider>
        <CancelSubscriptionModal
          open
          onClose={onClose}
          onConfirmCancel={onConfirmCancel}
          subscriptionName="Pro Plan"
        />
      </I18nProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Network error");
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("handles empty states when there are no subscriptions", () => {
    const onClose = vi.fn();

    render(
      <I18nProvider>
        <CancelSubscriptionModal
          open
          onClose={onClose}
          onConfirmCancel={vi.fn()}
          isEmpty
        />
      </I18nProvider>,
    );

    expect(screen.getByRole("dialog", { name: "No subscriptions to cancel" })).toBeTruthy();
    expect(
      screen.getByText(/You currently do not have any active subscriptions/),
    ).toBeTruthy();
  });
});
