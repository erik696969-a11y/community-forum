'use client';

// „Všetko“: všetky časti Memorie ako dlaždice so stavom (na telefóne pod „Viac“).
// Iba počty zo záznamov; nič neodporúča.

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../../lib/supabaseClient';
import { formatDate } from '../../../lib/formatDate';
import { mt, todayIso, addDaysIso } from '../../../lib/memoriaI18n';
import { normalize } from '../../../lib/memoriaHelp';
import Icon from './MemoriaIcons';

const OPEN_CASE_STATUSES = ['open', 'in_progress', 'waiting'];

const ADMIN = [
  { key: 'mandates', label: 'tabMandates', icon: 'people' },
  { key: 'activity', label: 'tabActivity', icon: 'activity' },
  { key: 'usage', label: 'tabUsage', icon: 'chart' },
  { key: 'export', label: 'tabExport', icon: 'download' },
];

export default function MorePanel({ lang, refreshKey, onOpenTab, onOpenHelp, onAsk }) {
  const [c, setC] = useState(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const today = todayIso();
      const year = today.slice(0, 4);
      const head = { count: 'exact', head: true };
      const [dec, meet, cases, sup, con, conEnd, inv, ten] = await Promise.all([
        supabase.from('memoria_decisions').select('id', head),
        supabase.from('memoria_meetings').select('meeting_on').eq('status', 'planned').gte('meeting_on', today).order('meeting_on', { ascending: true }).limit(1),
        supabase.from('memoria_cases').select('id', head).in('status', OPEN_CASE_STATUSES),
        supabase.from('memoria_suppliers').select('id', head).eq('status', 'active'),
        supabase.from('memoria_contracts').select('id', head).eq('status', 'active'),
        supabase.from('memoria_contracts').select('id', head).eq('status', 'active').not('ends_on', 'is', null).lte('ends_on', addDaysIso(today, 90)),
        supabase.from('memoria_invoices').select('id', head).gte('invoice_date', `${year}-01-01`),
        supabase.from('memoria_tenders').select('id', head).eq('status', 'collecting'),
      ]);
      if (!active) return;
      setC({
        year,
        decisions: dec.count ?? null,
        nextMeeting: meet.data?.[0]?.meeting_on || null,
        cases: cases.count ?? null,
        suppliers: sup.count ?? null,
        contracts: con.count ?? null,
        ending: conEnd.count ?? 0,
        invoices: inv.count ?? null,
        tenders: ten.count ?? null,
      });
    })();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const groups = useMemo(() => {
    const n = (v, key, vars = {}) => (v === null || v === undefined || !c ? '' : mt(lang, key, { n: v, ...vars }));
    return [
      {
        label: 'navGroupGovernance',
        tiles: [
          { key: 'decisions', label: 'tabDecisions', icon: 'decision', sub: n(c?.decisions, 'moreRecorded') },
          {
            key: 'meetings',
            label: 'tabMeetings',
            icon: 'meeting',
            sub: !c ? '' : c.nextMeeting ? mt(lang, 'moreNext', { date: formatDate(c.nextMeeting, lang) }) : mt(lang, 'moreNonePlanned'),
          },
          { key: 'calendar', label: 'tabCalendar', icon: 'calendar', sub: mt(lang, 'moreDeadlinesSub') },
          { key: 'cases', label: 'tabCases', icon: 'shield', sub: n(c?.cases, 'moreCasesOpen'), alert: c?.cases > 0 },
        ],
      },
      {
        label: 'navGroupMoney',
        tiles: [
          { key: 'suppliers', label: 'tabSuppliers', icon: 'building', sub: n(c?.suppliers, 'moreActive') },
          {
            key: 'contracts',
            label: 'tabContracts',
            icon: 'contract',
            sub: !c ? '' : c.ending ? mt(lang, 'moreEndingSoon', { n: c.ending }) : n(c.contracts, 'moreActive'),
            warn: c?.ending > 0,
          },
          { key: 'invoices', label: 'tabInvoices', icon: 'invoice', sub: n(c?.invoices, 'moreInYear', { year: c?.year }) },
          { key: 'tenders', label: 'tabTenders', icon: 'quotes', sub: n(c?.tenders, 'moreCollecting') },
          { key: 'budget', label: 'tabBudget', icon: 'budget', sub: mt(lang, 'moreBudgetSub') },
        ],
      },
      {
        label: 'navGroupReports',
        tiles: [
          { key: 'report', label: 'tabReport', icon: 'chart', sub: mt(lang, 'moreReportSub') },
          { key: 'boardreport', label: 'tabBoardReport', icon: 'report', sub: mt(lang, 'moreBoardReportSub') },
          { key: 'handover', label: 'tabHandover', icon: 'box', sub: mt(lang, 'moreHandoverSub') },
          { key: 'help', label: 'tabHelp', icon: 'help', sub: mt(lang, 'moreHelpSub') },
        ],
      },
    ];
  }, [c, lang]);

  const q = normalize(query);
  const match = (labelKey) => !q || normalize(mt(lang, labelKey)).includes(q);
  const shown = groups.map((g) => ({ ...g, tiles: g.tiles.filter((t) => match(t.label)) })).filter((g) => g.tiles.length);
  const shownAdmin = ADMIN.filter((a) => match(a.label));

  function open(key) {
    if (key === 'help') onOpenHelp(null);
    else onOpenTab(key);
  }

  return (
    <div className="space-y-4">
      <h2 className="font-display text-3xl text-harbor">{mt(lang, 'moreTitle')}</h2>
      <label className="flex items-center gap-2 h-11 px-3 bg-white border border-sand-dark rounded-xl">
        <Icon name="search" size={18} className="text-ink/50" />
        <input
          className="flex-1 bg-transparent outline-none text-sm"
          placeholder={mt(lang, 'moreSearch')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={mt(lang, 'moreSearch')}
        />
      </label>
      {query.trim() && (
        <button type="button" className="btn-secondary text-sm w-full text-left" onClick={() => onAsk(query.trim())}>
          💬 {mt(lang, 'moreAskAbout', { q: query.trim() })}
        </button>
      )}
      {query.trim() && shown.length === 0 && shownAdmin.length === 0 && <p className="text-sm text-ink/60">{mt(lang, 'moreNoScreen')}</p>}

      {shown.map((g) => (
        <div key={g.label}>
          <p className="text-xs font-semibold uppercase tracking-wider text-ink/60 mb-2">{mt(lang, g.label)}</p>
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-3">
            {g.tiles.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => open(t.key)}
                className="card p-3 min-h-[6rem] text-left flex flex-col gap-1.5 hover:border-ochre"
              >
                <Icon name={t.icon} className="text-harbor" />
                <span className="text-sm font-semibold leading-tight text-ink">{mt(lang, t.label)}</span>
                {t.sub && (
                  <span className={`text-[11px] leading-tight ${t.alert ? 'text-red-700' : t.warn ? 'text-ochre' : 'text-ink/60'}`}>{t.sub}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      ))}

      {shownAdmin.length > 0 && (
        <div className="card overflow-hidden">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink/60 px-4 pt-3 pb-2">{mt(lang, 'groupAdmin')}</p>
          {shownAdmin.map((a) => (
            <button
              key={a.key}
              type="button"
              onClick={() => open(a.key)}
              className="w-full flex items-center gap-3 px-4 min-h-[48px] border-t border-sand text-sm text-ink hover:bg-sand/50 text-left"
            >
              <Icon name={a.icon} size={20} className="text-harbor" />
              <span className="flex-1">{mt(lang, a.label)}</span>
              <Icon name="chevron" size={16} className="text-ink/40" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
