'use client';

// Memoria — board-only modul „elektronický mozog komunity“ (Fáza 1a).
// Údaje chráni databáza (RLS: is_approved_board_member()); presmerovanie
// nižšie je len pohodlie pre používateľa, nie bezpečnostná vrstva.

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useProfile } from '../../../lib/useProfile';
import { useLanguage } from '../../../lib/useLanguage';
import { t } from '../../../lib/i18n';
import { mt } from '../../../lib/memoriaI18n';
import Header from '../../components/Header';
import DecisionsPanel from '../../components/memoria/DecisionsPanel';
import SuppliersPanel from '../../components/memoria/SuppliersPanel';
import ActivityFeed from '../../components/memoria/ActivityFeed';
import ContractsPanel from '../../components/memoria/ContractsPanel';
import TendersPanel from '../../components/memoria/TendersPanel';
import InvoicesPanel from '../../components/memoria/InvoicesPanel';
import ReportPanel from '../../components/memoria/ReportPanel';
import TasksPanel from '../../components/memoria/TasksPanel';
import CalendarPanel from '../../components/memoria/CalendarPanel';
import MeetingsPanel from '../../components/memoria/MeetingsPanel';
import HomePanel from '../../components/memoria/HomePanel';
import HandoverPanel from '../../components/memoria/HandoverPanel';
import AskPanel from '../../components/memoria/AskPanel';
import MandatesPanel from '../../components/memoria/MandatesPanel';
import ExportPanel from '../../components/memoria/ExportPanel';
import BudgetPanel from '../../components/memoria/BudgetPanel';
import CasesPanel from '../../components/memoria/CasesPanel';
import HelpPanel from '../../components/memoria/HelpPanel';
import UsagePanel from '../../components/memoria/UsagePanel';
import BoardReportPanel from '../../components/memoria/BoardReportPanel';
import AddPanel from '../../components/memoria/AddPanel';
import MorePanel from '../../components/memoria/MorePanel';
import Icon from '../../components/memoria/MemoriaIcons';
import { useUsageTracking } from '../../../lib/memoriaUsage';
import { HELP_IDS, MEMORIA_TABS } from '../../../lib/memoriaHelp';
import { supabase } from '../../../lib/supabaseClient';

// Hlavná navigácia, rovnaká na telefóne (spodná lišta) aj na počítači (lišta hore).
// Ostatné časti Memorie sú pod „Viac“ ako dlaždice.
const BOTTOM_NAV = [
  { key: 'home', label: 'navToday', icon: 'home' },
  { key: 'tasks', label: 'navTasks', icon: 'tasks' },
  { key: 'add', label: 'navAdd', icon: 'plus' },
  { key: 'ask', label: 'navAsk', icon: 'ask' },
  { key: 'more', label: 'navMore', icon: 'grid' },
];
const NAV_KEYS = BOTTOM_NAV.map((n) => n.key);

export default function MemoriaPage() {
  const { loading, session, profile } = useProfile();
  const [lang, setLang] = useLanguage(profile);
  const router = useRouter();
  const [tab, setTab] = useState('home');
  const [refreshKey, setRefreshKey] = useState(0);
  const [hasDemo, setHasDemo] = useState(false);
  const [helpId, setHelpId] = useState(null);
  const [askSeed, setAskSeed] = useState(null);
  // Požiadavka z „Pridať“: otvoriť formulár v karte, prípadne s údajmi prečítanými AI.
  const [start, setStart] = useState(null);

  // Priamy odkaz: /admin/memoria#tenders alebo #help/quotes-find (napr. z PDF návodu).
  useEffect(() => {
    const [h, id] = window.location.hash.replace(/^#/, '').split('/');
    if (h === 'help') {
      setTab('help');
      if (HELP_IDS.includes(id)) setHelpId(id);
    } else if (MEMORIA_TABS.includes(h)) {
      setTab(h);
    }
  }, []);

  function openTab(key) {
    setTab(key);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function startIn(tabKey, payload) {
    setStart({ tab: tabKey, ...payload, at: Date.now() });
    openTab(tabKey);
  }
  function openHelp(id) {
    setHelpId(id);
    setTab('help');
  }
  function askQuestion(q) {
    setAskSeed({ q, at: Date.now() });
    setTab('ask');
  }

  // Požiadavka z „Pridať“ platí len pre kartu, do ktorej sme práve prešli.
  useEffect(() => {
    if (start && start.tab !== tab) setStart(null);
  }, [tab, start]);

  const isBoard = profile?.role === 'board' && profile?.status === 'approved';
  useUsageTracking(tab, isBoard);

  // Upozornenie, že v Memorii sú ukážkové dáta (DEMO).
  useEffect(() => {
    if (!isBoard) return;
    (async () => {
      const [a, b, c] = await Promise.all([
        supabase.from('memoria_tasks').select('id').eq('is_demo', true).limit(1),
        supabase.from('memoria_suppliers').select('id').eq('is_demo', true).limit(1),
        supabase.from('memoria_decisions').select('id').eq('is_demo', true).limit(1),
      ]);
      setHasDemo([a, b, c].some((r) => (r.data || []).length > 0));
    })();
  }, [isBoard, refreshKey]);

  useEffect(() => {
    if (loading) return;
    if (!session) {
      router.replace('/login?next=/admin/memoria');
      return;
    }
    if (profile && (profile.role !== 'board' || profile.status !== 'approved')) {
      router.replace('/dashboard');
    }
  }, [loading, session, profile, router]);

  if (loading || !profile || profile.role !== 'board' || profile.status !== 'approved') {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-harbor">{t(lang, 'loading')}</p>
      </main>
    );
  }

  const bump = () => setRefreshKey((k) => k + 1);
  const startFor = (key) => (start && start.tab === key ? start : null);
  const activeNav = NAV_KEYS.includes(tab) ? tab : 'more';

  return (
    <main className="min-h-screen pb-28 sm:pb-0 print:pb-0">
      <div className="print:hidden hidden sm:block">
        <Header profile={profile} lang={lang} onLanguageChange={setLang} />
      </div>
      <div className="max-w-4xl mx-auto px-4 pt-3 pb-8 sm:py-8 print:py-0">
        <div className="sm:hidden print:hidden">
          <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm text-harbor/70 hover:text-harbor min-h-[36px]">
            <Icon name="back" size={16} /> {t(lang, 'appName')}
          </Link>
        </div>
        <div className="print:hidden hidden sm:block">
          <Link href="/admin" className="text-sm text-harbor/70 hover:text-harbor">← {t(lang, 'managementTitle')}</Link>
        </div>
        <div className="flex items-start justify-between gap-3 mt-2">
          <h1 className={`font-display text-2xl text-harbor flex items-center gap-2 ${tab === 'meetings' || tab === 'handover' || tab === 'help' || tab === 'boardreport' ? 'print:hidden' : ''}`}><img src="/memoria-icon.png" alt="" className="h-9 w-9 rounded-[22%]" />{mt(lang, 'memoriaTitle')}</h1>
          <div className="flex items-center gap-2 print:hidden">
            {tab !== 'help' && (
              <button type="button" onClick={() => openHelp(null)} className="btn-secondary text-sm whitespace-nowrap">{mt(lang, 'helpButton')}</button>
            )}
          </div>
        </div>
        <p className="text-sm text-ink/60 mt-1 mb-6 print:hidden hidden sm:block">{mt(lang, 'memoriaSubtitle')}</p>

        {hasDemo && (
          <p className="text-xs text-ochre border border-dashed border-ochre rounded-md px-3 py-2 mb-4 print:hidden">
            DEMO · {mt(lang, 'demoNotice')}
          </p>
        )}

        <nav aria-label={mt(lang, 'memoriaTitle')} className="border-b border-sand-dark mb-6 print:hidden hidden sm:flex items-end gap-1">
          {BOTTOM_NAV.map((n) =>
            n.key === 'add' ? (
              <button
                key={n.key}
                type="button"
                onClick={() => openTab('add')}
                className={`mx-2 mb-2 px-4 py-2 rounded-full text-sm font-semibold text-white inline-flex items-center gap-1.5 ${tab === 'add' ? 'bg-harbor-dark' : 'bg-ochre hover:bg-ochre-light'}`}
              >
                <Icon name="plus" size={18} strokeWidth={2.4} /> {mt(lang, n.label)}
              </button>
            ) : (
              <button
                key={n.key}
                type="button"
                onClick={() => {
                  if (n.key === 'ask') setAskSeed(null);
                  openTab(n.key);
                }}
                aria-current={activeNav === n.key ? 'page' : undefined}
                className={`px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 -mb-px inline-flex items-center gap-2 ${
                  activeNav === n.key ? 'border-ochre text-harbor' : 'border-transparent text-ink/60 hover:text-harbor'
                }`}
              >
                <Icon name={n.icon} size={20} /> {mt(lang, n.label)}
              </button>
            )
          )}
        </nav>

        {!NAV_KEYS.includes(tab) && (
          <button type="button" onClick={() => openTab('more')} className="print:hidden mb-3 -ml-1 flex items-center gap-1 text-sm font-semibold text-harbor min-h-[44px]">
            <Icon name="back" size={18} /> {mt(lang, 'backToMore')}
          </button>
        )}

        {tab === 'add' && <AddPanel lang={lang} onStart={startIn} onOpenTab={openTab} />}
        {tab === 'more' && <MorePanel lang={lang} refreshKey={refreshKey} onOpenTab={openTab} onOpenHelp={openHelp} onAsk={askQuestion} />}
        {tab === 'home' && <HomePanel lang={lang} profile={profile} refreshKey={refreshKey} onOpenTab={openTab} />}
        {tab === 'ask' && <AskPanel lang={lang} onOpenTab={openTab} onOpenHelp={openHelp} seed={askSeed} />}
        {tab === 'help' && <HelpPanel lang={lang} onOpenTab={openTab} onAsk={askQuestion} articleId={helpId} onArticleChange={setHelpId} />}
        {tab === 'handover' && <HandoverPanel lang={lang} profile={profile} />}
        {tab === 'tasks' && <TasksPanel lang={lang} start={startFor('tasks')} profile={profile} onChanged={bump} />}
        {tab === 'calendar' && <CalendarPanel lang={lang} onChanged={bump} onOpenTab={openTab} />}
        {tab === 'meetings' && <MeetingsPanel lang={lang} start={startFor('meetings')} onChanged={bump} />}
        {tab === 'decisions' && <DecisionsPanel lang={lang} start={startFor('decisions')} onChanged={bump} />}
        {tab === 'suppliers' && <SuppliersPanel lang={lang} start={startFor('suppliers')} onChanged={bump} />}
        {tab === 'contracts' && <ContractsPanel lang={lang} start={startFor('contracts')} onChanged={bump} />}
        {tab === 'tenders' && <TendersPanel lang={lang} onChanged={bump} />}
        {tab === 'invoices' && <InvoicesPanel lang={lang} start={startFor('invoices')} onChanged={bump} />}
        {tab === 'report' && <ReportPanel lang={lang} />}
        {tab === 'activity' && <ActivityFeed lang={lang} refreshKey={refreshKey} />}
        {tab === 'usage' && <UsagePanel lang={lang} />}
        {tab === 'boardreport' && <BoardReportPanel lang={lang} />}
        {tab === 'mandates' && <MandatesPanel lang={lang} profile={profile} onChanged={bump} />}
        {tab === 'export' && <ExportPanel lang={lang} profile={profile} />}
        {tab === 'budget' && <BudgetPanel lang={lang} onChanged={bump} />}
        {tab === 'cases' && <CasesPanel lang={lang} start={startFor('cases')} onChanged={bump} />}
      </div>

      <nav
        aria-label={mt(lang, 'memoriaTitle')}
        className="sm:hidden print:hidden fixed inset-x-0 bottom-0 z-40 bg-white border-t border-sand-dark"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex items-start justify-around h-[68px] pt-1.5">
          {BOTTOM_NAV.map((n) =>
            n.key === 'add' ? (
              <button
                key={n.key}
                type="button"
                aria-label={mt(lang, n.label)}
                onClick={() => openTab('add')}
                className={`-mt-6 w-14 h-14 rounded-full flex items-center justify-center text-white shadow-lg ${tab === 'add' ? 'bg-harbor-dark' : 'bg-ochre'}`}
              >
                <Icon name="plus" size={26} strokeWidth={2.4} />
              </button>
            ) : (
              <button
                key={n.key}
                type="button"
                onClick={() => {
                  if (n.key === 'ask') setAskSeed(null);
                  openTab(n.key);
                }}
                aria-current={activeNav === n.key ? 'page' : undefined}
                className={`w-16 min-h-[48px] flex flex-col items-center gap-0.5 text-[11px] ${activeNav === n.key ? 'text-harbor font-bold' : 'text-ink/60 font-medium'}`}
              >
                <Icon name={n.icon} size={24} />
                {mt(lang, n.label)}
              </button>
            )
          )}
        </div>
      </nav>
    </main>
  );
}
