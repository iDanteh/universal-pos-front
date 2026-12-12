import { apiGet } from "./client";
import { getActiveTenantId } from "./auth";

/**
 * READ-ONLY sync ledger (fase 14 · ADR-024). The POS Desktop delivers INTENTS
 * in batches; this module exposes what the server recorded: registered tills,
 * delivered batches and the per-intent outcome (applied / rejected / duplicate).
 *
 * Duplicate means the operationId had already been applied (the POS retried
 * after a timeout); it never creates a second sale. `result` carries the
 * server sale id/folio/total for an APPLIED intent.
 */
function tenantHeaders(): Record<string, string> {
  const tenant = getActiveTenantId();
  return tenant === null ? {} : { "X-Tenant-Id": tenant };
}

export type BatchStatus = "RECEIVED" | "APPLIED" | "PARTIAL" | "REJECTED";
export type OperationStatus = "PENDING" | "APPLIED" | "REJECTED";

export interface DeviceView {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly registeredAt: string;
  readonly lastSeenAt: string | null;
}

export interface SyncOperationView {
  readonly operationId: string;
  readonly type: string;
  readonly status: OperationStatus;
  readonly duplicate: boolean;
  readonly errorCode: string | null;
  readonly errorDetail: string | null;
  readonly result: Readonly<Record<string, unknown>> | null;
  readonly occurredAt: string | null;
  readonly appliedAt: string | null;
}

export interface SyncBatchView {
  readonly id: string;
  readonly clientBatchId: string;
  readonly deviceId: string;
  readonly status: BatchStatus;
  readonly operationCount: number;
  readonly appliedCount: number;
  readonly rejectedCount: number;
  readonly duplicateCount: number;
  readonly receivedAt: string;
  readonly ackedAt: string | null;
  readonly operations: readonly SyncOperationView[];
}

export function listDevices(): Promise<readonly DeviceView[]> {
  return apiGet<readonly DeviceView[]>("/api/v1/sync/devices", {
    headers: tenantHeaders(),
  });
}

export function listBatches(): Promise<readonly SyncBatchView[]> {
  return apiGet<readonly SyncBatchView[]>("/api/v1/sync/batches", {
    headers: tenantHeaders(),
  });
}

export function getBatch(batchId: string): Promise<SyncBatchView> {
  return apiGet<SyncBatchView>(`/api/v1/sync/batches/${batchId}`, {
    headers: tenantHeaders(),
  });
}
