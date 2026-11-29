'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useProfile } from '../../../lib/useProfile';
import { useLanguage } from '../../../lib/useLanguage';
import { supabase } from '../../../lib/supabaseClient';
import { t } from '../../../lib/i18n';
import { formatDate, formatTime } from '../../../lib/formatDate';
import { fetchAuthorProfiles } from '../../../lib/authorProfiles';
import Header from '../../components/Header';

export default function MessagesPage() {
  const { loading, session, profile } = useProfile();
  const [lang, setLang] = useLanguage(profile);
  const router = useRouter();

  const [messages, setMessages] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [tab, setTab] = useState('inbox'); // inbox | sent
  const [blocked, setBlocked] = useState(new Set());
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (loading) return;
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!profile || profile.status !== 'approved') {
      router.replace('/pending');
    }
  }, [loading, session, profile, router]);

  const isBoard = profile?.role === 'board';

  async function loadMessages() {
    setLoadingData(true);

    let query = supabase
      .from('messages')
      .select('*')
      .order('created_at', { ascending: false });

    if (tab === 'sent') {
      query = query.eq('sender_id', session.user.id);
    } else if (isBoard) {
      // Board members also see broadcasts addressed to "the whole board"
      query = query.or(`recipient_id.eq.${session.user.id},recipient_id.is.null`);
    } else {
      query = query.eq('recipient_id', session.user.id);
    }

    const { data } = await query;
    const rows = data || [];

    // Display names no longer come from an embedded "profiles" join
    // (that required broad direct SELECT permission on profiles, which
    // Phase 2 removes for normal owners). Instead, fetch the small set of
    // sender/recipient profiles through the existing, already-safe
    // get_author_profiles(uuid[]) RPC and attach them client-side - same
    // approach already used for Forum/Groups author display.
    const ids = [...new Set(rows.flatMap((m) => [m.sender_id, m.recipient_id]).filter(Boolean))];
    const profileMap = await fetchAuthorProfiles(ids);
    const withProfiles = rows.map((m) => ({
      ...m,
      sender: profileMap.get(m.sender_id) || null,
      recipient: m.recipient_id ? profileMap.get(m.recipient_id) || null : null,
    }));

    // Správy pre apartmán: odosielateľ vidí len svoju kópiu (bez toho, kto ju dostal).
    let outbox = [];
    if (tab === 'sent') {
      const { data: ob } = await supabase.from('message_outbox').select('*').order('created_at', { ascending: false });
      outbox = (ob || []).map((o) => ({ ...o, isOutbox: true }));
    } else {
      const { data: bl } = await supabase.from('message_blocks').select('blocked_id');
      setBlocked(new Set((bl || []).map((b) => b.blocked_id)));
    }

    setMessages([...withProfiles, ...outbox].sort((a, b) => (a.created_at < b.created_at ? 1 : -1)));
    setLoadingData(false);
  }

  async function handleBlock(m) {
    if (!window.confirm(t(lang, 'msgBlockConfirm').replace('{name}', m.sender?.full_name || '?'))) return;
    await supabase.from('message_blocks').insert({ blocker_id: session.user.id, blocked_id: m.sender_id });
    loadMessages();
  }

  async function handleReport(m) {
    const reason = window.prompt(t(lang, 'msgReportPrompt'));
    if (reason === null) return;
    const alsoBlock = !blocked.has(m.sender_id) && window.confirm(t(lang, 'msgReportBlockToo'));
    const { error } = await supabase.rpc('report_message', { p_message_id: m.id, p_reason: reason, p_block: alsoBlock });
    setNotice(error ? t(lang, 'msgSendError').replace('{error}', error.message) : t(lang, 'msgReported'));
    loadMessages();
  }

  useEffect(() => {
    if (profile?.status === 'approved') loadMessages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, tab]);

  async function markRead(id) {
    await supabase.rpc('mark_message_read', { p_message_id: id });
    loadMessages();
  }

  async function handleDelete(id, isOutbox = false) {
    if (!window.confirm(t(lang, 'confirmDeleteMessage'))) return;
    await supabase.from(isOutbox ? 'message_outbox' : 'messages').delete().eq('id', id);
    loadMessages();
  }

  if (loading || !profile || profile.status !== 'approved') {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <p className="text-harbor">{t(lang, 'loading')}</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <Header profile={profile} lang={lang} onLanguageChange={setLang} />
      <div className="max-w-2xl mx-auto px-4 py-8">
        <Link href="/dashboard" className="text-sm text-harbor/70 hover:text-harbor block mb-3">
          {t(lang, 'backToDashboard')}
        </Link>
        <div className="flex items-center justify-between mb-6 gap-3 flex-wrap">
          <h1 className="font-display text-2xl text-harbor">{t(lang, 'messages')}</h1>
          <Link href="/dashboard/messages/new" className="btn-primary">
            {t(lang, 'newMessage')}
          </Link>
        </div>

        <div className="flex gap-2 mb-4">
          <button
            onClick={() => setTab('inbox')}
            className={tab === 'inbox' ? 'btn-primary text-sm' : 'btn-secondary text-sm'}
          >
            {t(lang, 'inbox')}
          </button>
          <button
            onClick={() => setTab('sent')}
            className={tab === 'sent' ? 'btn-primary text-sm' : 'btn-secondary text-sm'}
          >
            {t(lang, 'sentMessages')}
          </button>
        </div>

        {notice && <p className="text-sm text-harbor bg-sea/10 rounded-md px-3 py-2 mb-3">{notice}</p>}
        {loadingData ? (
          <p className="text-ink/60">{t(lang, 'loading')}</p>
        ) : messages.length === 0 ? (
          <p className="text-ink/60">{t(lang, 'noMessages')}</p>
        ) : (
          <div className="space-y-3">
            {messages.map((m) => (
              <div
                key={`${m.isOutbox ? 'o' : 'm'}-${m.id}`}
                className={`card p-4 ${!m.is_read && tab === 'inbox' ? 'border-ochre' : ''}`}
                onClick={() => {
                  if (tab === 'inbox' && !m.is_read) markRead(m.id);
                }}
              >
                {m.subject && <p className="font-semibold text-harbor">{m.subject}</p>}
                <p className="text-sm text-ink whitespace-pre-wrap mt-1">{m.content}</p>
                <div className="flex items-start justify-between gap-2 mt-2 flex-wrap">
                  <p className="text-xs text-ink/50">
                    {tab === 'sent' ? (
                      m.isOutbox ? (
                        <>{t(lang, 'msgToApartmentLine').replace('{apt}', m.to_apartment)}</>
                      ) : (
                        <>
                          {t(lang, 'to')}: {m.recipient_id ? m.recipient?.full_name : t(lang, 'allBoardMembers')}
                        </>
                      )
                    ) : (
                      <>
                        {t(lang, 'from')}: {m.sender?.full_name} · {m.sender?.apartment_number}
                        {m.via_apartment && <> · {t(lang, 'msgViaApartment').replace('{apt}', m.via_apartment)}</>}
                      </>
                    )}
                    {' · '}
                    {formatDate(m.created_at, lang)}
                  </p>
                  <div className="flex items-center gap-3 flex-wrap">
                    {tab === 'inbox' && m.sender_id && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const replySubject = m.subject && !m.subject.startsWith('Re:') ? `Re: ${m.subject}` : m.subject || '';
                          const params = new URLSearchParams({
                            to: m.sender_id,
                            name: m.sender?.full_name || '',
                          });
                          if (replySubject) params.set('subject', replySubject);
                          router.push(`/dashboard/messages/new?${params.toString()}`);
                        }}
                        className="text-xs text-harbor hover:text-ochre"
                      >
                        {t(lang, 'replyPrivately')}
                      </button>
                    )}
                    {tab === 'inbox' && m.sender_id && m.recipient_id === session?.user?.id && m.sender_id !== session?.user?.id && (
                      <>
                        {blocked.has(m.sender_id) ? (
                          <span className="text-xs text-ink/50">{t(lang, 'msgBlocked')}</span>
                        ) : (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleBlock(m);
                            }}
                            className="text-xs text-ink/60 hover:text-red-700"
                          >
                            {t(lang, 'msgBlock')}
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleReport(m);
                          }}
                          className="text-xs text-ink/60 hover:text-red-700"
                        >
                          {t(lang, 'msgReport')}
                        </button>
                      </>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(m.id, m.isOutbox);
                      }}
                      className="text-xs text-red-500 hover:text-red-700"
                    >
                      {t(lang, 'delete')}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
