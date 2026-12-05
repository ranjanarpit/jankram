import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import Notification from '../models/Notification.js';

/*
 * Notification delivery.
 *  - SMS:   SMS_PROVIDER=console (default, logs only) | fast2sms | msg91 | twilio.
 *           Other gateways (e.g. NIC SMS) can be added in sendSms() below.
 *  - Email: SMTP via nodemailer when SMTP_HOST is set, otherwise logged to the console.
 * Every message is stored in the Notification collection so citizens can see what was
 * sent on their tracking page, and so delivery can be audited.
 */

let transporter = null;
function getTransporter() {
  if (!env.smtp.host) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    });
  }
  return transporter;
}

/** Read a provider response as JSON when possible, otherwise as text. */
async function readBody(res) {
  const text = await res.text();
  try {
    return { text, json: JSON.parse(text) };
  } catch {
    return { text, json: null };
  }
}

export async function sendSms(mobile, body) {
  if (env.sms.provider === 'fast2sms') {
    if (!env.sms.fast2smsKey) throw new Error('FAST2SMS_API_KEY is not configured');
    const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: { authorization: env.sms.fast2smsKey, 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
      body: new URLSearchParams({ route: env.sms.fast2smsRoute, message: body, language: 'english', flash: '0', numbers: mobile }),
    });
    const { text, json } = await readBody(res);
    if (!res.ok || !json || json.return !== true) {
      const why = json?.message ? [].concat(json.message).join(' ') : text.slice(0, 200);
      throw new Error(`Fast2SMS failed (${res.status}): ${why}`);
    }
    return 'sent';
  }
  if (env.sms.provider === 'msg91') {
    const { msg91AuthKey, msg91FlowId, msg91Sender, msg91Var } = env.sms;
    if (!msg91AuthKey || !msg91FlowId) throw new Error('MSG91_AUTH_KEY and MSG91_FLOW_ID must be configured');
    const res = await fetch('https://control.msg91.com/api/v5/flow/', {
      method: 'POST',
      headers: { authkey: msg91AuthKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        flow_id: msg91FlowId,
        ...(msg91Sender ? { sender: msg91Sender } : {}),
        recipients: [{ mobiles: `91${mobile}`, [msg91Var]: body }],
      }),
    });
    const { text, json } = await readBody(res);
    if (!res.ok || !json || json.type !== 'success') throw new Error(`MSG91 failed (${res.status}): ${json?.message || text.slice(0, 200)}`);
    return 'sent';
  }
  if (env.sms.provider === 'twilio') {
    const { twilioSid, twilioToken, twilioFrom } = env.sms;
    if (!twilioSid || !twilioToken || !twilioFrom) throw new Error('Twilio credentials are not configured');
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ To: `+91${mobile}`, From: twilioFrom, Body: body }),
    });
    if (!res.ok) throw new Error(`Twilio responded with ${res.status}`);
    return 'sent';
  }
  console.log(`[SMS -> ${mobile}] ${body}`);
  return 'logged';
}

async function sendEmail(to, subject, body) {
  const t = getTransporter();
  if (!t) {
    console.log(`[EMAIL -> ${to}] ${subject} :: ${body}`);
    return 'logged';
  }
  await t.sendMail({ from: env.smtp.from, to, subject, text: body });
  return 'sent';
}

const link = (token) => `${env.publicUrl}/track/${token.trackingId}`;
const eta = (ctx) => (ctx.etaMin != null ? ` Estimated wait: about ${ctx.etaMin} min.` : '');

const templates = {
  confirmation: (t, c) => ({
    subject: `Token ${t.code} confirmed`,
    text: `Token ${t.code} is confirmed for ${c.serviceName} at ${c.officeName} on ${c.dateLabel}.${eta(c)} Track live: ${link(t)}`,
  }),
  approaching: (t, c) => ({
    subject: `Your turn is near - Token ${t.code}`,
    text: `Token ${t.code}: your turn is near (${c.ahead} ahead of you).${eta(c)} Please reach ${c.officeName} now. ${link(t)}`,
  }),
  called: (t, c) => ({
    subject: `Token ${t.code} - please proceed to ${c.counterName}`,
    text: `Token ${t.code}: please proceed to ${c.counterName} at ${c.officeName} now.`,
  }),
  delay: (t, c) => ({
    subject: `Delay for Token ${t.code}`,
    text: `Token ${t.code}: service for ${c.serviceName} is briefly paused, so your wait may be longer. Your place in the queue is safe. ${link(t)}`,
  }),
  skipped: (t, c) => ({
    subject: `Token ${t.code} was skipped`,
    text: `Token ${t.code} was called but you were not present. Please contact the help desk at ${c.officeName} to rejoin the queue.`,
  }),
  cancelled: (t, c) => ({
    subject: `Token ${t.code} cancelled`,
    text: `Token ${t.code} for ${c.serviceName} (${c.dateLabel}) has been cancelled.`,
  }),
  rescheduled: (t, c) => ({
    subject: `Token ${t.code} rescheduled`,
    text: `Your token has been rescheduled. New token: ${t.code} for ${c.serviceName} at ${c.officeName} on ${c.dateLabel}. ${link(t)}`,
  }),
};

/**
 * Send a notification over every channel available for the citizen (SMS always, email if given).
 * Never throws: a failed SMS must not break queue operations.
 */
export async function notify(type, token, ctx = {}) {
  try {
    const build = templates[type];
    if (!build) return;
    const { subject, text } = build(token, ctx);
    const jobs = [{ channel: 'sms', to: token.mobile, run: () => sendSms(token.mobile, `JanKram: ${text}`) }];
    if (token.email) jobs.push({ channel: 'email', to: token.email, run: () => sendEmail(token.email, subject, text) });

    await Promise.all(
      jobs.map(async (job) => {
        let status = 'logged';
        let error = '';
        try {
          status = await job.run();
        } catch (err) {
          status = 'failed';
          error = err.message;
          console.error(`Notification (${type}/${job.channel}) failed:`, err.message);
        }
        await Notification.create({ token: token._id, type, channel: job.channel, to: job.to, message: text, status, error });
      })
    );
  } catch (err) {
    console.error('Notification error:', err.message);
  }
}