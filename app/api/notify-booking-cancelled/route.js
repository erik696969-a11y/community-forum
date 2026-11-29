// Zrušenie cudzej rezervácie priestoru výborom + upozornenie majiteľovi (e-mail + správa v aplikácii).
// Volá ho člen výboru z stránky rezervácií: { bookingId, reason }.
// Server si všetko overí sám: volajúci musí byť schválený člen výboru.
// Rezerváciu zruší server (adminClient), aby sa zrušenie a upozornenie udiali spolu.

import { getAuthedProfile } from '../../../lib/serverAuth';
import { escapeHtml } from '../../../lib/htmlEscape';
import { brandConfig } from '../../../lib/brandConfig';
import { formatFacilityDate, formatFacilityTime } from '../../../lib/formatDate';

const TEXT = {
  en: {
    subject: (app) => `Your facility booking was cancelled — ${app}`,
    body: (who, facility, when) =>
      `<p>A member of the board (<strong>${who}</strong>) had to cancel your booking of <strong>${facility}</strong> on <strong>${when}</strong>, because the board or another important community meeting will take place at that time.</p>`,
    reason: (r) => `<p>Note from the board: <em>${r}</em></p>`,
    sorry: '<p>We apologise for the inconvenience. Please choose another date or time and book again in the app.</p>',
    open: 'Book another time',
    msgSubject: (facility) => `Your booking of ${facility} was cancelled`,
  },
  es: {
    subject: (app) => `Su reserva de espacio ha sido cancelada — ${app}`,
    body: (who, facility, when) =>
      `<p>Un miembro de la Junta (<strong>${who}</strong>) ha tenido que cancelar su reserva de <strong>${facility}</strong> el <strong>${when}</strong>, porque en ese horario se celebrará una reunión de la Junta u otra reunión importante de la comunidad.</p>`,
    reason: (r) => `<p>Nota de la Junta: <em>${r}</em></p>`,
    sorry: '<p>Disculpe las molestias. Por favor, elija otra fecha u hora y vuelva a reservar en la aplicación.</p>',
    open: 'Reservar otro horario',
    msgSubject: (facility) => `Su reserva de ${facility} ha sido cancelada`,
  },
  fr: {
    subject: (app) => `Votre réservation a été annulée — ${app}`,
    body: (who, facility, when) =>
      `<p>Un membre du conseil (<strong>${who}</strong>) a dû annuler votre réservation de <strong>${facility}</strong> le <strong>${when}</strong>, car une réunion du conseil ou une autre réunion importante de la copropriété aura lieu à ce moment-là.</p>`,
    reason: (r) => `<p>Note du conseil : <em>${r}</em></p>`,
    sorry: '<p>Nous nous excusons pour la gêne occasionnée. Veuillez choisir une autre date ou heure et réserver à nouveau dans l’application.</p>',
    open: 'Réserver un autre créneau',
    msgSubject: (facility) => `Votre réservation de ${facility} a été annulée`,
  },
  de: {
    subject: (app) => `Ihre Reservierung wurde storniert — ${app}`,
    body: (who, facility, when) =>
      `<p>Ein Vorstandsmitglied (<strong>${who}</strong>) musste Ihre Reservierung von <strong>${facility}</strong> am <strong>${when}</strong> stornieren, da zu dieser Zeit eine Vorstandssitzung oder ein anderes wichtiges Gemeinschaftstreffen stattfindet.</p>`,
    reason: (r) => `<p>Hinweis des Vorstands: <em>${r}</em></p>`,
    sorry: '<p>Wir bitten um Entschuldigung. Bitte wählen Sie einen anderen Termin und reservieren Sie erneut in der App.</p>',
    open: 'Anderen Termin buchen',
    msgSubject: (facility) => `Ihre Reservierung von ${facility} wurde storniert`,
  },
};

function plain(html) {
  return html.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

export async function POST(request) {
  try {
    const auth = await getAuthedProfile(request);
    if (!auth) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const { user, profile, adminClient } = auth;
    if (profile?.status !== 'approved' || profile?.role !== 'board') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { bookingId, reason } = await request.json().catch(() => ({}));
    if (!bookingId) return Response.json({ error: 'Missing bookingId' }, { status: 400 });
    const cleanReason = String(reason || '').trim().slice(0, 300);

    const { data: booking } = await adminClient
      .from('facility_bookings')
      .select('id, user_id, starts_at, ends_at, facility_id, facilities(name)')
      .eq('id', bookingId)
      .single();
    if (!booking) return Response.json({ error: 'Not found' }, { status: 404 });

    const { error: delError } = await adminClient.from('facility_bookings').delete().eq('id', bookingId);
    if (delError) return Response.json({ error: 'Delete failed' }, { status: 500 });

    // Vlastnú rezerváciu členovi výboru nikto neoznamuje.
    if (booking.user_id === user.id) return Response.json({ success: true, notified: false });

    const { data: owner } = await adminClient
      .from('profiles')
      .select('id, language')
      .eq('id', booking.user_id)
      .single();
    if (!owner) return Response.json({ success: true, notified: false });

    const lang = TEXT[owner.language] ? owner.language : 'es';
    const tx = TEXT[lang];
    const facilityName = booking.facilities?.name || '—';
    const when = `${formatFacilityDate(booking.starts_at, lang)}, ${formatFacilityTime(booking.starts_at, lang)}–${formatFacilityTime(booking.ends_at, lang)}`;
    const who = profile.full_name || brandConfig.name;

    const origin = new URL(request.url).origin;
    const bodyHtml =
      tx.body(escapeHtml(who), escapeHtml(facilityName), escapeHtml(when)) +
      (cleanReason ? tx.reason(escapeHtml(cleanReason)) : '') +
      tx.sorry;

    let emailed = false;
    try {
      const { data: u } = await adminClient.auth.admin.getUserById(owner.id);
      const email = u?.user?.email;
      if (email && process.env.RESEND_API_KEY) {
        const html = `${bodyHtml}<p><a href="${origin}/dashboard/facilities/${booking.facility_id}" style="display:inline-block;background:#143B4D;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none">${tx.open}</a></p>`;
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
        emailed = res.ok;
        if (!res.ok) console.error('[notify-booking-cancelled] Resend failed', res.status, await res.text().catch(() => ''));
      }
    } catch (e) {
      console.error('[notify-booking-cancelled] email error', e);
    }

    // Správa v aplikácii (súkromná správa od člena výboru), nech ju majiteľ uvidí aj bez e-mailu.
    let messaged = false;
    try {
      const { error: msgError } = await adminClient.from('messages').insert({
        sender_id: user.id,
        recipient_id: owner.id,
        subject: tx.msgSubject(facilityName),
        content: plain(bodyHtml),
      });
      messaged = !msgError;
      if (msgError) console.error('[notify-booking-cancelled] message insert failed', msgError.message);
    } catch (e) {
      console.error('[notify-booking-cancelled] message error', e);
    }

    return Response.json({ success: true, notified: emailed || messaged, emailed, messaged });
  } catch (error) {
    console.error('[notify-booking-cancelled] error', error);
    return Response.json({ error: 'Server error' }, { status: 500 });
  }
}
