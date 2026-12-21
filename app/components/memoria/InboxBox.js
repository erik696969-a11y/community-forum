'use client';

// „Schránka“: jedno pole a jedno tlačidlo. Člen boardu napíše, nadiktuje alebo vloží e-mail
// či súbor; AI ukáže „Rozumiem takto“ a uloží sa až po „Áno, uložiť“ (princíp MIA).
// Zmluvy, faktúry a zápisnice ako súbor idú do existujúcich formulárov (ako doteraz v „Pridať“).

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import { mt, todayIso, AI_READ_MAX_BYTES } from '../../../lib/memoriaI18n';
import { formatDate } from '../../../lib/formatDate';
import { decisionRows, decisionLinkRows, taskRows, taskStatusPatch, isEmptyProposal } from '../../../lib/memoriaInbox';
import { ErrorBox } from './MemoriaUi';
import Icon from './MemoriaIcons';
import { uploadToInbox, classifyUploadedDocument, readUploadedDocument } from './DocumentReader';

const HINT_TAB = { minutes: 'meetings', invoices: 'invoices', contract: 'contracts', quote: 'tenders' };
const FILE_OK = /\.(pdf|png|jpe?g|webp|docx|txt)$/i;

async function postJson(url, body) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || res.statusText);
  return json;
}

// Jazyk diktovania: predvolene jazyk aplikácie (nie telefónu); dá sa zmeniť a zapamätá sa.
const DICTATION_LANGS = [
  { code: 'en-GB', label: 'English' },
  { code: 'es-ES', label: 'Español' },
  { code: 'fr-FR', label: 'Français' },
  { code: 'de-DE', label: 'Deutsch' },
];
const APP_TO_DICTATION = { en: 'en-GB', es: 'es-ES', fr: 'fr-FR', de: 'de-DE' };
const DICTATION_KEY = 'memoriaDictationLang';

function dictationOptions() {
  const list = [...DICTATION_LANGS];
  const device = typeof navigator !== 'undefined' ? navigator.language : '';
  if (device && !list.some((l) => l.code.slice(0, 2) === device.slice(0, 2).toLowerCase())) {
    let label = device;
    try {
      const name = new Intl.DisplayNames([device], { type: 'language' }).of(device.slice(0, 2));
      if (name) label = name.charAt(0).toUpperCase() + name.slice(1);
    } catch {
      // ponecháme kód jazyka
    }
    list.push({ code: device, label });
  }
  return list;
}

function speechRecognition() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export default function InboxBox({ lang, onStart, onOpenTab }) {
  const picker = useRef(null);
  const recognizer = useRef(null);
  const [text, setText] = useState('');
  const [file, setFile] = useState(null); // { path, name }
  const [phase, setPhase] = useState('input'); // input | busy | review | saved
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [dictationNote, setDictationNote] = useState('');
  const [dictationLang, setDictationLang] = useState(APP_TO_DICTATION[lang] || 'en-GB');
  const [dictationLangs, setDictationLangs] = useState(DICTATION_LANGS);
  const [proposal, setProposal] = useState(null);
  const [removed, setRemoved] = useState({});
  const [corrections, setCorrections] = useState([]);
  const [correcting, setCorrecting] = useState(false);
  const [correction, setCorrection] = useState('');
  const [taskTitles, setTaskTitles] = useState({});
  const [savedCount, setSavedCount] = useState(0);

  useEffect(() => () => recognizer.current?.stop(), []);
  useEffect(() => {
    const options = dictationOptions();
    setDictationLangs(options);
    const saved = window.localStorage.getItem(DICTATION_KEY);
    if (saved && options.some((o) => o.code === saved)) setDictationLang(saved);
  }, []);

  function chooseDictationLang(code) {
    setDictationLang(code);
    window.localStorage.setItem(DICTATION_KEY, code);
    if (listening) recognizer.current?.stop();
  }

  function reset() {
    setText('');
    setFile(null);
    setPhase('input');
    setError('');
    setProposal(null);
    setRemoved({});
    setCorrections([]);
    setCorrecting(false);
    setCorrection('');
  }

  // Diktovanie cez prehliadač v zvolenom jazyku (predvolene jazyk aplikácie).
  function toggleDictation() {
    setDictationNote('');
    if (listening) {
      recognizer.current?.stop();
      return;
    }
    const SR = speechRecognition();
    if (!SR) {
      setDictationNote(mt(lang, 'inboxNoDictation'));
      return;
    }
    const rec = new SR();
    rec.lang = dictationLang;
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      let said = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) said += e.results[i][0].transcript;
      }
      if (said.trim()) setText((prev) => (prev.trim() ? `${prev.trim()} ${said.trim()}` : said.trim()));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognizer.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }

  async function pickFile(f) {
    if (!f) return;
    setError('');
    if (f.size > AI_READ_MAX_BYTES) return setError(mt(lang, 'fileTooLargeMb', { mb: 10 }));
    if (!FILE_OK.test(f.name) && !/^image\/(jpeg|png|webp)$/.test(f.type)) return setError(mt(lang, 'importUnsupported'));
    try {
      setBusy(mt(lang, 'uploading'));
      setPhase('busy');
      const path = await uploadToInbox(f);
      setFile({ path, name: f.name, type: f.type });
    } catch (e) {
      setError(mt(lang, 'inboxError', { error: e.message }));
    } finally {
      setPhase('input');
      setBusy('');
      if (picker.current) picker.current.value = '';
    }
  }

  async function loadTaskTitles(p) {
    const ids = p.task_updates.map((u) => u.task_id);
    if (!ids.length) return;
    const { data } = await supabase.from('memoria_tasks').select('id, title, is_demo').in('id', ids);
    setTaskTitles(Object.fromEntries((data || []).map((r) => [r.id, r])));
  }

  async function read(nextCorrections = corrections) {
    setError('');
    setPhase('busy');
    try {
      // Samotný súbor (bez textu): zmluva, faktúra a zápisnica idú do svojich formulárov.
      if (file && !text.trim() && !nextCorrections.length && !/\.(docx|txt)$/i.test(file.name)) {
        setBusy(mt(lang, 'addRecognising'));
        const type = await classifyUploadedDocument({ path: file.path, lang });
        if (type === 'contract' || type === 'invoice') {
          setBusy(mt(lang, 'addReading', { kind: mt(lang, `addKind_${type}`) }));
          const r = await readUploadedDocument({ kind: type, path: file.path, file, lang });
          onStart(type === 'contract' ? 'contracts' : 'invoices', { kind: 'read', read: r });
          return;
        }
        if (type === 'minutes') {
          onStart('meetings', { kind: 'minutes', file: { path: file.path, name: file.name } });
          return;
        }
      }
      setBusy(mt(lang, 'inboxReading'));
      const json = await postJson('/api/memoria/inbox-read', { text: text.trim(), path: file?.path || undefined, corrections: nextCorrections, lang });
      setProposal(json.proposal);
      setRemoved({});
      await loadTaskTitles(json.proposal);
      setPhase('review');
    } catch (e) {
      setError(mt(lang, 'inboxError', { error: e.message }));
      setPhase(proposal ? 'review' : 'input');
    } finally {
      setBusy('');
    }
  }

  async function sendCorrection() {
    const c = correction.trim();
    if (!c) return;
    const next = [...corrections, proposal?.question ? `${proposal.question} → ${c}` : c];
    setCorrections(next);
    setCorrection('');
    setCorrecting(false);
    await read(next);
  }

  async function save() {
    if (!proposal) return;
    setError('');
    setPhase('busy');
    setBusy(mt(lang, 'saving'));
    const today = todayIso();
    const sourceNote = mt(lang, 'inboxSource', { date: formatDate(today, lang) });
    let count = 0;
    try {
      // 1. Rozhodnutia (a ich väzby na dodávateľov, zákazky, zmluvy)
      const decisionIds = [];
      for (let i = 0; i < proposal.decisions.length; i++) {
        if (removed[`d${i}`]) {
          decisionIds.push(null);
          continue;
        }
        const d = proposal.decisions[i];
        const [row] = decisionRows([d], { sourceNote });
        const res = await supabase.from('memoria_decisions').insert(row).select('id').single();
        if (res.error) throw new Error(res.error.message);
        decisionIds.push(res.data.id);
        count++;
        const links = decisionLinkRows(d, res.data.id);
        if (links.length) await supabase.from('memoria_decision_links').insert(links);
      }
      // 2. Nové úlohy
      const tasks = proposal.new_tasks.filter((_, i) => !removed[`t${i}`]);
      if (tasks.length) {
        const res = await supabase.from('memoria_tasks').insert(taskRows(tasks, decisionIds, { sourceNote }));
        if (res.error) throw new Error(res.error.message);
        count += tasks.length;
      }
      // 3. Pokrok na existujúcich úlohách
      for (let i = 0; i < proposal.task_updates.length; i++) {
        if (removed[`u${i}`]) continue;
        const u = proposal.task_updates[i];
        const isDemo = Boolean(taskTitles[u.task_id]?.is_demo);
        const patch = taskStatusPatch(u.new_status, u.note, today);
        if (patch) {
          const res = await supabase.from('memoria_tasks').update(patch).eq('id', u.task_id);
          if (res.error) throw new Error(res.error.message);
        }
        const res = await supabase.from('memoria_task_updates').insert({ task_id: u.task_id, note: u.note, new_status: u.new_status, is_demo: isDemo });
        if (res.error) throw new Error(res.error.message);
        count++;
      }
      setSavedCount(count);
      setPhase('saved');
    } catch (e) {
      setError(mt(lang, 'saveError', { error: e.message }));
      setPhase('review');
    } finally {
      setBusy('');
    }
  }

  const toggleRemoved = (key) => setRemoved((p) => ({ ...p, [key]: !p[key] }));
  const nothingLeft =
    proposal &&
    proposal.decisions.every((_, i) => removed[`d${i}`]) &&
    proposal.new_tasks.every((_, i) => removed[`t${i}`]) &&
    proposal.task_updates.every((_, i) => removed[`u${i}`]);

  function Item({ k, label, title, children }) {
    const off = removed[k];
    return (
      <li className={`rounded-xl bg-white border border-sand-dark p-4 ${off ? 'opacity-50' : ''}`}>
        <p className="text-xs font-semibold uppercase tracking-wider text-ochre">{label}</p>
        <p className={`text-lg font-semibold text-ink mt-0.5 ${off ? 'line-through' : ''}`}>{title}</p>
        {children}
        <button type="button" className="text-sm text-harbor/70 hover:text-harbor underline mt-2 min-h-[36px]" onClick={() => toggleRemoved(k)}>
          {off ? `${mt(lang, 'inboxRemoved')} · ${mt(lang, 'inboxUndoRemove')}` : mt(lang, 'inboxRemove')}
        </button>
      </li>
    );
  }

  // ——— Obrazovka 3: uložené ———
  if (phase === 'saved') {
    return (
      <div className="rounded-2xl border-2 border-sea bg-sea/10 p-6 text-center space-y-4">
        <p className="font-display text-3xl text-harbor">{mt(lang, 'inboxSaved')}</p>
        <p className="text-lg text-ink/80">{mt(lang, 'inboxSavedCount', { n: savedCount })}</p>
        <button type="button" className="btn-primary text-lg w-full min-h-[56px]" onClick={reset}>
          {mt(lang, 'inboxAddAnother')}
        </button>
      </div>
    );
  }

  if (phase === 'busy') {
    return (
      <div className="rounded-2xl border-2 border-ochre bg-ochre/5 p-6">
        <p className="text-lg font-semibold text-harbor min-h-[56px] flex items-center gap-3" role="status">
          <span className="w-5 h-5 rounded-full border-2 border-harbor border-t-transparent animate-spin" /> {busy}
        </p>
      </div>
    );
  }

  // ——— Obrazovka 2: „Rozumiem takto“ ———
  if (phase === 'review' && proposal) {
    const empty = isEmptyProposal(proposal);
    return (
      <div className="rounded-2xl border-2 border-ochre bg-ochre/5 p-5 space-y-4">
        {empty ? (
          <p className="text-lg text-ink">{mt(lang, 'inboxNothing')}</p>
        ) : (
          <>
            <p className="font-display text-2xl text-harbor">{mt(lang, 'inboxUnderstood')}</p>
            <ul className="space-y-3">
              {proposal.decisions.map((d, i) => {
                const votes = d.unanimous
                  ? mt(lang, 'inboxUnanimous')
                  : d.votes_for !== null || d.votes_against !== null || d.votes_abstain !== null
                    ? mt(lang, 'inboxVotes', { for: d.votes_for ?? '?', against: d.votes_against ?? '?', abstain: d.votes_abstain ?? '?' })
                    : null;
                return (
                  <Item key={`d${i}`} k={`d${i}`} label={mt(lang, 'inboxDecision')} title={d.title}>
                    <p className="text-base text-ink/80 mt-1">{d.decision}</p>
                    <p className="text-sm text-ink/60 mt-1">
                      {formatDate(d.decided_on, lang)}
                      {d.date_assumed ? ` (${mt(lang, 'inboxDateAssumed')})` : ''}
                      {votes ? ` · ${votes}` : ''}
                    </p>
                  </Item>
                );
              })}
              {proposal.new_tasks.map((a, i) => (
                <Item key={`t${i}`} k={`t${i}`} label={mt(lang, 'inboxNewTask')} title={a.title}>
                  <p className="text-sm text-ink/60 mt-1">
                    👤 {a.executor_name || mt(lang, `role_${a.executor_role}`)}
                    {a.due_date ? ` · ${mt(lang, 'inboxBy', { date: formatDate(a.due_date, lang) })}` : ''}
                  </p>
                </Item>
              ))}
              {proposal.task_updates.map((u, i) => (
                <Item
                  key={`u${i}`}
                  k={`u${i}`}
                  label={`${mt(lang, 'inboxTaskUpdate')} · ${u.new_status ? mt(lang, `taskStatus_${u.new_status}`) : mt(lang, 'inboxNoteOnly')}`}
                  title={taskTitles[u.task_id]?.title || '—'}
                >
                  <p className="text-base text-ink/80 mt-1">{u.note}</p>
                </Item>
              ))}
            </ul>
          </>
        )}

        {proposal.document_hint !== 'none' && HINT_TAB[proposal.document_hint] && (
          <div className="rounded-md bg-white border border-sand-dark px-3 py-2 text-sm flex items-center justify-between gap-3">
            <span>{mt(lang, `inboxHint_${proposal.document_hint}`)}</span>
            <button type="button" className="btn-secondary text-sm whitespace-nowrap" onClick={() => onOpenTab(HINT_TAB[proposal.document_hint])}>
              {mt(lang, 'inboxOpen')}
            </button>
          </div>
        )}

        {(proposal.question || correcting) && (
          <div className="space-y-2">
            {proposal.question && (
              <p className="text-lg text-ink">
                <span className="font-semibold text-harbor">{mt(lang, 'inboxQuestion')}: </span>
                {proposal.question}
              </p>
            )}
            <div className="flex gap-2">
              <input
                className="input-field flex-1 text-lg"
                placeholder={proposal.question && !correcting ? mt(lang, 'inboxAnswerPlaceholder') : mt(lang, 'inboxCorrectPlaceholder')}
                value={correction}
                onChange={(e) => setCorrection(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    sendCorrection();
                  }
                }}
              />
              <button type="button" className="btn-secondary min-h-[52px] px-4" disabled={!correction.trim()} onClick={sendCorrection}>
                {mt(lang, 'inboxSendCorrection')}
              </button>
            </div>
          </div>
        )}

        <ErrorBox message={error} />

        <div className="flex gap-3">
          {!empty && (
            <button type="button" className="btn-primary text-lg flex-1 min-h-[56px]" disabled={nothingLeft} onClick={save}>
              {mt(lang, 'inboxSaveYes')}
            </button>
          )}
          {!correcting && (
            <button type="button" className="btn-secondary text-lg flex-1 min-h-[56px]" onClick={() => setCorrecting(true)}>
              {mt(lang, 'inboxCorrect')}
            </button>
          )}
        </div>
        <button type="button" className="text-sm text-harbor/70 hover:text-harbor underline min-h-[36px]" onClick={reset}>
          {mt(lang, 'inboxStartOver')}
        </button>
      </div>
    );
  }

  // ——— Obrazovka 1: jedno pole, jedno tlačidlo ———
  const canDictate = Boolean(speechRecognition());
  return (
    <div className="rounded-2xl border-2 border-ochre bg-ochre/5 p-5 space-y-4">
      <div>
        <h2 className="font-display text-3xl text-harbor">{mt(lang, 'inboxTitle')}</h2>
        <p className="text-base text-ink/70 mt-1">{mt(lang, 'inboxIntro')}</p>
      </div>
      <div>
        <textarea
          className="input-field w-full text-lg leading-relaxed min-h-[160px]"
          placeholder={mt(lang, 'inboxPlaceholder')}
          aria-label={mt(lang, 'inboxTitle')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="flex flex-wrap gap-2 mt-2">
          <button
            type="button"
            onClick={toggleDictation}
            aria-pressed={listening}
            title={canDictate ? mt(lang, 'inboxDictate') : mt(lang, 'inboxNoDictation')}
            className={`h-11 px-3 rounded-full inline-flex items-center gap-1.5 text-sm font-semibold ${listening ? 'bg-red-600 text-white animate-pulse' : 'bg-white border border-sand-dark text-harbor'}`}
          >
            <Icon name="mic" size={20} /> {listening ? mt(lang, 'inboxStopDictate') : mt(lang, 'inboxDictate')}
          </button>
          <select
            value={dictationLang}
            onChange={(e) => chooseDictationLang(e.target.value)}
            aria-label={mt(lang, 'inboxDictationLang')}
            title={mt(lang, 'inboxDictationLang')}
            className="h-11 rounded-full bg-white border border-sand-dark text-harbor text-sm font-semibold px-2"
          >
            {dictationLangs.map((o) => (
              <option key={o.code} value={o.code}>{o.label}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => picker.current?.click()}
            className="h-11 px-3 rounded-full inline-flex items-center gap-1.5 text-sm font-semibold bg-white border border-sand-dark text-harbor"
          >
            <Icon name="clip" size={20} /> {mt(lang, 'inboxAttach')}
          </button>
        </div>
      </div>
      <input
        ref={picker}
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp,.docx,.txt"
        className="hidden"
        onChange={(e) => pickFile(e.target.files?.[0])}
      />
      {listening && <p className="text-base font-semibold text-red-700" role="status">{mt(lang, 'inboxListening')}</p>}
      {dictationNote && <p className="text-sm text-ink/70">{dictationNote}</p>}
      {file && (
        <p className="text-sm text-ink/80 flex items-center gap-2">
          <Icon name="file" size={18} /> {mt(lang, 'inboxFileAttached', { name: file.name })}
          <button type="button" className="text-harbor underline" onClick={() => setFile(null)}>{mt(lang, 'inboxRemoveFile')}</button>
        </p>
      )}
      <ErrorBox message={error} />
      <button
        type="button"
        className="btn-primary text-xl w-full min-h-[60px]"
        disabled={!text.trim() && !file}
        onClick={() => {
          recognizer.current?.stop();
          read([]);
        }}
      >
        {mt(lang, 'inboxSend')}
      </button>
    </div>
  );
}
