// Memoria — odoslanie odovzdávacieho balíka e-mailom.
// Prehliadač pošle HTML vygenerovaného balíka; server z neho ponechá len
// bezpečné značky bez atribútov (žiadne skripty, odkazy, obrázky ani štýly
// z prehliadača) a doplní vlastné inline štýly vhodné pre e-mailové klienty.

import { escapeHtml } from './htmlEscape';

export const MAX_HANDOVER_HTML = 600_000;
export const MAX_EXTRA_RECIPIENTS = 5;
export const MAX_NOTE = 2000;

const STYLE = {
  article: 'display:block;font-family:Georgia,serif;color:#1f2933;',
  section: 'display:block;margin:20px 0 0;',
  div: '',
  h2: 'font-size:22px;color:#1d4e6b;margin:4px 0;',
  h3: 'font-size:17px;color:#1d4e6b;border-bottom:1px solid #d9dde1;padding-bottom:3px;margin:0 0 8px;',
  p: 'font-size:14px;margin:4px 0;',
  table: 'width:100%;border-collapse:collapse;font-size:13px;',
  thead: '',
  tbody: '',
  tr: '',
  th: 'text-align:left;font-size:11px;text-transform:uppercase;color:#6b7680;padding:4px 10px 4px 0;',
  td: 'vertical-align:top;border-top:1px solid #eef0f2;padding:5px 10px 5px 0;',
  ul: 'font-size:14px;margin:4px 0;padding-left:18px;',
  li: 'margin:3px 0;',
  strong: '',
  b: '',
  em: '',
  i: '',
  span: '',
  br: '',
};
const VOID = new Set(['br']);
const RED = 'color:#b91c1c;font-weight:bold;';
const DEMO = 'font-size:10px;font-weight:bold;color:#b7791f;border:1px dashed #b7791f;padding:0 4px;';

// Vráti bezpečné HTML: povolené značky bez pôvodných atribútov, všetko ostatné vypustené.
export function sanitizeHandoverHtml(input) {
  const html = String(input || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|template|iframe|object|svg|math|textarea|select|button)\b[\s\S]*?<\/\1\s*>/gi, '');
  const parts = html.split(/(<[^>]*>)/);
  let out = '';
  for (const part of parts) {
    if (!part) continue;
    if (part[0] !== '<') {
      // text z innerHTML je už escapovaný; pre istotu zneškodniť samostatné < a >
      out += part.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      continue;
    }
    const m = part.match(/^<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>$/);
    if (!m) continue;
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    if (!(tag in STYLE)) continue;
    if (closing) {
      if (!VOID.has(tag)) out += `</${tag}>`;
      continue;
    }
    const attrs = m[3] || '';
    let style = STYLE[tag];
    if ((tag === 'span' || tag === 'td') && /text-red-700/.test(attrs)) style += RED;
    if (tag === 'span' && /title\s*=\s*"DEMO"/.test(attrs)) style += DEMO;
    out += style ? `<${tag} style="${style}">` : `<${tag}>`;
  }
  return out;
}

const EMAIL_RE = /^[^\s@<>(),;:"\[\]]+@[^\s@<>(),;:"\[\]]+\.[^\s@<>(),;:"\[\]]{2,}$/;

// Z textu (čiarky, bodkočiarky, medzery, nové riadky) vyberie platné adresy.
export function parseRecipients(text) {
  const valid = [];
  const invalid = [];
  for (const raw of String(text || '').split(/[\s,;]+/)) {
    const a = raw.trim().replace(/^<|>$/g, '');
    if (!a) continue;
    if (EMAIL_RE.test(a)) {
      if (!valid.some((v) => v.toLowerCase() === a.toLowerCase())) valid.push(a);
    } else invalid.push(a);
  }
  return { valid, invalid };
}

const T = {
  subject: {
    en: 'Handover pack – {community} – {date}',
    es: 'Dossier de traspaso – {community} – {date}',
    fr: 'Dossier de passation – {community} – {date}',
    de: 'Übergabepaket – {community} – {date}',
  },
  intro: {
    en: '{name} has sent you the handover pack generated from Memoria on {date}.',
    es: '{name} le envía el dossier de traspaso generado desde Memoria el {date}.',
    fr: '{name} vous envoie le dossier de passation généré depuis Memoria le {date}.',
    de: '{name} sendet Ihnen das am {date} aus Memoria erstellte Übergabepaket.',
  },
  note: { en: 'Message', es: 'Mensaje', fr: 'Message', de: 'Nachricht' },
  attachment: {
    en: 'The same pack is attached as an HTML file: open it in a browser to print it or save it as PDF.',
    es: 'El mismo dossier va adjunto como archivo HTML: ábralo en el navegador para imprimirlo o guardarlo en PDF.',
    fr: 'Le même dossier est joint en fichier HTML : ouvrez-le dans un navigateur pour l’imprimer ou l’enregistrer en PDF.',
    de: 'Dasselbe Paket ist als HTML-Datei angehängt: im Browser öffnen, um es zu drucken oder als PDF zu speichern.',
  },
  confidential: {
    en: 'Internal board information. Please do not forward it outside the board.',
    es: 'Información interna de la Junta. Por favor, no la reenvíe fuera de la Junta.',
    fr: 'Information interne du conseil. Merci de ne pas la transférer hors du conseil.',
    de: 'Interne Vorstandsinformation. Bitte nicht außerhalb des Vorstands weiterleiten.',
  },
};

function tr(lang, key, vars = {}) {
  const s = T[key][lang] || T[key].en;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : `{${k}}`));
}

// Poskladá predmet, HTML telo, textovú verziu a samostatný HTML súbor na prílohu.
export function buildHandoverEmail({ html, lang = 'en', senderName, community, dateLabel, note }) {
  const body = sanitizeHandoverHtml(html);
  const name = escapeHtml(senderName || 'Memoria');
  const safeNote = note ? escapeHtml(String(note).slice(0, MAX_NOTE)).replace(/\r?\n/g, '<br>') : '';
  const subject = tr(lang, 'subject', { community: community || 'Memoria', date: dateLabel });
  const header = `
<p style="font-size:14px;margin:0 0 8px;">${tr(lang, 'intro', { name, date: escapeHtml(dateLabel) })}</p>
${safeNote ? `<div style="font-size:14px;background:#f4f6f8;border-left:3px solid #1d4e6b;padding:8px 12px;margin:0 0 8px;"><strong>${tr(lang, 'note')}:</strong><br>${safeNote}</div>` : ''}
<p style="font-size:12px;color:#6b7680;margin:0 0 4px;">${tr(lang, 'attachment')}</p>
<p style="font-size:12px;color:#b45309;margin:0 0 16px;">${tr(lang, 'confidential')}</p>
<hr style="border:0;border-top:1px solid #d9dde1;margin:0 0 16px;">`;
  const emailHtml = `<!DOCTYPE html><html><body style="margin:0;padding:16px;background:#ffffff;"><div style="max-width:900px;margin:0 auto;font-family:Georgia,serif;color:#1f2933;">${header}${body}</div></body></html>`;
  const fileHtml = `<!DOCTYPE html><html lang="${escapeHtml(lang)}"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title><style>@page{margin:15mm}body{margin:0;padding:24px}@media print{body{padding:0}section{break-inside:avoid-page}}</style></head><body><div style="max-width:900px;margin:0 auto;">${body}</div></body></html>`;
  const text = `${tr(lang, 'intro', { name: senderName || 'Memoria', date: dateLabel })}\n\n${note ? `${tr(lang, 'note')}:\n${String(note).slice(0, MAX_NOTE)}\n\n` : ''}${tr(lang, 'attachment')}\n${tr(lang, 'confidential')}`;
  const fileName = `handover-pack-${String(dateLabel).replace(/[^0-9A-Za-z-]+/g, '-')}.html`;
  return { subject, html: emailHtml, text, fileHtml, fileName };
}
