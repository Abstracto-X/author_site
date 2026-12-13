// Independent Phase 4 watchdog handler for outage monitoring and administrative alerts.
// STAGED LOCALLY — NOT DEPLOYED. Completely decoupled from dormant reader_email_queue.
// Checks missed applies, repeated failures, credential recovery, circuit-breaker halts,
// and nearing active Patreon grant expiry (< 144h / 6 days remaining).

import { constantTimeTokenEquals } from '../patreon-reconcile-shadow/shadow-handler.mjs';
import { evaluateWatchdogHealth } from '../patreon-reconcile-updater/updater-core.mjs';

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export async function handlePatreonWatchdog(req, deps) {
  if (req.method !== 'POST') return jsonResponse({ ok: false, error_code: 'method_not_allowed' }, 405);

  const expectedSecret = String(deps.watchdogWorkerSecret || '').trim();
  if (expectedSecret.length < 32) {
    return jsonResponse({ ok: false, error_code: 'watchdog_not_configured' }, 500);
  }
  const provided = String(req.headers.get('X-Watchdog-Worker-Token') || '').trim();
  if (!(await constantTimeTokenEquals(provided, expectedSecret))) {
    return jsonResponse({ ok: false, error_code: 'unauthorized' }, 401);
  }

  const workerDb = deps.workerClient();
  const { data: snap, error: snapErr } = await workerDb.rpc('patreon_reconciler_watchdog_snapshot');
  if (snapErr || !snap) {
    return jsonResponse({ ok: false, error_code: 'watchdog_snapshot_failed' }, 502);
  }

  const health = evaluateWatchdogHealth({
    controlState: snap.control,
    credentialState: snap.credential,
    latestRun: snap.latest_run,
    soonestActivePatreonExpiry: snap.soonest_active_patreon_expiry,
    nowIso: deps.nowIso || new Date().toISOString(),
  });

  let alertAttempted = false;
  let alertDelivered = false;
  let alertStatus = null;
  if (!health.healthy && deps.alertWebhookUrl) {
    alertAttempted = true;
    const webhookUrl = String(deps.alertWebhookUrl).trim();
    if (webhookUrl.startsWith('https://')) {
      const fetchFn = deps.fetchFn || globalThis.fetch;
      const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(10000)
        : undefined;
      try {
        const res = await fetchFn(webhookUrl, {
          method: 'POST',
          redirect: 'manual',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            service: 'evil-archive-patreon-reconciler',
            severity: health.severity,
            checked_at: health.checked_at,
            alerts: health.alerts,
          }),
          signal,
        });
        alertStatus = res.status;
        alertDelivered = res.status >= 200 && res.status < 300;
      } catch {
        alertDelivered = false;
      }
    }
  }

  // Surface alert delivery failure explicitly via HTTP 502 so the monitoring scheduler notices!
  if (alertAttempted && !alertDelivered) {
    return jsonResponse({
      ok: false,
      error_code: 'alert_delivery_failed',
      healthy: false,
      severity: health.severity,
      alerts: health.alerts,
      alert_delivered: false,
      alert_status: alertStatus,
    }, 502);
  }

  return jsonResponse({
    ok: true,
    healthy: health.healthy,
    severity: health.severity,
    alerts: health.alerts,
    alert_delivered: alertDelivered,
    alert_status: alertStatus,
  }, 200);
}
