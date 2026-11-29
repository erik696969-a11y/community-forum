'use client';

// „Pridať“: jedno miesto pre všetko, čo board zapisuje.
// Fotka alebo PDF → AI rozpozná druh dokumentu → otvorí sa správny formulár, predvyplnený.
// Nič sa neuloží bez potvrdenia členom boardu (princíp MIA).

import { useRef, useState } from 'react';
import { mt, AI_READ_MAX_BYTES } from '../../../lib/memoriaI18n';
import { ErrorBox } from './MemoriaUi';
import Icon from './MemoriaIcons';
import { uploadToInbox, classifyUploadedDocument, readUploadedDocument } from './DocumentReader';

const MANUAL = [
  { key: 'task', tab: 'tasks', icon: 'tasks', tint: 'bg-sea/15' },
  { key: 'decision', tab: 'decisions', icon: 'decision', tint: 'bg-sea/15' },
  { key: 'meeting', tab: 'meetings', icon: 'meeting', tint: 'bg-sea/15' },
  { key: 'invoice', tab: 'invoices', icon: 'invoice', tint: 'bg-ochre/15' },
  { key: 'contract', tab: 'contracts', icon: 'contract', tint: 'bg-ochre/15' },
  { key: 'supplier', tab: 'suppliers', icon: 'building', tint: 'bg-ochre/15' },
];

export default function AddPanel({ lang, onStart, onOpenTab }) {
  const camera = useRef(null);
  const picker = useRef(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // 'quote' | 'other'

  async function handle(file) {
    if (!file) return;
    setError('');
    setResult(null);
    if (file.size > AI_READ_MAX_BYTES) return setError(mt(lang, 'fileTooLargeMb', { mb: 10 }));
    if (!/\.(pdf|png|jpe?g|webp)$/i.test(file.name) && !/^image\/(jpeg|png|webp)$/.test(file.type)) {
      return setError(mt(lang, 'importUnsupported'));
    }
    try {
      setBusy(mt(lang, 'uploading'));
      const path = await uploadToInbox(file);
      setBusy(mt(lang, 'addRecognising'));
      const type = await classifyUploadedDocument({ path, lang });
      if (type === 'contract' || type === 'invoice') {
        setBusy(mt(lang, 'addReading', { kind: mt(lang, `addKind_${type}`) }));
        const read = await readUploadedDocument({ kind: type, path, file, lang });
        onStart(type === 'contract' ? 'contracts' : 'invoices', { kind: 'read', read });
        return;
      }
      if (type === 'minutes') {
        onStart('meetings', { kind: 'minutes', file: { path, name: file.name } });
        return;
      }
      setResult(type === 'quote' ? 'quote' : 'other');
    } catch (e) {
      setError(mt(lang, 'saveError', { error: e.message }));
    } finally {
      setBusy('');
      if (camera.current) camera.current.value = '';
      if (picker.current) picker.current.value = '';
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-3xl text-harbor">{mt(lang, 'addTitle')}</h2>
        <p className="text-sm text-ink/60 mt-1">{mt(lang, 'addIntro')}</p>
      </div>

      <div className="rounded-2xl border-2 border-dashed border-ochre bg-ochre/5 p-5 space-y-4">
        <div className="flex gap-3 items-start">
          <span className="w-11 h-11 rounded-xl bg-ochre text-white flex items-center justify-center flex-shrink-0">
            <Icon name="spark" />
          </span>
          <div>
            <p className="font-bold text-ink">{mt(lang, 'addAiTitle')}</p>
            <p className="text-sm text-ink/60 mt-0.5">{mt(lang, 'addAiText')}</p>
          </div>
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handle(e.target.files?.[0])} />
        <input ref={picker} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handle(e.target.files?.[0])} />
        {busy ? (
          <p className="text-sm font-semibold text-harbor min-h-[52px] flex items-center gap-2" role="status">
            <span className="w-4 h-4 rounded-full border-2 border-harbor border-t-transparent animate-spin" /> {busy}
          </p>
        ) : (
          <div className="flex gap-2">
            <button type="button" className="btn-primary flex-1 min-h-[52px] inline-flex items-center justify-center gap-2 whitespace-nowrap" onClick={() => camera.current?.click()}>
              <Icon name="camera" size={20} /> {mt(lang, 'addCamera')}
            </button>
            <button type="button" className="btn-secondary flex-1 min-h-[52px] inline-flex items-center justify-center gap-2 whitespace-nowrap" onClick={() => picker.current?.click()}>
              <Icon name="file" size={20} /> {mt(lang, 'addChooseFile')}
            </button>
          </div>
        )}
        <ErrorBox message={error} />
        {result === 'quote' && (
          <div className="rounded-md bg-white border border-sand-dark px-3 py-2 text-sm space-y-2">
            <p>{mt(lang, 'addIsQuote')}</p>
            <button type="button" className="btn-secondary text-sm" onClick={() => onOpenTab('tenders')}>{mt(lang, 'addOpenTenders')}</button>
          </div>
        )}
        {result === 'other' && <p className="rounded-md bg-white border border-sand-dark px-3 py-2 text-sm">{mt(lang, 'addIsOther')}</p>}
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-ink/60 mb-2">{mt(lang, 'addByHand')}</p>
        <div className="grid grid-cols-3 gap-2">
          {MANUAL.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => onStart(m.tab, { kind: 'new' })}
              className="card h-24 flex flex-col items-center justify-center gap-2 text-sm font-semibold text-ink hover:border-ochre"
            >
              <span className={`w-10 h-10 rounded-xl ${m.tint} text-harbor flex items-center justify-center`}>
                <Icon name={m.icon} size={22} />
              </span>
              {mt(lang, `addTile_${m.key}`)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
