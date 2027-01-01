import React, { useCallback, useEffect, useState } from 'react';
import { FormattedAnswer } from './answer-text.jsx';
import { WorkspaceWelcome } from './master-welcome.jsx';
import { GardenArt } from './botanical-art.jsx';
import { GardenPalette } from './garden-palette.jsx';
import { workspaceJson } from './workspace-api.js';
import './workspace-access.css';

const defaultResendWait = 60;
const formatWait = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

function SignIn({ onSignedIn, notice }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('email');
  const [pending, setPending] = useState('');
  const [demoAvailable, setDemoAvailable] = useState(null);
  const [error, setError] = useState('');
  const [resendUntil, setResendUntil] = useState({});
  const [clock, setClock] = useState(Date.now);
  const emailKey = email.trim().toLowerCase();
  const deadline = resendUntil[emailKey] || 0;
  const remaining = Math.max(0, Math.ceil((deadline - clock) / 1000));
  const busy = Boolean(pending);

  useEffect(() => {
    const controller = new AbortController();
    workspaceJson('/auth/demo', { signal: controller.signal })
      .then(options => { if (!controller.signal.aborted) setDemoAvailable(options.enabled === true); })
      .catch(() => { if (!controller.signal.aborted) setDemoAvailable(false); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!deadline) return undefined;
    const now = Date.now();
    setClock(now);
    if (deadline <= now) return undefined;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setClock(now);
      if (now >= deadline) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  function startCooldown(seconds) {
    const now = Date.now();
    setClock(now);
    setResendUntil(previous => ({ ...previous, [emailKey]: now + seconds * 1000 }));
  }

  async function submit(event) {
    event.preventDefault();
    const requestingEmail = step !== 'code';
    if (busy || (requestingEmail && Date.now() < deadline)) return;
    setPending(requestingEmail ? 'email' : 'code');
    setError('');
    try {
      if (requestingEmail) {
        await workspaceJson('/auth/otp', { method: 'POST', data: { email } });
        startCooldown(defaultResendWait);
        setStep('sent');
      } else {
        onSignedIn(await workspaceJson('/auth/verify', { method: 'POST', data: { email, code } }));
      }
    } catch (problem) {
      setError(problem.message);
      if (requestingEmail && problem.retryAfterSeconds) startCooldown(problem.retryAfterSeconds);
    } finally {
      setPending('');
    }
  }

  async function openDemo() {
    if (busy || !demoAvailable) return;
    setPending('demo');
    setError('');
    try {
      onSignedIn(await workspaceJson('/auth/demo', { method: 'POST' }));
    } catch (problem) {
      setError(problem.message);
    } finally {
      setPending('');
    }
  }

  return <main className="access-shell">
    <div className="access-garden-field" aria-hidden="true">
      <GardenArt variant="sprig" /><GardenArt variant="sprig" />
    </div>
    <form className="access-card" onSubmit={submit}>
      <p className="access-product">Dash Intelligence</p>
      <div className="access-garden-heading">
        <h1 className="garden-display">Sign in</h1>
        <GardenArt variant="sprig" />
      </div>
      {notice && <p role="status">{notice}</p>}
      {step === 'email' ? <>
        <p>Enter the email your master admin granted access to.</p>
        <label htmlFor="login-email">Work email</label>
        <input id="login-email" autoComplete="email" type="email" value={email} onChange={event => setEmail(event.target.value)} required />
      </> : <p>If your email has access, check <strong>{email}</strong> and open the sign-in link in this browser.</p>}
      {step === 'code' && <>
        <label htmlFor="login-code">One-time code</label>
        <input id="login-code" autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6,10}" value={code}
          onChange={event => setCode(event.target.value.replace(/\D/g, ''))} maxLength={10} required />
      </>}
      {error && <p className="access-error" role="alert">{error}</p>}
      {step === 'code'
        ? <button className="access-primary" disabled={busy}>{pending === 'code' ? 'Verifying…' : 'Verify code'}</button>
        : <button className={step === 'email' ? 'access-primary' : 'access-secondary'} disabled={busy || remaining > 0}>
          {pending === 'email' ? 'Sending…' : remaining > 0 ? `Send again in ${formatWait(remaining)}`
            : step === 'email' ? 'Send sign-in email' : 'Send again'}
        </button>}
      {step === 'sent' && <button className="access-secondary" type="button" disabled={busy} onClick={() => setStep('code')}>Enter a code instead</button>}
      {step !== 'email' && <button className="access-secondary" type="button" disabled={busy}
        onClick={() => { setError(''); setCode(''); setStep('email'); }}>Change email</button>}
      <div className="access-demo">
        <button className="access-secondary" type="button" disabled={busy || !demoAvailable} aria-describedby="demo-chat-notice" onClick={openDemo}>
          {pending === 'demo' ? 'Opening demo…' : 'Open demo instance'}
        </button>
        <p id="demo-chat-notice">
          {demoAvailable === null ? 'Checking demo availability…' : demoAvailable
            ? 'Try Dash with sample data. The workspace admin can review demo chats.'
            : 'Demo access is unavailable on this deployment.'}
        </p>
      </div>
      <div className="access-palette"><GardenPalette /></div>
    </form>
  </main>;
}

const signInNotices = new Map([
  ['expired', 'This link could not be used. Request a new sign-in email and open it in this browser.'],
  ['denied', 'Your account does not have access to this workspace.'],
  ['unavailable', 'Sign-in is temporarily unavailable. Try requesting a new email.'],
]);

const masterWelcomeSeenKey = 'dash.masterWelcomeSeen';
const demoWelcomeSeenKey = 'dash.demoWelcomeSeen';

function forgetWelcome() {
  try {
    window.sessionStorage.removeItem(masterWelcomeSeenKey);
    window.sessionStorage.removeItem(demoWelcomeSeenKey);
  } catch {
    // Browsers can deny storage. The greeting can still be shown and skipped.
  }
}

export function WorkspaceGate({ Workspace }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState(() =>
    signInNotices.get(new URLSearchParams(window.location.search).get('signin')) || '');
  const [unavailable, setUnavailable] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [showWelcome, setShowWelcome] = useState(false);
  const closeWelcome = useCallback(() => setShowWelcome(false), []);

  const startWorkspace = useCallback((member, freshSignIn = false) => {
    setSession(member);
    if (!member.is_demo && member.role !== 'master_admin') {
      setShowWelcome(false);
      return;
    }

    const storageKey = member.is_demo ? demoWelcomeSeenKey : masterWelcomeSeenKey;
    const sessionMarker = member.is_demo ? member.id : '1';
    let seenWelcome = false;
    try {
      seenWelcome = window.sessionStorage.getItem(storageKey) === sessionMarker;
      window.sessionStorage.setItem(storageKey, sessionMarker);
    } catch {
      // The greeting still works when browser storage is disabled.
    }
    setShowWelcome(freshSignIn || !seenWelcome);
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('signin')) {
      url.searchParams.delete('signin');
      window.history.replaceState(window.history.state, '', url);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    workspaceJson('/auth/session', { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) startWorkspace(value); })
      .catch(error => {
        if (controller.signal.aborted) return;
        if (error.status === 401 || error.status === 403) forgetWelcome();
        if (error.status === 403) setNotice(error.message);
        else if (error.status !== 401) setUnavailable(error.message);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt, startWorkspace]);

  useEffect(() => {
    const endSession = event => {
      forgetWelcome();
      setShowWelcome(false);
      setSession(null);
      setNotice(event.detail);
    };
    window.addEventListener('workspace-session-ended', endSession);
    return () => window.removeEventListener('workspace-session-ended', endSession);
  }, []);

  if (loading || unavailable) return <main className="access-shell"><div className="access-card">
    <h1>Dash Intelligence</h1>
    <p role={unavailable ? 'alert' : 'status'}>{unavailable || 'Checking your session…'}</p>
    {unavailable && <button className="access-primary" type="button"
      onClick={() => { setUnavailable(''); setLoading(true); setAttempt(value => value + 1); }}>Retry</button>}
  </div></main>;
  if (!session) return <SignIn onSignedIn={value => { setNotice(''); startWorkspace(value, true); }} notice={notice} />;

  return <>
    <div className="workspace-welcome-content" inert={showWelcome}>
      <Workspace key={session.id} session={session} onSignOut={async () => {
        await workspaceJson('/auth/logout', { method: 'POST' });
        forgetWelcome();
        setSession(null);
        setNotice('Signed out.');
      }} />
    </div>
    {showWelcome && <WorkspaceWelcome includeSir={!session.is_demo} onClose={closeWelcome} />}
  </>;
}

const actions = {
  'auth.signed_in': 'Signed in',
  'access.master_bootstrapped': 'Master account set up',
  'access.granted': 'Granted access',
  'access.revoked': 'Revoked access',
  'access.restored': 'Restored access',
  'chat.requested': 'Asked Dash a question',
  'chat.answered': 'Saved a Dash reply',
  'conversation.created': 'Created a chat',
  'conversation.pinned': 'Pinned a chat',
  'conversation.unpinned': 'Unpinned a chat',
  'conversation.renamed': 'Renamed a chat',
  'conversation.deleted': 'Deleted a chat',
  'review.history': 'Opened company chat history',
  'review.conversation': 'Reviewed a company chat',
};

const pages = [{ id: 'members', label: 'Members' }, { id: 'conversations', label: 'Chat history' }, { id: 'audit', label: 'Audit log' }];
const pageSize = 30;
const formatDate = value => new Date(value).toLocaleString();
const accountLabel = account => account.display_name && account.email && account.display_name !== account.email
  ? `${account.display_name} · ${account.email}`
  : account.display_name || account.email;

export function Management() {
  const [tab, setTab] = useState('members');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [items, setItems] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [mutationError, setMutationError] = useState('');
  const [busy, setBusy] = useState(false);
  const [historyOwner, setHistoryOwner] = useState(null);
  const [selected, setSelected] = useState(null);
  const [transcript, setTranscript] = useState(null);
  const [transcriptError, setTranscriptError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ offset: String(offset) });
    if (tab === 'conversations' && historyOwner) params.set('owner_id', historyOwner.user_id);
    workspaceJson(`/management/${tab}?${params}`, { signal: controller.signal })
      .then(page => { if (!controller.signal.aborted) { setItems(page.items); setHasMore(page.has_more); } })
      .catch(problem => { if (!controller.signal.aborted) setError(problem.message); });
    return () => controller.abort();
  }, [tab, offset, revision, historyOwner]);

  useEffect(() => {
    if (!selected) return undefined;
    const controller = new AbortController();
    workspaceJson(`/management/conversations/${selected}`, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setTranscript(value); })
      .catch(problem => { if (!controller.signal.aborted) setTranscriptError(problem.message); });
    return () => controller.abort();
  }, [selected]);

  function loadPage(nextOffset) {
    setError('');
    setItems(null);
    setOffset(nextOffset);
    setRevision(value => value + 1);
  }

  function openManagementTab(nextTab, owner = null) {
    setTab(nextTab);
    setHistoryOwner(owner);
    setSelected(null);
    setMutationError('');
    loadPage(0);
  }

  async function changeAccess(path, method, data) {
    setMutationError('');
    setBusy(true);
    try {
      await workspaceJson(path, { method, data });
      if (method === 'POST') setEmail('');
      loadPage(method === 'POST' ? 0 : offset);
    } catch (problem) {
      setMutationError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="management-panel" aria-labelledby="management-title">
    <div className="garden-section-heading management-heading">
      <h1 className="garden-display" id="management-title">Management access</h1>
      <GardenArt variant="sprig" />
    </div>
    <nav className="management-tabs" aria-label="Management">
      {pages.map(page => <button key={page.id} type="button" aria-pressed={tab === page.id}
        onClick={() => openManagementTab(page.id)}>{page.label}</button>)}
    </nav>
    {tab === 'members' && <form className="management-grant" onSubmit={event => {
      event.preventDefault();
      changeAccess('/management/members', 'POST', { email });
    }}>
      <label htmlFor="grant-email">Grant executive access</label>
      <div><input id="grant-email" type="email" placeholder="name@company.com" value={email} onChange={event => setEmail(event.target.value)} required />
      <button className="access-primary" disabled={busy}>Grant access</button></div>
      <small>The executive can request a sign-in email at this address.</small>
      {mutationError && <p className="access-error" role="alert">{mutationError}</p>}
    </form>}
    {tab === 'conversations' && historyOwner && <div className="management-history-filter">
      <p>Chats by <strong>{accountLabel(historyOwner)}</strong></p>
      <button type="button" className="access-secondary" onClick={() => openManagementTab('conversations')}>Show all chats</button>
    </div>}
    {error && <div role="alert" className="access-error">{error} <button className="access-secondary" onClick={() => loadPage(offset)}>Retry</button></div>}
    {!items && !error && <p role="status">Loading…</p>}
    {items?.length === 0 && <p>No {tab === 'audit' ? 'audit events' : tab === 'conversations' ? 'conversations' : 'members'} on this page.</p>}
    {!selected && items?.length > 0 && <ul className="management-list">
      {tab === 'members' && items.map(item => <li key={item.user_id}>
        <div><strong>{item.display_name || item.email}</strong>
        {item.email && item.display_name && item.display_name !== item.email && <small>{item.email}</small>}
        <small>{item.role === 'master_admin' ? 'Master admin' : 'Executive'} · {item.enabled ? 'Active' : 'Revoked'}</small></div>
        <div className="management-member-actions">
          <button type="button" className="access-secondary" disabled={busy} onClick={() => openManagementTab('conversations', item)}>View chats</button>
          {item.role !== 'master_admin' && <button type="button" className="access-secondary" disabled={busy} onClick={() => {
            if (item.enabled && !window.confirm(`Revoke workspace access for ${accountLabel(item)}?`)) return;
            changeAccess(`/management/members/${item.user_id}`, 'PATCH', { enabled: !item.enabled });
          }}>{item.enabled ? 'Revoke' : 'Restore'}</button>}
        </div>
      </li>)}
      {tab === 'conversations' && items.map(item => <li key={item.id}>
        <div><strong>{item.title}</strong><small>{accountLabel(item)} · {formatDate(item.updated_at)}</small></div>
        <button className="access-secondary" onClick={() => {
          if (selected !== item.id) { setTranscript(null); setTranscriptError(''); setSelected(item.id); }
        }}>Review</button>
      </li>)}
      {tab === 'audit' && items.map(item => <li key={item.id}>
        <div><strong>{actions[item.action] || item.action}</strong><small>{item.actor_email} · {formatDate(item.created_at)}</small>
        {item.target_id && <small>Record {item.target_id}</small>}</div>
      </li>)}
    </ul>}
    {!selected && items && (offset > 0 || hasMore) && <div className="management-pages">
      <button className="access-secondary" disabled={!offset} onClick={() => loadPage(offset - pageSize)}>Previous</button>
      <button className="access-secondary" disabled={!hasMore} onClick={() => loadPage(offset + pageSize)}>Next</button>
    </div>}
    {selected && <section className="management-transcript" aria-labelledby="transcript-title">
      <div className="management-transcript-heading"><h2 id="transcript-title">{transcript?.title || 'Conversation'}</h2>
      <button className="access-secondary" onClick={() => setSelected(null)}>Close</button></div>
      {transcript && <p>Owner: {accountLabel(transcript)}</p>}
      {transcriptError && <p role="alert" className="access-error">{transcriptError}</p>}
      {!transcript && !transcriptError && <p role="status">Opening conversation…</p>}
      {transcript?.messages.map(message => <article key={message.id}>
        <small>{message.role === 'assistant' ? 'Dash' : transcript.display_name || transcript.email} · {formatDate(message.created_at)}</small>
        {message.role === 'assistant' ? <FormattedAnswer text={message.content} /> : <p>{message.content}</p>}
      </article>)}
    </section>}
  </section>;
}
