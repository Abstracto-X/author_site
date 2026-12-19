// Independent Phase 4 watchdog handler for outage monitoring and administrative alerts.
// STAGED LOCALLY — NOT DEPLOYED to production. Completely decoupled from dormant reader_email_queue.
// Hardened guarantees:
//   1. Up-front alert destination validation: fails closed with HTTP 500 if neither valid Resend Gmail
//      nor valid HTTPS webhook is configured (catches misconfig even on healthy ticks; never silent 200).
//   2. Alerts even on DB/JWT snapshot outage (delivers watchdog_snapshot_failed before returning HTTP 502).
//   3. True runtime webhook failover: if Resend fails/429s and webhookUrl is set, automatically falls over.
//   4. Persistent alert deduplication & cooldown (default 180 min) via patreon_reconciler_record_watchdog_alert()
//      so sustained incidents stay well inside Resend's 100/day free-tier limit (<= 8 emails/day), while
//      new alert codes or severity escalations deliver immediately.

import { constantTimeTokenEquals } from '../patreon-reconcile-shadow/shadow-handler.mjs';
import { evaluateWatchdogHealth } from '../patreon-reconcile-updater/updater-core.mjs';

const RESEND_API_URL = 'https://api.resend.com/emails';
const SIMPLE_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const DEFAULT_ALERT_COOLDOWN_MINUTES = 180;

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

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

export function buildAlertSignature(health) {
  const codes = [...new Set((health.alerts || []).map((a) => String(a.code || '')))].sort();
  return `${String(health.severity || 'ok')}:${codes.join(',')}`;
}

async function deliverAlert(health, { hasValidResend, emailTo, emailFrom, resendKey, hasValidWebhook, webhookUrl, fetchFn }) {
  const makeSignal = () => (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(10000)
    : undefined);

  let alertDelivered = false;
  let alertStatus = null;
  let alertChannel = null;

  if (hasValidResend) {
    alertChannel = 'resend_email';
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

  // True runtime failover: if primary email was not configured OR failed/429'd, try webhook!
  if (!alertDelivered && hasValidWebhook) {
    alertChannel = hasValidResend ? 'webhook_failover' : 'webhook';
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

  return { alertDelivered, alertStatus, alertChannel };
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

  const emailTo = String(deps.alertEmailTo || '').trim();
  const emailFrom = String(deps.alertEmailFrom || '').trim();
  const resendKey = String(deps.resendApiKey || '').trim();
  const webhookUrl = String(deps.alertWebhookUrl || '').trim();

  const hasValidResend = Boolean(emailTo && SIMPLE_EMAIL_RE.test(emailTo) && emailFrom && !/[\r\n]/.test(emailFrom) && resendKey);
  const hasValidWebhook = Boolean(webhookUrl && webhookUrl.startsWith('https://'));

  // Up-front destination validation: never return silent HTTP 200 with zero valid alert routes!
  if (!hasValidResend && !hasValidWebhook) {
    return jsonResponse({
      ok: false,
      error_code: 'watchdog_alert_destination_not_configured',
    }, 500);
  }

  const nowIso = deps.nowIso || new Date().toISOString();
  const nowMs = Date.parse(nowIso);
  const fetchFn = deps.fetchFn || globalThis.fetch;
  let workerDb = null;
  let snap = null;
  let snapErr = null;
  try {
    workerDb = deps.workerClient();
    const res = await workerDb.rpc('patreon_reconciler_watchdog_snapshot');
    snap = res?.data ?? null;
    snapErr = res?.error ?? null;
  } catch {
    snap = null;
    snapErr = { message: 'watchdog_snapshot_exception' };
  }

  // If the DB/JWT snapshot fails, STILL deliver a critical alert before returning HTTP 502!
  if (snapErr || !snap) {
    const snapFailureHealth = {
      healthy: false,
      severity: 'critical',
      checked_at: nowIso,
      alerts: [{ code: 'watchdog_snapshot_failed', severity: 'critical' }],
    };
    const delivery = await deliverAlert(snapFailureHealth, {
      hasValidResend, emailTo, emailFrom, resendKey, hasValidWebhook, webhookUrl, fetchFn,
    });
    return jsonResponse({
      ok: false,
      error_code: 'watchdog_snapshot_failed',
      healthy: false,
      severity: 'critical',
      alerts: snapFailureHealth.alerts,
      alert_channel: delivery.alertChannel,
      alert_delivered: delivery.alertDelivered,
      alert_status: delivery.alertStatus,
    }, 502);
  }

  const health = evaluateWatchdogHealth({
    controlState: snap.control,
    credentialState: snap.credential,
    latestRun: snap.latest_run,
    soonestActivePatreonExpiry: snap.soonest_active_patreon_expiry,
    activeFuturePatreonGrantsCount: snap.active_future_patreon_grants_count ?? null,
    expiredActivePatreonGrantsCount: snap.expired_active_patreon_grants_count ?? null,
    nowIso,
  });

  const cooldownMinutes = Number.isFinite(Number(deps.alertCooldownMinutes))
    ? Math.max(0, Number(deps.alertCooldownMinutes))
    : DEFAULT_ALERT_COOLDOWN_MINUTES;

  if (health.healthy) {
    // Clear prior alert signature so any future incident alerts immediately.
    let cooldownCleared = true;
    if (snap.control?.last_alert_signature) {
      try {
        const clearRes = await workerDb.rpc('patreon_reconciler_record_watchdog_alert', { p_signature: '' });
        if (clearRes?.error) {
          cooldownCleared = false;
          console.warn('patreon-reconcile-watchdog: failed to clear alert cooldown');
        }
      } catch {
        cooldownCleared = false;
        console.warn('patreon-reconcile-watchdog: exception clearing alert cooldown');
      }
    }
    return jsonResponse({
      ok: true,
      healthy: true,
      severity: 'ok',
      alerts: [],
      alert_channel: null,
      alert_delivered: false,
      alert_suppressed_cooldown: false,
      cooldown_cleared: cooldownCleared,
      alert_status: null,
    }, 200);
  }

  // Persistent deduplication & cooldown check against control table state.
  const signature = buildAlertSignature(health);
  const lastSig = String(snap.control?.last_alert_signature || '');
  const lastSentMs = snap.control?.last_alert_sent_at ? Date.parse(snap.control.last_alert_sent_at) : NaN;
  const withinCooldown = Boolean(
    cooldownMinutes > 0
    && lastSig === signature
    && Number.isFinite(lastSentMs)
    && (nowMs - lastSentMs) < cooldownMinutes * 60 * 1000
  );

  if (withinCooldown) {
    return jsonResponse({
      ok: true,
      healthy: false,
      severity: health.severity,
      alerts: health.alerts,
      alert_channel: null,
      alert_delivered: false,
      alert_suppressed_cooldown: true,
      alert_status: null,
    }, 200);
  }

  const delivery = await deliverAlert(health, {
    hasValidResend, emailTo, emailFrom, resendKey, hasValidWebhook, webhookUrl, fetchFn,
  });

  if (!delivery.alertDelivered) {
    return jsonResponse({
      ok: false,
      error_code: 'alert_delivery_failed',
      healthy: false,
      severity: health.severity,
      alerts: health.alerts,
      alert_channel: delivery.alertChannel,
      alert_delivered: false,
      alert_suppressed_cooldown: false,
      alert_status: delivery.alertStatus,
    }, 502);
  }

  // Persist alert signature & timestamp for cross-invocation cooldown.
  // NOTE: @supabase/supabase-js rpc() returns a PostgrestFilterBuilder (thenable, not a native Promise),
  // so it MUST be awaited directly inside try/catch rather than using .catch?.().
  let cooldownRecorded = false;
  try {
    const recRes = await workerDb.rpc('patreon_reconciler_record_watchdog_alert', { p_signature: signature });
    if (recRes?.error) {
      console.warn('patreon-reconcile-watchdog: failed to persist alert cooldown');
    } else {
      cooldownRecorded = true;
    }
  } catch {
    console.warn('patreon-reconcile-watchdog: exception persisting alert cooldown');
  }

  return jsonResponse({
    ok: true,
    healthy: false,
    severity: health.severity,
    alerts: health.alerts,
    alert_channel: delivery.alertChannel,
    alert_delivered: true,
    alert_suppressed_cooldown: false,
    cooldown_recorded: cooldownRecorded,
    alert_status: delivery.alertStatus,
  }, 200);
}
