// Memoria — „Schránka“: AI prečíta poznámku, diktát, vložený e-mail alebo súbor člena boardu
// a navrhne rozhodnutia, nové úlohy a zmeny stavu existujúcich úloh. Nič neukladá:
// návrh potvrdí člen boardu tlačidlom „Áno, uložiť“.
//
// Vstup:  { text?, path?: 'inbox/<uuid>/<file>', corrections?: string[], lang }
// Výstup: { proposal }  (pozri lib/memoriaInbox.js)

import { getAuthedProfile } from '../../../../lib/serverAuth';
import { buildContext } from '../../../../lib/memoriaMinutes';
import { INBOX_TOOL, INBOX_MAX_TEXT_CHARS, inboxSystemPrompt, inboxUserText, normalizeInbox } from '../../../../lib/memoriaInbox';
import { docxToText } from '../../../../lib/docxText';

export const maxDuration = 90;

const MODELS = ['claude-sonnet-5', 'claude-haiku-4-5-20251001'];
const MAX_BYTES = 15 * 1024 * 1024;
const DAILY_LIMIT = 60;
const LANG_NAMES = { en: 'English', es: 'Spanish', fr: 'French', de: 'German' };
const OPEN = ['not_started', 'in_progress', 'blocked'];

function mediaTypeFor(path, contentType) {
  const p = path.toLowerCase();
  if (contentType && contentType !== 'application/octet-stream') return contentType;
  if (p.endsWith('.pdf')) return 'application/pdf';
  if (p.endsWith('.png')) return 'image/png';
  if (p.endsWith('.webp')) return 'image/webp';
  if (p.endsWith('.jpg') || p.endsWith('.jpeg')) return 'image/jpeg';
  return null;
}

function madridToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

export async function POST(request) {
  try {
    const auth = await getAuthedProfile(request);
    if (!auth) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (auth.profile.role !== 'board' || auth.profile.status !== 'approved') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: 'AI is not configured' }, { status: 500 });

    const body = await request.json().catch(() => ({}));
    const outLang = LANG_NAMES[body.lang] || 'English';
    const path = typeof body.path === 'string' ? body.path : '';
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const corrections = Array.isArray(body.corrections) ? body.corrections.filter((c) => typeof c === 'string').slice(0, 10) : [];
    if (!path && !text) return Response.json({ error: 'Nothing to read' }, { status: 400 });
    if (path && !/^inbox\/[0-9a-f-]{36}\/[^/]+$/i.test(path)) return Response.json({ error: 'Invalid file path' }, { status: 400 });
    if (text.length > INBOX_MAX_TEXT_CHARS || corrections.join('').length > 5000) return Response.json({ error: 'too_large' }, { status: 400 });

    const { data: allowed, error: rlError } = await auth.adminClient.rpc('check_and_increment_rate_limit', {
      p_user_id: auth.user.id,
      p_endpoint: 'memoria-inbox-read',
      p_limit: DAILY_LIMIT,
    });
    if (rlError) return Response.json({ error: 'Temporarily unavailable' }, { status: 503 });
    if (!allowed) return Response.json({ error: 'Daily limit reached' }, { status: 429 });

    const content = [];
    if (path) {
      const { data: blob, error: dlError } = await auth.adminClient.storage.from('memoria').download(path);
      if (dlError || !blob) return Response.json({ error: 'download_failed' }, { status: 400 });
      if (blob.size > MAX_BYTES) return Response.json({ error: 'too_large' }, { status: 400 });
      const buffer = Buffer.from(await blob.arrayBuffer());
      if (/\.docx$/i.test(path)) {
        const docText = await docxToText(buffer).catch(() => '');
        if (!docText) return Response.json({ error: 'unsupported_type' }, { status: 400 });
        content.push({ type: 'text', text: `<document>\n${docText.slice(0, INBOX_MAX_TEXT_CHARS)}\n</document>` });
      } else if (/\.(txt|md|eml)$/i.test(path)) {
        content.push({ type: 'text', text: `<document>\n${buffer.toString('utf8').slice(0, INBOX_MAX_TEXT_CHARS)}\n</document>` });
      } else {
        const mediaType = mediaTypeFor(path, blob.type);
        if (!['application/pdf', 'image/png', 'image/jpeg', 'image/webp'].includes(mediaType)) return Response.json({ error: 'unsupported_type' }, { status: 400 });
        const source = { type: 'base64', media_type: mediaType, data: buffer.toString('base64') };
        content.push(mediaType === 'application/pdf' ? { type: 'document', source } : { type: 'image', source });
      }
    }
    content.push({ type: 'text', text: inboxUserText({ text, corrections }) });

    // Čo už v Memorii je – aby AI vedela priradiť správu k existujúcim úlohám, dodávateľom a zákazkám.
    const db = auth.adminClient;
    const [tRes, sRes, zRes, cRes] = await Promise.all([
      db.from('memoria_tasks').select('id, title, due_date, status, executor_name').in('status', OPEN).order('due_date', { ascending: true, nullsFirst: false }).limit(150),
      db.from('memoria_suppliers').select('id, name').order('name').limit(300),
      db.from('memoria_tenders').select('id, title, status').eq('status', 'collecting').limit(100),
      db.from('memoria_contracts').select('id, subject, ends_on').eq('status', 'active').limit(150),
    ]);
    const context = buildContext({ tasks: tRes.data || [], suppliers: sRes.data || [], tenders: zRes.data || [], contracts: cRes.data || [] });
    const today = madridToday();
    const system = inboxSystemPrompt({ today, outLang, author: auth.profile.full_name, contextText: context.text });

    let json = null;
    for (const model of MODELS) {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model,
          max_tokens: 6000,
          system,
          tools: [INBOX_TOOL],
          tool_choice: { type: 'tool', name: INBOX_TOOL.name },
          messages: [{ role: 'user', content }],
        }),
      });
      if (res.ok) {
        json = await res.json();
        break;
      }
      console.error('inbox-read API error', model, res.status, await res.text().catch(() => ''));
      if (![400, 403, 404, 529].includes(res.status)) break;
    }
    if (!json) return Response.json({ error: 'AI request failed' }, { status: 502 });
    const toolUse = (json.content || []).find((c) => c.type === 'tool_use');
    if (!toolUse) return Response.json({ error: 'AI request failed' }, { status: 502 });
    return Response.json({ proposal: normalizeInbox(toolUse.input, context.refs, { today }), today });
  } catch (e) {
    console.error('inbox-read error', e);
    return Response.json({ error: 'Server error' }, { status: 500 });
  }
}
