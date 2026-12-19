// Memoria — odoslanie odovzdávacieho balíka e-mailom (len schválený člen boardu).
// Príjemcovia: voliteľne sám odosielateľ + najviac 5 ďalších adries.
// Obsah sa na serveri prečistí (len tabuľky a text), odpoveď ide odosielateľovi.

import { getAuthedProfile } from '../../../../lib/serverAuth';
import { todayMadrid } from '../../../../lib/memoriaDigestServer';
import { brandConfig } from '../../../../lib/brandConfig';
import { formatDate } from '../../../../lib/formatDate';
import { buildHandoverEmail, parseRecipients, MAX_HANDOVER_HTML, MAX_EXTRA_RECIPIENTS } from '../../../../lib/memoriaHandoverEmail';

export const maxDuration = 30;
const DAILY_LIMIT = 10;

export async function POST(request) {
  const auth = await getAuthedProfile(request);
  if (!auth) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (auth.profile.role !== 'board' || auth.profile.status !== 'approved') {
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (!process.env.RESEND_API_KEY) return Response.json({ error: 'Email is not configured' }, { status: 500 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body.html !== 'string' || !body.html.trim()) {
    return Response.json({ error: 'Nothing to send' }, { status: 400 });
  }
  if (body.html.length > MAX_HANDOVER_HTML) return Response.json({ error: 'Pack is too large' }, { status: 413 });

  const { valid, invalid } = parseRecipients(typeof body.to === 'string' ? body.to : '');
  if (invalid.length) return Response.json({ error: 'Invalid address', invalid }, { status: 400 });
  if (valid.length > MAX_EXTRA_RECIPIENTS) return Response.json({ error: `At most ${MAX_EXTRA_RECIPIENTS} addresses` }, { status: 400 });
  const own = auth.user.email || '';
  const to = [...valid];
  if (body.includeSelf && own && !to.some((a) => a.toLowerCase() === own.toLowerCase())) to.unshift(own);
  if (to.length === 0) return Response.json({ error: 'No recipient' }, { status: 400 });

  const db = auth.adminClient;
  const { data: allowed, error: rlError } = await db.rpc('check_and_increment_rate_limit', {
    p_user_id: auth.user.id,
    p_endpoint: 'memoria-handover-email',
    p_limit: DAILY_LIMIT,
  });
  if (rlError) return Response.json({ error: 'Temporarily unavailable' }, { status: 503 });
  if (!allowed) return Response.json({ error: 'Daily limit reached' }, { status: 429 });

  try {
    const lang = ['en', 'es', 'fr', 'de'].includes(body.lang) ? body.lang : auth.profile.language || 'en';
    const mail = buildHandoverEmail({
      html: body.html,
      lang,
      senderName: auth.profile.full_name || own,
      community: brandConfig.fullLegalName || brandConfig.name,
      dateLabel: formatDate(todayMadrid(), lang),
      note: typeof body.note === 'string' ? body.note : '',
    });
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: `${brandConfig.name} · Memoria <${brandConfig.senderEmail}>`,
        to,
        ...(own ? { reply_to: own } : {}),
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        attachments: [{ filename: mail.fileName, content: Buffer.from(mail.fileHtml, 'utf8').toString('base64') }],
      }),
    });
    if (!res.ok) {
      console.error('memoria handover email failed', res.status, await res.text().catch(() => ''));
      return Response.json({ error: 'Email could not be sent' }, { status: 502 });
    }
    console.log('memoria handover email sent', { by: auth.user.id, recipients: to.length });
    return Response.json({ sent: true, to });
  } catch (e) {
    console.error('memoria handover email error', e);
    return Response.json({ error: 'Server error' }, { status: 500 });
  }
}
