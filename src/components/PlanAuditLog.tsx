"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/provider";
import { api, type ApiPlan } from "@/lib/api";
import type { ApiPlanAuditEntry } from "@/lib/plans";
import { AddressDisplay } from "./AddressDisplay";
import { Empty, Notice, Panel, SkeletonRows } from "./ui";
import { useReducedData } from "@/lib/useReducedData";

type PlanAuditState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "error" }
  | { status: "data"; entries: ApiPlanAuditEntry[] };

interface PlanAuditLogProps {
  merchant: string;
  apiConfigured: boolean;
}

export function PlanAuditLog({ merchant, apiConfigured }: PlanAuditLogProps) {
  const { t: tr, formatNumber } = useI18n();
  const reducedData = useReducedData();
  const [forceLoad, setForceLoad] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string>("all");
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [state, setState] = useState<PlanAuditState>({ status: "loading" });
  const pausedForReducedData = apiConfigured && reducedData && !forceLoad;

  useEffect(() => {
    if (!apiConfigured) return;
    void api.plans().then((res) => {
      if (res) {
        setPlans(res.plans.filter((p) => p.merchant === merchant));
      }
    });
  }, [apiConfigured, merchant]);

  useEffect(() => {
    if (!apiConfigured) {
      setState({ status: "unavailable" });
      return;
    }
    if (pausedForReducedData) {
      return;
    }

    let live = true;
    setState({ status: "loading" });
    const planIdNum = selectedPlanId === "all" ? undefined : Number(selectedPlanId);
    void api
      .planAuditLog(merchant, planIdNum)
      .then((body) => {
        if (!live) return;
        if (body === null) {
          setState({ status: "unavailable" });
          return;
        }
        setState({ status: "data", entries: body.events });
      })
      .catch(() => {
        if (live) setState({ status: "unavailable" });
      });

    return () => {
      live = false;
    };
  }, [apiConfigured, merchant, selectedPlanId, pausedForReducedData]);

  return (
    <Panel
      title={tr("Plan audit log")}
      subtitle={tr("Chronological log of changes made to each plan, including price changes and deactivations.")}
      actions={
        plans.length > 0 ? (
          <div className="flex items-center gap-2">
            <label htmlFor="plan-audit-filter" className="text-xs text-muted">
              {tr("Filter plan")}:
            </label>
            <select
              id="plan-audit-filter"
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="rounded border border-edge bg-panel px-2 py-1 text-xs"
            >
              <option value="all">{tr("All plans")}</option>
              {plans.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  #{p.id}: {p.name}
                </option>
              ))}
            </select>
          </div>
        ) : undefined
      }
    >
      {!apiConfigured ? (
        <Notice tone="info">
          {
            tr(
              "Plan audit log requires the payflow backend. Configure NEXT_PUBLIC_API_URL to enable this history.",
            )
          }
        </Notice>
      ) : pausedForReducedData ? (
        <Empty
          title={tr("Plan audit log paused to save data")}
          action={
            <button
              type="button"
              className="btn-ghost text-xs"
              onClick={() => setForceLoad(true)}
            >
              {tr("Load audit log")}
            </button>
          }
        >
          {tr("Automatic audit log requests are paused when reduced-data mode is active.")}
        </Empty>
      ) : state.status === "loading" ? (
        <SkeletonRows rows={3} label={tr("Loading plan audit log")} />
      ) : state.status === "unavailable" ? (
        <Empty title={tr("Plan audit log unavailable")}>
          {tr("The payflow backend is not reachable or does not serve plan audit logs yet.")}
        </Empty>
      ) : state.status === "error" ? (
        <Notice tone="error">
          {tr("Failed to load plan audit log.")}
        </Notice>
      ) : state.entries.length === 0 ? (
        <Empty title={tr("No plan changes recorded")}>
          {tr("No audit entries found for the selected plan filter.")}
        </Empty>
      ) : (
        <div
          className="overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          role="region"
          aria-label={tr("Plan audit log table")}
          tabIndex={0}
        >
          <table className="w-full text-start text-sm">
            <caption className="sr-only">
              {tr("Chronological log of changes made to each plan: timestamp, actor, change type, old value, new value")}
            </caption>
            <thead>
              <tr className="border-b border-edge text-muted">
                <th scope="col" className="py-2 pr-3 font-medium">{tr("Timestamp")}</th>
                <th scope="col" className="py-2 pr-3 font-medium">{tr("Actor")}</th>
                <th scope="col" className="py-2 pr-3 font-medium">{tr("Plan")}</th>
                <th scope="col" className="py-2 pr-3 font-medium">{tr("Change type")}</th>
                <th scope="col" className="py-2 pr-3 font-medium">{tr("Old value")}</th>
                <th scope="col" className="py-2 pr-3 font-medium">{tr("New value")}</th>
              </tr>
            </thead>
            <tbody>
              {state.entries.map((entry) => (
                <tr key={entry.id} className="border-b border-edge last:border-0">
                  <td className="py-2 pr-3 tabular-nums text-muted">
                    {new Date(entry.timestamp * 1000).toLocaleString()}
                  </td>
                  <td className="py-2 pr-3 font-mono">
                    <AddressDisplay address={entry.actor} />
                  </td>
                  <td className="py-2 pr-3 tabular-nums">
                    #{entry.plan_id}
                  </td>
                  <td className="py-2 pr-3 font-medium">
                    {entry.change_type}
                  </td>
                  <td className="py-2 pr-3 font-mono text-muted">
                    {entry.old_value || "—"}
                  </td>
                  <td className="py-2 pr-3 font-mono">
                    {entry.new_value || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
