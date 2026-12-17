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

const RESEND_API_URL = 'https://api.resend.com/emails';
const SIMPLE_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function formatWatchdogAlertEmail(health) {
  const codes = (health.alerts || []).map((a) => a.code).join(', ') || 'health_check_failed';
  const subject = `[Evil Archive Patreon Alert][${String(health.severity || 'warning').toUpperCase()}] ${codes}`;
  const lines = [
    'Evil Archive Patreon Reconciler Watchdog Alert',
    `Severity: ${health.severity}`,
    `Checked at (UTC): ${health.checked_at}`,
    '',
    'Active Alerts:',
    ...(health.alerts || []).map((a) => {
      const extras = Object.entries(a)
        .filter(([k]) => k !== 'code' && k !== 'severity')
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
      return `- [${a.severity}] ${a.code}${extras ? ` (${extras})` : ''}`;
    }),
    '',
    'Action: Check the Supabase Edge Functions logs and patreon_reconciler_control table.',
    '(Sent directly by patreon-reconcile-watchdog; reader_email_queue is not used.)',
  ];
  return { subject, text: lines.join('\n') };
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
  let alertChannel = null;

  const emailTo = String(deps.alertEmailTo || '').trim();
  const emailFrom = String(deps.alertEmailFrom || '').trim();
  const resendKey = String(deps.resendApiKey || '').trim();
  const webhookUrl = String(deps.alertWebhookUrl || '').trim();

  if (!health.healthy && (emailTo || webhookUrl)) {
    const fetchFn = deps.fetchFn || globalThis.fetch;
    const makeSignal = () => (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(10000)
      : undefined);

    if (emailTo) {
      // Primary: Direct admin email alert via Resend API (strictly isolated from reader_email_queue).
      alertAttempted = true;
      alertChannel = 'resend_email';
      if (SIMPLE_EMAIL_RE.test(emailTo) && emailFrom && !/[\r\n]/.test(emailFrom) && resendKey) {
        const { subject, text } = formatWatchdogAlertEmail(health);
        try {
          const res = await fetchFn(RESEND_API_URL, {
            method: 'POST',
            redirect: 'manual',
            headers: {
              Authorization: `Bearer ${resendKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: emailFrom,
              to: [emailTo],
              subject,
              text,
            }),
            signal: makeSignal(),
          });
          alertStatus = res.status;
          alertDelivered = res.status >= 200 && res.status < 300;
        } catch {
          alertDelivered = false;
        }
      }
    } else if (webhookUrl) {
      // Optional fallback: HTTPS webhook receiver (e.g. Discord/Slack).
      alertAttempted = true;
      alertChannel = 'webhook';
      if (webhookUrl.startsWith('https://')) {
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
            signal: makeSignal(),
          });
          alertStatus = res.status;
          alertDelivered = res.status >= 200 && res.status < 300;
        } catch {
          alertDelivered = false;
        }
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
      alert_channel: alertChannel,
      alert_delivered: false,
      alert_status: alertStatus,
    }, 502);
  }

  return jsonResponse({
    ok: true,
    healthy: health.healthy,
    severity: health.severity,
    alerts: health.alerts,
    alert_channel: alertChannel,
    alert_delivered: alertDelivered,
    alert_status: alertStatus,
  }, 200);
}
