"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Notice } from "@/components/ui";

export interface CancelSubscriptionModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmCancel: () => Promise<void> | void;
  subscriptionName?: string;
  isEmpty?: boolean;
}

export function CancelSubscriptionModal({
  open,
  onClose,
  onConfirmCancel,
  subscriptionName = "Subscription",
  isEmpty = false,
}: CancelSubscriptionModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm() {
    try {
      setBusy(true);
      setError(null);
      await onConfirmCancel();
      setBusy(false);
      onClose();
    } catch (err: any) {
      setBusy(false);
      setError(err?.message || "Failed to cancel subscription. Please try again.");
    }
  }

  if (isEmpty) {
    return (
      <ConfirmDialog
        open={open}
        onCancel={onClose}
        onConfirm={onClose}
        title="No subscriptions to cancel"
        confirmLabel="Close"
        cancelLabel="Close"
      >
        <p className="text-sm text-fg-muted">
          You currently do not have any active subscriptions to cancel.
        </p>
      </ConfirmDialog>
    );
  }

  return (
    <ConfirmDialog
      open={open}
      onCancel={onClose}
      onConfirm={handleConfirm}
      title={`Cancel ${subscriptionName}?`}
      confirmLabel="Confirm cancellation"
      busy={busy}
      busyLabel="Cancelling..."
      danger
      error={error}
      outcomeSummary="Cancellation is immediate. Any unspent funds remain yours."
    >
      <p className="text-sm text-fg">
        Are you sure you want to sign off on cancelling this subscription? This action stops billing immediately.
      </p>
    </ConfirmDialog>
  );
}
