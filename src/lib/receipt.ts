import type { ApiCharge, ApiMandate, ApiPlan } from "./api";
import type { TokenMeta } from "./token";
import { fromStroops } from "./format";
import { api, type ApiCharge, type ApiMandate } from "@/lib/api";
import { mandateToApi } from "@/lib/chain";
import { config } from "@/lib/config";
import { feeSplit, type TokenMeta } from "@/lib/format";
import { payflow, server } from "@/lib/lazy-payflow";
import { loadTokenMeta } from "@/lib/token";


export interface ParsedReceiptParams {
  txHash: string | null;
  mandateId: number | null;
  error: string | null;
}

/**
 * Validate query parameters for the receipt route.
 * Accepts tx (transaction hash) and mandate (mandate ID).
 */
export function parseReceiptParams(params: {
  tx?: string | null;
  mandate?: string | null;
}): ParsedReceiptParams {
  const tx = params.tx?.trim() || null;
  const mandateRaw = params.mandate?.trim() || null;

  if (!tx && !mandateRaw) {
    return {
      txHash: null,
      mandateId: null,
      error: "Missing transaction hash (?tx=…) and mandate ID (?mandate=…).",
    };
  }
  if (!tx) {
    return {
      txHash: null,
      mandateId: null,
      error: "Missing transaction hash (?tx=…).",
    };
  }
  if (!mandateRaw) {
    return {
      txHash: tx,
      mandateId: null,
      error: "Missing mandate ID (?mandate=…).",
    };
  }

  const mandateId = Number(mandateRaw);
  if (!Number.isInteger(mandateId) || mandateId < 0) {
    return {
      txHash: tx,
      mandateId: null,
      error: "Invalid mandate ID: must be a non-negative integer.",
    };
  }

  return {
    txHash: tx,
    mandateId,
    error: null,
  };
}

export function receiptShareUrl(
  currentUrl: string,
  receipt: Pick<ReceiptData, "txHash" | "mandateId">,
): string {
  const url = new URL(currentUrl);
  url.search = "";
  url.hash = "";
  url.searchParams.set("tx", receipt.txHash);
  url.searchParams.set("mandate", String(receipt.mandateId));
  return url.toString();
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * Format a timestamp (in milliseconds) into a clear UTC date/time string.
 */
export function formatReceiptDate(timestampMs: number | null): string {
  if (timestampMs === null || !Number.isFinite(timestampMs) || timestampMs <= 0) {
    return "—";
  }
  const date = new Date(timestampMs);
  const day = date.getUTCDate();
  const month = MONTHS[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  const hours = String(date.getUTCHours()).padStart(2, "0");
  const minutes = String(date.getUTCMinutes()).padStart(2, "0");
  return `${day} ${month} ${year}, ${hours}:${minutes} UTC`;
}

export interface ReceiptData {
  txHash: string;
  mandateId: number;
  date: string;
  timestamp: number | null;
  subscriber: string;
  merchant: string;
  gross: bigint;
  fee: bigint;
  net: bigint;
  tokenMeta: TokenMeta;
  chargeNumber: number | null;
  totalCharges: number | null;
  ledger: number | null;
  period: number;
  planId: number;
  source: "api" | "contract-estimate";
}

/**
 * Pure builder creating a ReceiptData record from charge, mandate, and token metadata.
 * Ensures amounts stay bigint in their smallest unit (stroops).
 */
export function buildReceiptData(
  charge: ApiCharge | null,
  mandate: ApiMandate,
  tokenMeta: TokenMeta,
  txTimestamp: number | null,
  txHash: string,
): ReceiptData {
  let gross: bigint;
  let fee: bigint;
  let net: bigint;
  let chargeNumber: number | null = null;
  let ledger: number | null = null;
  let source: "api" | "contract-estimate" = "contract-estimate";

  if (charge) {
    gross = BigInt(charge.amount);
    fee = BigInt(charge.fee);
    net = gross - fee;
    chargeNumber = charge.charges_made;
    ledger = charge.ledger;
    source = "api";
  } else {
    gross = BigInt(mandate.amount);
    const split = feeSplit(gross, mandate.fee_bps);
    fee = split.fee;
    net = split.net;
    chargeNumber = mandate.charges_made || null;
    source = "contract-estimate";
  }

  const totalCharges = mandate.max_charges > 0 ? mandate.max_charges : null;

  return {
    txHash,
    mandateId: mandate.id,
    date: formatReceiptDate(txTimestamp),
    timestamp: txTimestamp,
    subscriber: mandate.subscriber,
    merchant: mandate.merchant,
    gross,
    fee,
    net,
    tokenMeta,
    chargeNumber,
    totalCharges,
    ledger,
    period: mandate.period,
    planId: mandate.plan_id,
    source,
  };
}

/**
 * Load complete receipt data for a given mandate ID and transaction hash.
 *
 * Attempts to read charge record from the indexer API. If the API is offline
 * or in contract-only mode, falls back to reading the mandate from contract
 * state simulation and returns apiAvailable: false so the UI can explain
 * the limitation clearly.
 */
export async function loadReceipt(
  mandateId: number,
  txHash: string,
): Promise<{
  receipt: ReceiptData | null;
  apiAvailable: boolean;
  error: string | null;
}> {
  let charge: ApiCharge | null = null;
  let apiAvailable = false;

  // 1. Query indexer for charge
  try {
    const chargesRes = await api.charges(mandateId);
    if (chargesRes !== null) {
      apiAvailable = true;
      charge =
        chargesRes.charges.find(
          (c) => c.tx_hash.toLowerCase() === txHash.toLowerCase(),
        ) ?? null;
    }
  } catch {
    apiAvailable = false;
  }

  // 2. Query mandate from contract (or API)
  let mandate: ApiMandate | null = null;
  try {
    const raw = await payflow.getMandate(config.readSource, mandateId);
    if (raw) {
      mandate = mandateToApi(raw);
    }
  } catch {
    // Contract simulation failed; try API mandate
    try {
      mandate = await api.mandate(mandateId);
    } catch {
      mandate = null;
    }
  }

  if (!mandate) {
    return {
      receipt: null,
      apiAvailable,
      error: `Mandate #${mandateId} could not be found on-chain or in API index.`,
    };
  }

  // 3. Resolve token metadata (symbol and decimals)
  const tokenContract = mandate.token || config.contracts.token;
  const tokenMeta = await loadTokenMeta(tokenContract);

  // 4. Resolve transaction timestamp from RPC
  let timestamp: number | null = null;
  try {
    const tx = await server.getTransaction(txHash);
    if ("createdAt" in tx && typeof tx.createdAt === "number") {
      const createdAt = tx.createdAt;
      timestamp = createdAt > 1e12 ? createdAt : createdAt * 1000;
    }
  } catch {
    // Best effort RPC lookup
  }

  const receipt = buildReceiptData(charge, mandate, tokenMeta, timestamp, txHash);
  return {
    receipt,
    apiAvailable,
    error: null,
  };
}

/** The filename a downloaded receipt is saved under. */
export function receiptFilename(
  receipt: Pick<ReceiptData, "mandateId" | "txHash">,
): string {
  return `payflow-receipt-${receipt.mandateId}-${receipt.txHash.slice(0, 8)}.html`;
}

/** Download one receipt as a standalone HTML file in the browser. */
export async function downloadReceipt(receipt: ReceiptData): Promise<void> {
  const { buildReceiptHtml } = await import("./receipt-html");
  const blob = new Blob([buildReceiptHtml(receipt)], {
    type: "text/html;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = receiptFilename(receipt);
  link.hidden = true;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
export interface ReceiptOptions {
  charge: ApiCharge;
  mandate: ApiMandate;
  plan: ApiPlan | null;
  tokenMeta: TokenMeta;
}

export function downloadReceiptPdf({ charge, mandate, plan, tokenMeta }: ReceiptOptions): void {
  const merchant = mandate.merchant;
  const planName = plan?.name || `Plan #${mandate.plan_id}`;
  const amountFormatted = `${fromStroops(charge.amount, tokenMeta.decimals)} ${tokenMeta.symbol}`;
  const chargeDate = new Date(charge.ledger * 1000).toUTCString();
  const mandateId = String(mandate.id);
  const chargeNum = String(charge.charges_made);
  const txHash = charge.tx_hash;

  const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Payment Receipt - Mandate #${mandateId}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; padding: 40px; color: #111; }
    h1 { font-size: 20px; border-bottom: 2px solid #333; padding-bottom: 10px; margin-bottom: 20px; }
    .row { display: flex; justify-content: space-between; margin-bottom: 12px; font-size: 14px; }
    .label { font-weight: 600; color: #555; }
    .value { font-family: monospace; }
    .footer { margin-top: 40px; font-size: 12px; color: #777; border-top: 1px solid #ddd; pt: 10px; }
  </style>
</head>
<body>
  <h1>Payment Receipt</h1>
  <div class="row"><span class="label">Merchant Name:</span> <span>${merchant}</span></div>
  <div class="row"><span class="label">Plan:</span> <span>${planName}</span></div>
  <div class="row"><span class="label">Amount Paid:</span> <span class="value">${amountFormatted}</span></div>
  <div class="row"><span class="label">Token:</span> <span class="value">${tokenMeta.symbol}</span></div>
  <div class="row"><span class="label">Charge Date:</span> <span>${chargeDate}</span></div>
  <div class="row"><span class="label">Mandate ID:</span> <span class="value">#${mandateId}</span></div>
  <div class="row"><span class="label">Charge Number:</span> <span class="value">#${chargeNum}</span></div>
  <div class="row"><span class="label">Transaction Hash:</span> <span class="value" style="font-size: 11px;">${txHash}</span></div>
  <div class="footer">
    <p>Generated client-side via Payflow.</p>
  </div>
  <script>
    window.onload = function() {
      window.print();
    };
  </script>
</body>
</html>
  `;

  const blob = new Blob([htmlContent], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank");
  if (!win) {
    const a = document.createElement("a");
    a.href = url;
    a.download = `receipt-mandate-${mandateId}-charge-${chargeNum}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}
