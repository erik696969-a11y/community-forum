'use client';

// „Pridať“: jedno miesto pre všetko, čo board zapisuje.
// Hore „Schránka“ (InboxBox): text, diktát, e-mail alebo súbor → AI návrh → „Áno, uložiť“.
// Súbor so zmluvou, faktúrou alebo zápisnicou otvorí správny formulár, predvyplnený.
// Pod ňou ručné pridávanie do jednotlivých kategórií (bez zmeny).
// Nič sa neuloží bez potvrdenia členom boardu (princíp MIA).

import { mt } from '../../../lib/memoriaI18n';
import Icon from './MemoriaIcons';
import InboxBox from './InboxBox';

const MANUAL = [
  { key: 'task', tab: 'tasks', icon: 'tasks', tint: 'bg-sea/15' },
  { key: 'decision', tab: 'decisions', icon: 'decision', tint: 'bg-sea/15' },
  { key: 'meeting', tab: 'meetings', icon: 'meeting', tint: 'bg-sea/15' },
  { key: 'invoice', tab: 'invoices', icon: 'invoice', tint: 'bg-ochre/15' },
  { key: 'contract', tab: 'contracts', icon: 'contract', tint: 'bg-ochre/15' },
  { key: 'supplier', tab: 'suppliers', icon: 'building', tint: 'bg-ochre/15' },
];

export default function AddPanel({ lang, onStart, onOpenTab }) {
  return (
    <div className="space-y-6">
      <InboxBox lang={lang} onStart={onStart} onOpenTab={onOpenTab} />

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
