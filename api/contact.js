// Vercel serverless function: POST /api/contact
// Sends the form to your inbox through Resend. The API key stays on the server.
//
// Environment variables (Vercel > Project > Settings > Environment Variables):
//   RESEND_API_KEY   required   your key from resend.com/api-keys
//   CONTACT_TO       optional   where messages go (default: harikrishna773626@gmail.com)
//   CONTACT_FROM     optional   sender, e.g. "Portfolio <contact@yourdomain.com>"
//                               default is "Portfolio <onboarding@resend.dev>", which Resend only
//                               lets you use to email your own Resend account address.

const DEFAULT_TO = 'harikrishna773626@gmail.com';

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    return res.status(500).json({ error: 'Email is not configured on the server.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  body = body || {};

  // Hidden field that only bots fill in: pretend it worked.
  if (body.company) {
    return res.status(200).json({ ok: true });
  }

  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim();
  const message = String(body.message || '').trim();

  if (!name || name.length > 100) {
    return res.status(400).json({ error: 'Please enter your name.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 200) {
    return res.status(400).json({ error: 'Please enter a valid email.' });
  }
  if (message.length < 10 || message.length > 4000) {
    return res.status(400).json({ error: 'Please write a message of 10 to 4000 characters.' });
  }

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

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: from,
        to: [to],
        reply_to: email,
        subject: 'Portfolio message from ' + name.replace(/[\r\n]+/g, ' '),
        html: html,
        text: text
      })
    });

    if (!r.ok) {
      const detail = await r.text();
      console.error('Resend error', r.status, detail);
      return res.status(502).json({ error: 'Could not send the email.' });
    }
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Resend request failed', err);
    return res.status(502).json({ error: 'Could not send the email.' });
  }
};
