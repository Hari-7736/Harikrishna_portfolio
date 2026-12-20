// Vercel serverless function: POST /api/contact
// Sends the contact form to your inbox through Resend. The API key stays on the server.
//
// Environment variables (Vercel > Project > Settings > Environment Variables):
//   RESEND_API_KEY    required   your key from resend.com/api-keys (use a "Sending access" key)
//   CONTACT_TO        optional   where messages go (default below)
//   CONTACT_FROM      optional   sender, e.g. "Portfolio <contact@yourdomain.com>"
//                                default "Portfolio <onboarding@resend.dev>" only delivers to your own Resend account email
//   ALLOWED_ORIGINS   optional   extra sites allowed to call this, comma separated,
//                                e.g. "https://harikrishnaportfolio-theta.vercel.app,https://www.yourname.com"
//
// Protections in this file: same-site check, JSON-only, size limits, input validation,
// header-injection stripping, HTML escaping, honeypot + minimum-time trap, link-spam limit,
// per-visitor rate limit, upstream timeout, and generic error messages (no internals leaked).

const DEFAULT_TO = 'harikrishna773626@gmail.com';

const MAX_BODY_BYTES = 12 * 1024;       // reject anything bigger than 12 KB
const MIN_FILL_MS = 2500;               // a human needs more than 2.5 s to fill the form
const MAX_FILL_MS = 1000 * 60 * 60 * 12;
const WINDOW_MS = 10 * 60 * 1000;       // rate limit window
const MAX_PER_WINDOW = 4;               // 4 messages per visitor per 10 minutes
const MAX_GLOBAL_PER_HOUR = 40;         // safety valve for this server instance
const MAX_LINKS = 3;

// In-memory limits. Serverless instances are short-lived, so this is a best-effort first line.
// For hard limits, also add a Vercel Firewall rate-limit rule on /api/contact (see README).
const hits = new Map();
let globalHits = [];

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// Remove control characters (keeps \n and \t only where we allow them)
function clean(s, allowNewlines) {
  const re = allowNewlines ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/g : /[\u0000-\u001F\u007F\u2028\u2029]/g;
  return String(s).replace(re, ' ').replace(/[ \t]{2,}/g, ' ').trim();
}

function clientIp(req) {
  const xr = req.headers['x-real-ip'];
  if (xr) return String(xr).trim();
  const xf = req.headers['x-forwarded-for'];
  if (xf) return String(xf).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function rateLimited(ip) {
  const now = Date.now();
  globalHits = globalHits.filter(t => now - t < 60 * 60 * 1000);
  if (globalHits.length >= MAX_GLOBAL_PER_HOUR) return true;

  const list = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) { hits.set(ip, list); return true; }
  list.push(now);
  hits.set(ip, list);
  globalHits.push(now);

  if (hits.size > 500) {                                   // keep memory small
    for (const [k, v] of hits) { if (!v.some(t => now - t < WINDOW_MS)) hits.delete(k); }
  }
  return false;
}

function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return false;                               // browsers always send Origin on POST
  let host;
  try { host = new URL(origin).host; } catch (e) { return false; }
  if (host === req.headers.host) return true;
  const extra = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  return extra.some(o => { try { return new URL(o).host === host; } catch (e) { return false; } });
}

function send(res, status, body) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(status).json(body);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Method not allowed' });
  }

  if (!originAllowed(req)) return send(res, 403, { error: 'Request not allowed.' });
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'same-site') return send(res, 403, { error: 'Request not allowed.' });

  const type = String(req.headers['content-type'] || '').toLowerCase();
  if (!type.startsWith('application/json')) return send(res, 415, { error: 'Unsupported request.' });

  const len = parseInt(req.headers['content-length'] || '0', 10);
  if (len > MAX_BODY_BYTES) return send(res, 413, { error: 'Message is too large.' });

  const key = process.env.RESEND_API_KEY;
  if (!key) return send(res, 500, { error: 'Email is not configured on the server.' });

  let body = req.body;
  if (typeof body === 'string') {
    if (body.length > MAX_BODY_BYTES) return send(res, 413, { error: 'Message is too large.' });
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};

  // Bot traps: hidden field filled in, or form submitted impossibly fast. Pretend it worked.
  const elapsed = Number(body.elapsed);
  if (body.company || !Number.isFinite(elapsed) || elapsed < MIN_FILL_MS || elapsed > MAX_FILL_MS) {
    return send(res, 200, { ok: true });
  }

  if (rateLimited(clientIp(req))) {
    res.setHeader('Retry-After', '600');
    return send(res, 429, { error: 'Too many messages. Please try again in a few minutes.' });
  }

  const name = clean(typeof body.name === 'string' ? body.name : '', false);
  const email = clean(typeof body.email === 'string' ? body.email : '', false).toLowerCase();
  const message = clean(typeof body.message === 'string' ? body.message : '', true);

  if (!name || name.length > 100) return send(res, 400, { error: 'Please enter your name.' });
  if (!/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]{2,}$/.test(email) || email.length > 200) {
    return send(res, 400, { error: 'Please enter a valid email.' });
  }
  if (message.length < 10 || message.length > 4000) {
    return send(res, 400, { error: 'Please write a message of 10 to 4000 characters.' });
  }
  const links = (message.match(/https?:\/\/|www\./gi) || []).length;
  if (links > MAX_LINKS) return send(res, 400, { error: 'Please include fewer links.' });

  const to = process.env.CONTACT_TO || DEFAULT_TO;
  const from = process.env.CONTACT_FROM || 'Portfolio <onboarding@resend.dev>';

  const html =
    '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#111">' +
    '<p><strong>New message from your portfolio</strong></p>' +
    '<p><strong>Name:</strong> ' + escapeHtml(name) + '<br>' +
    '<strong>Email:</strong> ' + escapeHtml(email) + '</p>' +
    '<p style="white-space:pre-wrap">' + escapeHtml(message) + '</p>' +
    '</div>';
  const text = 'New message from your portfolio\n\nName: ' + name + '\nEmail: ' + email + '\n\n' + message;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: controller.signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: from,
        to: [to],
        reply_to: email,
        subject: ('Portfolio message from ' + name).slice(0, 150),
        html: html,
        text: text
      })
    });
    if (!r.ok) {
      console.error('Resend error', r.status);              // details stay in server logs only
      return send(res, 502, { error: 'Could not send the email.' });
    }
    return send(res, 200, { ok: true });
  } catch (err) {
    console.error('Resend request failed', err && err.name);
    return send(res, 502, { error: 'Could not send the email.' });
  } finally {
    clearTimeout(timer);
  }
};
