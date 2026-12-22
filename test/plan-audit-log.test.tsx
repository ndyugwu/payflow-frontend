// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@/lib/../node_modules/@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanAuditLog } from "@/components/PlanAuditLog";

const apiMock = vi.hoisted(() => (
  {
    plans: vi.fn(),
    planAuditLog: vi.fn(),
  }
));

vi.mock("@/lib/api", () => ({ api: apiMock }));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("PlanAuditLog component", () => {
  it("renders plan audit log table with required columns and data", async () => {
    apiMock.plans.mockResolvedValue({
      plans: [
        { id: 1, merchant: "MERCHANT_A", name: "Pro Plan", token: "TOK", amount: "10000000", period: 86400, active: 1, ledger: 100 },
      ],
    });
    apiMock.planAuditLog.mockResolvedValue({
      events: [
        {
          id: "evt-1",
          timestamp: 1700000000,
          actor: "MERCHANT_A",
          plan_id: 1,
          change_type: "price_change",
          old_value: "10 XLM",
          new_value: "15 XLM",
        },
      ],
    });

    render(<PlanAuditLog merchant="MERCHANT_A" apiConfigured={true} />);

    expect(await screen.findByText("price_change")).toBeTruthy();
    expect(screen.getByText("10 XLM")).toBeTruthy();
    expect(screen.getByText("15 XLM")).toBeTruthy();
    expect(screen.getByText("#1")).toBeTruthy();

    const table = screen.getByRole("table", { name: /Plan audit log table/i });
    const headers = Array.from(table.querySelectorAll("thead th"));
    expect(headers.map((h) => h.textContent)).toEqual([
      "Timestamp",
      "Actor",
      "Plan",
      "Change type",
      "Old value",
      "New value",
    ]);
  });
});
