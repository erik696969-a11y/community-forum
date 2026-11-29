'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useProfile } from '../../../lib/useProfile';
import { useLanguage } from '../../../lib/useLanguage';
import { supabase } from '../../../lib/supabaseClient';
import { t } from '../../../lib/i18n';
import Header from '../../components/Header';

export default function SettingsPage() {
  const { loading, session, profile } = useProfile();
  const [lang, setLang] = useLanguage(profile);
  const router = useRouter();

  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [directoryVisible, setDirectoryVisible] = useState(false);
  const [spokenLanguages, setSpokenLanguages] = useState([]);
  const [blocks, setBlocks] = useState([]);

  async function loadBlocks() {
    const { data } = await supabase.rpc('get_my_blocks');
    setBlocks(data || []);
  }

  async function handleUnblock(id) {
    await supabase.from('message_blocks').delete().eq('blocker_id', session.user.id).eq('blocked_id', id);
    loadBlocks();
  }

  useEffect(() => {
    if (profile) {
      setNotificationsEnabled(profile.notifications_enabled !== false);
      setDirectoryVisible(profile.directory_visible === true);
      setSpokenLanguages(profile.spoken_languages || []);
      if (profile.status === 'approved') loadBlocks();
    }
  }, [profile]);

  async function handleToggleDirectory() {
    const next = !directoryVisible;
    setDirectoryVisible(next);
    await supabase.rpc('update_own_preferences', { p_directory_visible: next });
  }

  async function toggleSpokenLanguage(code) {
    const next = spokenLanguages.includes(code)
      ? spokenLanguages.filter((l) => l !== code)
      : [...spokenLanguages, code];
    setSpokenLanguages(next);
    await supabase.rpc('update_own_preferences', { p_spoken_languages: next });
  }

  async function handleToggleNotifications() {
    const next = !notificationsEnabled;
    setNotificationsEnabled(next);
    await supabase.rpc('update_own_preferences', { p_notifications_enabled: next });
  }

  useEffect(() => {
    if (loading) return;
    if (!session) router.replace('/login');
  }, [loading, session, router]);

  async function handleSignOut() {
    const confirmed = window.confirm(t(lang, 'confirmSignOut'));
    if (!confirmed) return;
    await supabase.auth.signOut();
    router.replace('/login');
  }

  async function handleDelete() {
    setDeleting(true);
    setError('');

    try {
      const res = await fetch('/api/delete-account', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || t(lang, 'deleteAccountError'));
        setDeleting(false);
        return;
      }

      await supabase.auth.signOut();
      router.replace('/login');
    } catch (e) {
      setError(t(lang, 'deleteAccountError'));
      setDeleting(false);
    }
  }

  if (loading || !profile) {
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
        <h1 className="font-display text-2xl text-harbor mb-6">{t(lang, 'settingsTitle')}</h1>

        <div className="card p-6 mb-6">
          <p className="text-sm text-ink/70">
            {t(lang, 'privacyPolicyNote')}{' '}
            <Link href="/privacy" target="_blank" className="underline text-harbor hover:text-ochre">
              {t(lang, 'privacyPolicyLink')}
            </Link>
          </p>
        </div>

        <div className="card p-6 mb-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg text-harbor">{t(lang, 'directoryVisibleLabel')}</h2>
              <p className="text-sm text-ink/70 mt-1">{t(lang, 'directoryVisibleNote')}</p>
              <p className="text-sm text-ink/70 mt-1">{t(lang, 'directoryMessagesNote')}</p>
            </div>
            <button
              onClick={handleToggleDirectory}
              className={`flex-shrink-0 w-12 h-7 rounded-full transition-colors relative ${
                directoryVisible ? 'bg-ochre' : 'bg-ink/20'
              }`}
            >
              <span
                className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-transform ${
                  directoryVisible ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
          {directoryVisible && (
            <div className="mt-4 pt-4 border-t border-harbor/10">
              <p className="text-sm font-semibold text-harbor mb-2">{t(lang, 'spokenLanguagesLabel')}</p>
              <div className="flex gap-2 flex-wrap">
                {['en', 'es', 'fr', 'de'].map((code) => (
                  <button
                    key={code}
                    onClick={() => toggleSpokenLanguage(code)}
                    className={spokenLanguages.includes(code) ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
                  >
                    {code.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="card p-6 mb-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg text-harbor">{t(lang, 'emailNotificationsLabel')}</h2>
              <p className="text-sm text-ink/70 mt-1">{t(lang, 'emailNotificationsNote')}</p>
              <p className="text-sm text-ink/70 mt-1">{t(lang, 'emailNotificationsMessagesNote')}</p>
              <p className="text-sm text-ink/70 mt-1">{t(lang, 'settingsNotificationsIntro')}</p>
              <p className="text-xs text-ink/50 mt-1">{t(lang, 'settingsNotificationsFuture')}</p>
            </div>
            <button
              onClick={handleToggleNotifications}
              className={`flex-shrink-0 w-12 h-7 rounded-full transition-colors relative ${
                notificationsEnabled ? 'bg-ochre' : 'bg-ink/20'
              }`}
            >
              <span
                className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-transform ${
                  notificationsEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="card p-6 mb-6">
          <h2 className="font-display text-lg text-harbor mb-1">{t(lang, 'blockedPeopleTitle')}</h2>
          <p className="text-sm text-ink/70 mb-3">{t(lang, 'blockedPeopleNote')}</p>
          {blocks.length === 0 ? (
            <p className="text-sm text-ink/50">{t(lang, 'blockedPeopleNone')}</p>
          ) : (
            <ul className="divide-y divide-sand">
              {blocks.map((b) => (
                <li key={b.blocked_id} className="flex items-center justify-between py-2 gap-2">
                  <span className="text-sm text-ink">{b.full_name}</span>
                  <button className="btn-secondary text-xs" onClick={() => handleUnblock(b.blocked_id)}>
                    {t(lang, 'unblock')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card p-6 mb-6">
          <h2 className="font-display text-lg text-harbor mb-2">{t(lang, 'requestEmailChange')}</h2>
          <p className="text-sm text-ink/70 mb-4">{t(lang, 'requestEmailChangeNote')}</p>
          <a
            href={`/dashboard/messages/new?subject=${encodeURIComponent(t(lang, 'emailChangeRequestSubject'))}&body=${encodeURIComponent(
              t(lang, 'emailChangeRequestBody').replace('{email}', session?.user?.email || '')
            )}`}
            className="btn-secondary inline-block"
          >
            {t(lang, 'requestEmailChange')}
          </a>
        </div>

        <div className="card p-6 mb-6">
          <h2 className="font-display text-lg text-harbor mb-2">{t(lang, 'signOut')}</h2>
          <p className="text-sm text-ink/70 mb-4">{t(lang, 'signOutNote')}</p>
          <button onClick={handleSignOut} className="btn-secondary">
            {t(lang, 'signOut')}
          </button>
        </div>

        <div className="card p-6 border-red-200">
          <h2 className="font-display text-lg text-harbor mb-2">{t(lang, 'deleteAccountTitle')}</h2>
          <p className="text-sm text-ink/70 mb-4">{t(lang, 'deleteAccountWarning')}</p>

          {error && <p className="text-red-600 text-sm mb-3">{error}</p>}

          {!confirming ? (
            <button onClick={() => setConfirming(true)} className="btn-secondary text-red-600 border-red-300">
              {t(lang, 'deleteAccountButton')}
            </button>
          ) : (
            <div className="space-y-3">
              <p className="text-sm font-semibold text-red-600">{t(lang, 'deleteAccountConfirm')}</p>
              <div className="flex gap-2">
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="btn-primary bg-red-600 hover:bg-red-700"
                >
                  {deleting ? t(lang, 'deleting') : t(lang, 'deleteAccountConfirmButton')}
                </button>
                <button onClick={() => setConfirming(false)} className="btn-secondary">
                  {t(lang, 'cancel')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
