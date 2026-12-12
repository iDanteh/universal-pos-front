import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/api/client";
import { useAuth } from "@/features/auth/AuthProvider";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import {
  getBatch,
  listBatches,
  listDevices,
  type BatchStatus,
  type DeviceView,
  type SyncBatchView,
  type SyncOperationView,
} from "@/api/sync";

/**
 * DISPOSITIVOS + SYNC (fase 14 · ADR-024): read-only ledger of the offline
 * tills. The POS NEVER replicates tables — it queues INTENTS and delivers them
 * in batches. This page shows what the server recorded: registered devices,
 * the last 50 batches and, for a selected batch, every intent's outcome.
 *
 * `duplicada` is healthy: the till retried after a timeout and the server
 * recognized the operationId instead of selling twice. A rejected intent stays
 * visible with its code/detail so the operator knows the ticket did not land.
 */

const BATCH_TONE: Readonly<Record<BatchStatus, BadgeTone>> = {
  RECEIVED: "info",
  APPLIED: "success",
  PARTIAL: "warning",
  REJECTED: "danger",
};

const BATCH_LABEL: Readonly<Record<BatchStatus, string>> = {
  RECEIVED: "Recibido",
  APPLIED: "Aplicado",
  PARTIAL: "Parcial",
  REJECTED: "Rechazado",
};

const OP_LABEL: Readonly<Record<string, string>> = {
  APPLIED: "Aplicada",
  REJECTED: "Rechazada",
  PENDING: "Pendiente",
};

const OP_TONE: Readonly<Record<string, BadgeTone>> = {
  APPLIED: "success",
  REJECTED: "danger",
  PENDING: "info",
};

const when = (iso: string | null): string => {
  if (iso === null) return "—";
  return new Date(iso).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" });
};

const shortId = (id: string): string => id.slice(0, 8);

function resultText(operation: SyncOperationView): string {
  if (operation.result === null) return "—";
  const folio = operation.result["folio"];
  const total = operation.result["total"];
  const parts: string[] = [];
  if (typeof folio === "number") parts.push(`folio #${folio}`);
  if (typeof total === "string") parts.push(`$${total}`);
  return parts.length === 0 ? "—" : parts.join(" · ");
}

export function DevicesPage() {
  const { activeTenantId } = useAuth();

  const [devices, setDevices] = useState<readonly DeviceView[]>([]);
  const [batches, setBatches] = useState<readonly SyncBatchView[]>([]);
  const [selected, setSelected] = useState<SyncBatchView | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [detailError, setDetailError] = useState<ApiError | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [deviceRows, batchRows] = await Promise.all([listDevices(), listBatches()]);
      setDevices(deviceRows);
      setBatches(batchRows);
      setSelected((current) => {
        if (current === null) return null;
        const fresh = batchRows.find((batch) => batch.id === current.id);
        return fresh === undefined ? null : current;
      });
    } catch (cause) {
      if (cause instanceof ApiError) setError(cause);
    } finally {
      setLoading(false);
    }
  };

  // First load + every tenant switch (the ledger is tenant-scoped).
  const firstRun = useRef(true);
  const prevTenant = useRef(activeTenantId);
  useEffect(() => {
    if (!firstRun.current && prevTenant.current === activeTenantId) return;
    firstRun.current = false;
    prevTenant.current = activeTenantId;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTenantId]);

  const openBatch = async (batch: SyncBatchView) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const fresh = await getBatch(batch.id);
      setSelected(fresh);
    } catch (cause) {
      if (cause instanceof ApiError) setDetailError(cause);
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <section aria-labelledby="devices-title">
      <div className="page-header">
        <h1 id="devices-title">Dispositivos y sincronización</h1>
        <p>
          Cajas registradas por el POS Desktop y los lotes de ventas offline que
          ya entregaron. Una operación duplicada es correcta: el reintento se
          reconoció por su identificador y no se cobró dos veces.
        </p>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          onClick={() => void load()}
          disabled={loading}
        >
          {loading ? "Actualizando…" : "Actualizar"}
        </button>
      </div>

      {error !== null ? <ErrorNotice error={error} onRetry={() => void load()} /> : null}

      {loading ? (
        <span className="loading-block">
          <span className="spinner" aria-hidden="true" /> Cargando dispositivos…
        </span>
      ) : (
        <>
          <div className="card card--pad" style={{ marginBottom: "var(--space-5)" }}>
            <div className="card__title">Cajas registradas</div>
            {devices.length === 0 ? (
              <p className="org-page__muted">
                Aún no hay cajas. La primera vez que un POS Desktop inicie sesión
                se registrará aquí automáticamente.
              </p>
            ) : (
              <table className="report-table">
                <thead>
                  <tr>
                    <th scope="col">Código</th>
                    <th scope="col">Nombre</th>
                    <th scope="col">Registrada</th>
                    <th scope="col">Última entrega</th>
                  </tr>
                </thead>
                <tbody>
                  {devices.map((device) => (
                    <tr key={device.id}>
                      <td><code>{device.code}</code></td>
                      <td>{device.name}</td>
                      <td>{when(device.registeredAt)}</td>
                      <td>{when(device.lastSeenAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="card card--pad">
            <div className="card__title">Últimos lotes</div>
            {batches.length === 0 ? (
              <p className="org-page__muted">
                Sin lotes entregados. Cuando una caja sincronice sus ventas
                offline aparecerán aquí.
              </p>
            ) : (
              <table className="report-table">
                <thead>
                  <tr>
                    <th scope="col">Recibido</th>
                    <th scope="col">Estado</th>
                    <th scope="col" className="is-num">Operaciones</th>
                    <th scope="col" className="is-num">Aplicadas</th>
                    <th scope="col" className="is-num">Rechazadas</th>
                    <th scope="col" className="is-num">Duplicadas</th>
                    <th scope="col">Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((batch) => (
                    <tr key={batch.id}>
                      <td>{when(batch.receivedAt)}</td>
                      <td>
                        <Badge tone={BATCH_TONE[batch.status]}>
                          {BATCH_LABEL[batch.status]}
                        </Badge>
                      </td>
                      <td className="is-num">{batch.operationCount}</td>
                      <td className="is-num">{batch.appliedCount}</td>
                      <td className="is-num">{batch.rejectedCount}</td>
                      <td className="is-num">{batch.duplicateCount}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => void openBatch(batch)}
                          disabled={detailLoading}
                        >
                          Ver
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {detailError !== null ? (
            <div style={{ marginTop: "var(--space-4)" }}>
              <ErrorNotice error={detailError} onRetry={() => void load()} />
            </div>
          ) : null}

          {selected !== null ? (
            <div className="card card--pad" style={{ marginTop: "var(--space-5)" }}>
              <div className="card__title">
                Lote {shortId(selected.id)} · {BATCH_LABEL[selected.status]}
              </div>
              <p className="org-page__muted" style={{ marginTop: 0 }}>
                Lote del cliente {shortId(selected.clientBatchId)} · dispositivo{" "}
                {shortId(selected.deviceId)} · entregado {when(selected.receivedAt)}
              </p>
              {selected.operations.length === 0 ? (
                <p className="org-page__muted">
                  Este lote no tiene operaciones propias (todas fueron duplicadas
                  de un envío anterior).
                </p>
              ) : (
                <table className="report-table">
                  <thead>
                    <tr>
                      <th scope="col">Operación</th>
                      <th scope="col">Tipo</th>
                      <th scope="col">Estado</th>
                      <th scope="col">Resultado</th>
                      <th scope="col">Detalle</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.operations.map((operation) => (
                      <tr key={operation.operationId}>
                        <td><code>{shortId(operation.operationId)}</code></td>
                        <td>{operation.type}</td>
                        <td>
                          <Badge tone={OP_TONE[operation.status] ?? "neutral"}>
                            {OP_LABEL[operation.status] ?? operation.status}
                          </Badge>
                          {operation.duplicate ? (
                            <span className="org-page__muted"> · duplicada</span>
                          ) : null}
                        </td>
                        <td>{resultText(operation)}</td>
                        <td>
                          {operation.errorCode === null ? (
                            "—"
                          ) : (
                            <span title={operation.errorDetail ?? undefined}>
                              {operation.errorCode}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
