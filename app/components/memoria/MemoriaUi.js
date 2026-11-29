'use client';

import { useEffect, useState } from 'react';

// Drobné spoločné prvky pre obrazovky Memorie.

export function Field({ label, required, hint, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-sm font-semibold text-ink/80 mb-1">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-ink/50 mt-1">{hint}</span>}
    </label>
  );
}

const PILL_TONES = {
  neutral: 'bg-sand-dark text-ink/70',
  harbor: 'bg-harbor/10 text-harbor',
  ochre: 'bg-ochre/20 text-ink',
  green: 'bg-sea/20 text-ink',
  red: 'bg-red-100 text-red-700',
};

export function Pill({ tone = 'neutral', children }) {
  return (
    <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${PILL_TONES[tone] || PILL_TONES.neutral}`}>
      {children}
    </span>
  );
}

export function ErrorBox({ message }) {
  if (!message) return null;
  return <p className="text-sm text-red-700 bg-red-50 rounded-md px-3 py-2">{message}</p>;
}

export function DetailRow({ label, children }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <div>
      <p className="text-xs font-semibold text-ink/50 uppercase tracking-wide">{label}</p>
      <p className="text-sm text-ink whitespace-pre-wrap">{children}</p>
    </div>
  );
}

export function Stars({ value }) {
  const rounded = Math.round(value || 0);
  return (
    <span className="text-ochre" aria-label={`${value} / 5`}>
      {'★'.repeat(rounded)}
      <span className="text-ink/20">{'★'.repeat(5 - rounded)}</span>
    </span>
  );
}

// Značka pre ukážkové (vymyslené) záznamy — musí byť viditeľná vždy.
export function DemoPill({ show }) {
  if (!show) return null;
  return (
    <span
      className="inline-block text-[10px] font-bold tracking-wider px-1.5 py-0.5 rounded border border-dashed border-ochre text-ochre align-middle"
      title="DEMO"
    >
      DEMO
    </span>
  );
}

// Súhrnné číslo (dlaždica) v hlavičke panelu.
export function StatTile({ label, value, tone = 'neutral', active, onClick }) {
  const tones = {
    neutral: 'text-harbor',
    red: 'text-red-700',
    ochre: 'text-ochre',
    green: 'text-sea',
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      onClick={onClick}
      className={`card px-3 py-2 text-left ${onClick ? 'hover:border-ochre cursor-pointer' : ''} ${active ? 'ring-2 ring-ochre' : ''}`}
    >
      <p className={`text-2xl font-display ${tones[tone] || tones.neutral}`}>{value}</p>
      <p className="text-xs text-ink/60">{label}</p>
    </Tag>
  );
}

// Veľká dlaždica na úvodnej obrazovke: číslo, názov a jeden riadok kontextu.
export function KpiTile({ value, label, sub, tone = 'neutral', onClick }) {
  const tones = { neutral: 'text-harbor', red: 'text-red-700', ochre: 'text-ochre', green: 'text-sea' };
  return (
    <button
      type="button"
      onClick={onClick}
      className="card p-4 text-left flex flex-col gap-1 min-h-[6.5rem] hover:border-ochre cursor-pointer"
    >
      <span className={`font-display text-3xl leading-none ${tones[tone] || tones.neutral}`}>{value}</span>
      <span className="text-sm font-semibold text-ink">{label}</span>
      {sub && <span className="text-xs text-ink/60">{sub}</span>}
    </button>
  );
}

// Je obrazovka úzka ako telefón? (rovnaká hranica ako Tailwind „sm“ = 640 px)
export function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setPhone(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    return () => mq.removeEventListener?.('change', update);
  }, []);
  return phone;
}

// Stiahne práve zobrazený (vyfiltrovaný) zoznam ako Excel.
export function ExportListButton({ label, hint, count, onExport }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary text-sm whitespace-nowrap"
      title={hint}
      disabled={busy || count === 0}
      onClick={async () => {
        setBusy(true);
        try {
          await onExport();
        } finally {
          setBusy(false);
        }
      }}
    >
      {label}
    </button>
  );
}
