'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useProfile } from '../../../../lib/useProfile';
import { useLanguage } from '../../../../lib/useLanguage';
import { supabase } from '../../../../lib/supabaseClient';
import { t } from '../../../../lib/i18n';
import Header from '../../../components/Header';

export default function NewMessagePage() {
  return (
    <Suspense fallback={null}>
      <NewMessageForm />
    </Suspense>
  );
}

// Upozorní príjemcu e-mailom (bez obsahu správy). Chyba e-mailu nesmie zablokovať odoslanie.
async function notifyRecipients(body) {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    await fetch('/api/notify-message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify(body),
    });
  } catch {
    // e-mail je len doplnok
  }
}

function errorText(lang, error) {
  const msg = String(error?.message || error || '');
  if (msg.includes('daily_message_limit') || msg.includes('daily_apartment_limit')) return t(lang, 'msgDailyLimit');
  if (msg.includes('row-level security')) return t(lang, 'msgBlockedByRecipient');
  return t(lang, 'msgSendError').replace('{error}', msg);
}

function normalizeName(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

function NewMessageForm() {
  const { loading, session, profile } = useProfile();
  const [lang, setLang] = useLanguage(profile);
  const router = useRouter();
  const searchParams = useSearchParams();

  const directToId = searchParams.get('to');
  const directToName = searchParams.get('name');

  // board | person | apartment
  const [mode, setMode] = useState(searchParams.get('mode') || 'board');
  const [boardMembers, setBoardMembers] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [recipientId, setRecipientId] = useState('all');
  const [personQuery, setPersonQuery] = useState('');
  const [person, setPerson] = useState(null);
  const [apartment, setApartment] = useState('');
  const [subject, setSubject] = useState(searchParams.get('subject') || '');
  const [content, setContent] = useState(searchParams.get('body') || '');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(null); // null | { text }
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (loading) return;
    if (!session) router.replace('/login');
  }, [loading, session, router]);

  useEffect(() => {
    if (directToId) {
      setRecipientId(directToId);
      return;
    }
    async function loadLists() {
      const [b, d] = await Promise.all([supabase.rpc('get_board_members'), supabase.rpc('get_directory_members')]);
      setBoardMembers(b.data || []);
      setDirectory((d.data || []).filter((m) => m.id !== session?.user?.id));
    }
    if (profile?.status === 'approved') loadLists();
  }, [profile, directToId, session]);

  const matches = useMemo(() => {
    const q = normalizeName(personQuery).trim();
    if (!q) return [];
    return directory.filter((m) => normalizeName(m.full_name).includes(q)).slice(0, 8);
  }, [personQuery, directory]);

  async function sendToUser(toId) {
    const { data, error: err } = await supabase
      .from('messages')
      .insert({ sender_id: session.user.id, recipient_id: toId, subject, content })
      .select('id')
      .single();
    if (err) throw err;
    if (toId && data?.id) await notifyRecipients({ messageId: data.id });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      if (directToId) {
        await sendToUser(directToId);
        setSent({ text: t(lang, 'messageSent') });
      } else if (mode === 'person') {
        if (!person) {
          setError(t(lang, 'msgChoosePerson'));
          return;
        }
        await sendToUser(person.id);
        setSent({ text: t(lang, 'messageSent') });
      } else if (mode === 'apartment') {
        const apt = apartment.trim();
        const { data: count, error: err } = await supabase.rpc('send_apartment_message', {
          p_apartment: apt,
          p_subject: subject,
          p_content: content,
        });
        if (err) throw err;
        if (count === -1) {
          setInfo(t(lang, 'msgApartmentOwn'));
          return;
        }
        if (!count) {
          setInfo(t(lang, 'msgApartmentNobody'));
          return;
        }
        // Posledný záznam v odoslaných = práve táto správa; e-mail pošle server podľa nej.
        const { data: last } = await supabase
          .from('message_outbox')
          .select('id')
          .order('created_at', { ascending: false })
          .limit(1)
          .single();
        if (last?.id) await notifyRecipients({ outboxId: last.id });
        setSent({ text: t(lang, 'msgApartmentSent').replace('{apt}', apt) });
      } else {
        await sendToUser(recipientId === 'all' ? null : recipientId);
        setSent({ text: t(lang, 'messageSent') });
      }
    } catch (err) {
      setError(errorText(lang, err));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading || !profile) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-harbor">{t(lang, 'loading')}</p>
      </main>
    );
  }

  if (sent) {
    return (
      <main className="min-h-screen">
        <Header profile={profile} lang={lang} onLanguageChange={setLang} />
        <div className="max-w-2xl mx-auto px-4 py-8">
          <div className="card p-8 text-center">
            <p className="font-display text-xl text-harbor mb-4">{sent.text}</p>
            <a href="/dashboard/messages" className="btn-primary inline-block">{t(lang, 'inbox')}</a>
          </div>
        </div>
      </main>
    );
  }

  const modes = [
    { key: 'board', label: t(lang, 'msgToBoard') },
    { key: 'person', label: t(lang, 'msgToPerson') },
    { key: 'apartment', label: t(lang, 'msgToApartment') },
  ];

  return (
    <main className="min-h-screen">
      <Header profile={profile} lang={lang} onLanguageChange={setLang} />
      <div className="max-w-2xl mx-auto px-4 py-8">
        <Link href="/dashboard/messages" className="text-sm text-harbor/70 hover:text-harbor block mb-3">
          {t(lang, 'backToDashboard')}
        </Link>
        <h1 className="font-display text-2xl text-harbor mb-6">
          {directToId ? t(lang, 'replyPrivately') : t(lang, 'newMessage')}
        </h1>

        <form onSubmit={handleSubmit} className="card p-6 space-y-4">
          {directToId ? (
            <div>
              <label className="block text-sm font-semibold text-harbor mb-1">{t(lang, 'recipient')}</label>
              <p className="input-field bg-sand/50">{directToName || '—'}</p>
            </div>
          ) : (
            <>
              <div>
                <label className="block text-sm font-semibold text-harbor mb-1">{t(lang, 'recipient')}</label>
                <div role="tablist" className="flex flex-wrap bg-sand-dark rounded-xl p-1 gap-1">
                  {modes.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      role="tab"
                      aria-selected={mode === m.key}
                      onClick={() => {
                        setMode(m.key);
                        setError('');
                        setInfo('');
                      }}
                      className={`flex-1 min-h-[40px] rounded-lg text-sm px-2 ${
                        mode === m.key ? 'bg-white text-harbor font-bold shadow-sm' : 'text-ink/70 font-medium'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {mode === 'board' && (
                <select value={recipientId} onChange={(e) => setRecipientId(e.target.value)} className="input-field">
                  <option value="all">{t(lang, 'allBoardMembers')}</option>
                  {boardMembers.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </select>
              )}

              {mode === 'person' && (
                <div>
                  {person ? (
                    <div className="input-field bg-sand/50 flex items-center justify-between gap-2">
                      <span className="font-semibold text-harbor">{person.full_name}</span>
                      <button type="button" className="text-sm text-harbor hover:underline" onClick={() => setPerson(null)}>
                        ✕
                      </button>
                    </div>
                  ) : (
                    <>
                      <input
                        type="text"
                        value={personQuery}
                        onChange={(e) => setPersonQuery(e.target.value)}
                        className="input-field"
                        placeholder={t(lang, 'msgSearchPerson')}
                        autoComplete="off"
                      />
                      {matches.length > 0 && (
                        <ul className="mt-1 border border-sand-dark rounded-lg bg-white divide-y divide-sand">
                          {matches.map((m) => (
                            <li key={m.id}>
                              <button
                                type="button"
                                className="w-full text-left px-3 py-2 min-h-[44px] hover:bg-sand/50"
                                onClick={() => {
                                  setPerson(m);
                                  setPersonQuery('');
                                }}
                              >
                                {m.full_name}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {personQuery.trim() && matches.length === 0 && (
                        <p className="text-sm text-ink/60 mt-1">{t(lang, 'msgNoPersonFound')}</p>
                      )}
                    </>
                  )}
                  <p className="text-xs text-ink/50 mt-1">{t(lang, 'msgPersonHint')}</p>
                </div>
              )}

              {mode === 'apartment' && (
                <div>
                  <label className="block text-sm font-semibold text-harbor mb-1">{t(lang, 'msgApartmentLabel')}</label>
                  <input
                    type="text"
                    required
                    value={apartment}
                    onChange={(e) => setApartment(e.target.value)}
                    className="input-field"
                    placeholder={t(lang, 'msgApartmentPlaceholder')}
                    autoComplete="off"
                  />
                  <p className="text-xs text-ink/50 mt-1">{t(lang, 'msgApartmentHint')}</p>
                </div>
              )}
            </>
          )}

          <div>
            <label className="block text-sm font-semibold text-harbor mb-1">{t(lang, 'subjectLabel')}</label>
            <input
              type="text"
              value={subject}
              maxLength={200}
              onChange={(e) => setSubject(e.target.value)}
              className="input-field"
              placeholder={t(lang, 'subjectPlaceholder')}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-harbor mb-1">{t(lang, 'messageContent')}</label>
            <textarea
              required
              rows={8}
              maxLength={5000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="input-field"
              placeholder={t(lang, 'messagePlaceholder')}
            />
          </div>

          {error && <p className="text-sm text-red-700 bg-red-50 rounded-md px-3 py-2">{error}</p>}
          {info && <p className="text-sm text-ink bg-ochre/10 border border-ochre/40 rounded-md px-3 py-2">{info}</p>}

          <button type="submit" disabled={submitting} className="btn-primary w-full">
            {submitting ? t(lang, 'sending') : t(lang, 'sendMessage')}
          </button>
        </form>
      </div>
    </main>
  );
}
