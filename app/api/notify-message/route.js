// E-mailové upozornenie na novú súkromnú správu (bez obsahu správy).
// Volá ho odosielateľ hneď po odoslaní: { messageId } alebo { outboxId } (správa pre apartmán).
// Server si všetko overí sám: odosielateľ = volajúci, správa je čerstvá, príjemca nevypol upozornenia.

import { getAuthedProfile } from '../../../lib/serverAuth';
import { escapeHtml } from '../../../lib/htmlEscape';
import { brandConfig } from '../../../lib/brandConfig';

const DAILY_LIMIT = 40;
const MAX_AGE_MS = 10 * 60 * 1000;

const TEXT = {
  en: {
    subject: (app) => `New private message — ${app}`,
    body: (name) => `<p><strong>${name}</strong> has sent you a private message in the app.</p>`,
    apt: (apt) => `<p>It was addressed to the owner of apartment ${apt}.</p>`,
    open: 'Open your messages',
    foot: 'For privacy, the message itself is only shown in the app. You can turn these e-mails off in Settings.',
  },
  es: {
    subject: (app) => `Nuevo mensaje privado — ${app}`,
    body: (name) => `<p><strong>${name}</strong> le ha enviado un mensaje privado en la aplicación.</p>`,
    apt: (apt) => `<p>Iba dirigido al propietario del apartamento ${apt}.</p>`,
    open: 'Abrir mis mensajes',
    foot: 'Por privacidad, el mensaje solo se muestra en la aplicación. Puede desactivar estos e-mails en Ajustes.',
  },
  fr: {
    subject: (app) => `Nouveau message privé — ${app}`,
    body: (name) => `<p><strong>${name}</strong> vous a envoyé un message privé dans l’application.</p>`,
    apt: (apt) => `<p>Il était adressé au propriétaire de l’appartement ${apt}.</p>`,
    open: 'Ouvrir mes messages',
    foot: 'Pour la confidentialité, le message n’est affiché que dans l’application. Vous pouvez désactiver ces e-mails dans les Paramètres.',
  },
  de: {
    subject: (app) => `Neue private Nachricht — ${app}`,
    body: (name) => `<p><strong>${name}</strong> hat Ihnen in der App eine private Nachricht gesendet.</p>`,
    apt: (apt) => `<p>Sie war an den Eigentümer der Wohnung ${apt} gerichtet.</p>`,
    open: 'Meine Nachrichten öffnen',
    foot: 'Aus Datenschutzgründen wird die Nachricht nur in der App angezeigt. Sie können diese E-Mails in den Einstellungen abschalten.',
  },
};

export async function POST(request) {
  try {
    const auth = await getAuthedProfile(request);
    if (!auth) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const { user, profile, adminClient } = auth;
    if (profile?.status !== 'approved') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const { messageId, outboxId } = await request.json().catch(() => ({}));
    if (!messageId && !outboxId) return Response.json({ error: 'Missing id' }, { status: 400 });

    const { data: allowed, error: rlError } = await adminClient.rpc('check_and_increment_rate_limit', {
      p_user_id: user.id,
      p_endpoint: 'notify-message',
      p_limit: DAILY_LIMIT,
    });
    if (rlError || !allowed) return Response.json({ skipped: true, reason: 'limit' });

    let query = adminClient.from('messages').select('id, sender_id, recipient_id, via_apartment, created_at');
    query = messageId ? query.eq('id', messageId) : query.eq('outbox_id', outboxId);
    const { data: rows } = await query;
    const msgs = (rows || []).filter(
      (m) => m.sender_id === user.id && m.recipient_id && m.recipient_id !== user.id && Date.now() - new Date(m.created_at).getTime() < MAX_AGE_MS
    );
    if (msgs.length === 0 || !process.env.RESEND_API_KEY) return Response.json({ skipped: true });

    const { data: recipients } = await adminClient
      .from('profiles')
      .select('id, language, notifications_enabled, status')
      .in('id', msgs.map((m) => m.recipient_id));
    const eligible = (recipients || []).filter((r) => r.status === 'approved' && r.notifications_enabled !== false);

    const origin = new URL(request.url).origin;
    const senderName = escapeHtml(profile.full_name || brandConfig.name);
    let sent = 0;
    for (const r of eligible) {
      const { data: u } = await adminClient.auth.admin.getUserById(r.id);
      const email = u?.user?.email;
      if (!email) continue;
      const tx = TEXT[r.language] || TEXT.es;
      const msg = msgs.find((m) => m.recipient_id === r.id);
      const html = `
        ${tx.body(senderName)}
        ${msg?.via_apartment ? tx.apt(escapeHtml(msg.via_apartment)) : ''}
        <p><a href="${origin}/dashboard/messages" style="display:inline-block;background:#143B4D;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">${tx.open}</a></p>
        <p style="color:#6b7280;font-size:12px">${tx.foot}</p>
      `;
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: `${brandConfig.name} <${brandConfig.senderEmail}>`,
          to: [email],
          subject: tx.subject(brandConfig.name),
          html,
        }),
      });
      if (res.ok) sent += 1;
      else console.error('[notify-message] Resend failed', res.status, await res.text().catch(() => ''));
    }
    return Response.json({ success: true, sent });
  } catch (error) {
    console.error('[notify-message] error', error);
    return Response.json({ error: 'Server error' }, { status: 500 });
  }
}
