import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import { getRecentMenuPosition } from './recent-menu-position.js';
import { selectRecentChat, sortRecentChats } from './recent-chat-utils.js';
import { fetchChatJson } from './chat-fetch.js';
import { workspaceFetch, workspaceJson } from './workspace-api.js';
import { Management, WorkspaceGate } from './workspace-access.jsx';
import { AnswerText } from './answer-text.jsx';
import { GardenArt } from './botanical-art.jsx';
import { GardenPalette, GardenPaletteProvider } from './garden-palette.jsx';
import './styles.css';
import './dark.css';
import './codex-theme.css';
import './chat-layout.css';
import './motion.css';
import './material.css';
import './typography.css';
import './expressive-shapes.css';
import './interaction-motion.css';
import './sidebar-layout.css';
import './workspace-theme.css';
import './sidebar-modern.css';
import './empty-chat.css';
import './material-expressive.css';
import './home-polish.css';
import './analytics-live.css';
import './botanical.css';

const Icon = ({name, size=19}) => {
  const shapes = {
    chat: <><path d="M19.5 11.6a7.4 7.4 0 0 1-7.4 7.4 7.8 7.8 0 0 1-3.1-.65L4 20l1.7-4.5a7.4 7.4 0 1 1 13.8-3.9Z"/><circle cx="8.8" cy="11.6" r=".8" fill="currentColor" stroke="none"/><circle cx="12.1" cy="11.6" r=".8" fill="currentColor" stroke="none"/><circle cx="15.4" cy="11.6" r=".8" fill="currentColor" stroke="none"/></>,
    chart: <><path d="M4 20h16M7.5 16v-4M12 16V6M16.5 16V9"/></>,
    spark: <><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3ZM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z"/></>,
    arrow: <><path d="M12 19V5M6 11l6-6 6 6"/></>,
    file: <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6"/></>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></>,
    copy: <><rect x="8" y="8" width="11" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2"/></>,
    refresh: <><path d="M20 11a8 8 0 0 0-14.8-3L4 10"/><path d="M4 5v5h5M4 13a8 8 0 0 0 14.8 3L20 14"/><path d="M20 19v-5h-5"/></>,
    search: <><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></>,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    command: <><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 12h8M12 8v8"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    edit: <><path d="m4 16.5-.8 4.3 4.3-.8L19.6 8a2.8 2.8 0 0 0-4-4L4 16.5Z"/><path d="m13.8 5.8 4.4 4.4"/></>,
    pin: <><path d="m16 3 5 5-3 1-4 4-1 6-2-2-2-2-2-2 6-1 4-4 1-3Z"/><path d="m9 15-5 5"/></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/></>,
    filter: <><path d="M4 6h16M7 12h10M10 18h4"/><circle cx="8" cy="6" r="1.7" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.7" fill="currentColor" stroke="none"/><circle cx="12" cy="18" r="1.7" fill="currentColor" stroke="none"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]}</svg>;
};

const suggestions = ['What changed in the refund policy?', 'What is our employee leave policy?', 'What risks did the board identify?'];
const buttonShapePath = Array.from({length: 128}, (_, index) => {
  const angle = index * Math.PI * 2 / 128;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const absCosine = Math.abs(cosine);
  const absSine = Math.abs(sine);
  const dominant = Math.max(absCosine, absSine);
  const half = 42.8;
  const corner = 14;
  const inset = half - corner;
  let radius;
  if (half * Math.min(absCosine, absSine) / dominant <= inset) {
    radius = half / dominant;
  } else {
    const projection = inset * (absCosine + absSine);
    const discriminant = Math.max(0, projection * projection - (2 * inset * inset - corner * corner));
    radius = projection + Math.sqrt(discriminant);
  }
  return `${index ? 'L' : 'M'}${(50 + radius * cosine).toFixed(2)} ${(50 + radius * sine).toFixed(2)}`;
}).join(' ') + ' Z';
const wavePath = Array.from({length: 128}, (_, index) => {
  const angle = index * Math.PI * 2 / 128;
  const radius = 40 + 2.5 * Math.cos(8 * angle);
  return `${index ? 'L' : 'M'}${(50 + radius * Math.cos(angle)).toFixed(2)} ${(50 + radius * Math.sin(angle)).toFixed(2)}`;
}).join(' ') + ' Z';
const circlePath = Array.from({length: 128}, (_, index) => {
  const angle = index * Math.PI * 2 / 128;
  return `${index ? 'L' : 'M'}${(50 + 40 * Math.cos(angle)).toFixed(2)} ${(50 + 40 * Math.sin(angle)).toFixed(2)}`;
}).join(' ') + ' Z';

function SendButton({loading, ready, onStop, reducedMotion}) {
  const [phase, setPhase] = useState(() => loading ? 'loading' : 'idle');
  useLayoutEffect(() => {
    if (loading) { setPhase('loading'); return undefined; }
    if (phase !== 'loading') return undefined;
    if (reducedMotion) { setPhase('idle'); return undefined; }
    setPhase('returning');
    const timer = window.setTimeout(() => setPhase('idle'), 320);
    return () => window.clearTimeout(timer);
  }, [loading, reducedMotion]);
  const returning = phase === 'returning' && !loading;
  return <button className={`send-button${loading?' is-loading':''}${returning?' is-returning':''}${!loading&&ready?' is-ready':''}`} type={loading?'button':'submit'} disabled={!loading && !ready} onClick={loading?onStop:undefined} aria-label={loading?'Stop response':'Send question'}>
    <svg key={loading?'loading-shape':returning?'returning-shape':'idle-shape'} className="waveform" viewBox="0 0 100 100" aria-hidden="true">
      <path d={returning?wavePath:reducedMotion?wavePath:buttonShapePath} fill="currentColor" fillOpacity={returning||reducedMotion?0:1} stroke="currentColor" strokeWidth="2.4" strokeOpacity={returning||reducedMotion?1:0} strokeLinejoin="round">
        {!reducedMotion && (returning ? <><animate attributeName="d" from={wavePath} to={circlePath} dur="320ms" fill="freeze"/><animate attributeName="stroke-opacity" from="1" to="0" dur="320ms" fill="freeze"/></> : <><animate attributeName="d" from={buttonShapePath} to={wavePath} dur="280ms" fill="freeze"/><animate attributeName="fill-opacity" from="1" to="0" dur="280ms" fill="freeze"/><animate attributeName="stroke-opacity" from="0" to="1" dur="280ms" fill="freeze"/></>)}
      </path>
    </svg>
    {loading?<span className="stop-icon" aria-hidden="true"/>:<Icon name="arrow" size={19}/>}
  </button>;
}

function Chat({conversationId = null, initialMessages = [], onConversationCreated, onConversationUpdated}) {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState(initialMessages);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef(null);
  const composerInputRef = useRef(null);
  const composerMorphOriginRef = useRef(null);
  const conversationIdRef = useRef(conversationId);
  const [showLatest, setShowLatest] = useState(false);
  const scrollRef = useRef(null);
  const followRef = useRef(true);
  const [copied, setCopied] = useState(null);
  const copyTimerRef = useRef(null);
  const [recent, setRecent] = useState([]);
  const [expandedSources, setExpandedSources] = useState({});
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const container = scrollRef.current;
    if (container && followRef.current) container.scrollTop = container.scrollHeight;
  }, [messages, loading]);
  useLayoutEffect(() => {
    const textarea = composerInputRef.current;
    if (!textarea) return;
    const resize = () => {
      const currentHeight = textarea.getBoundingClientRect().height;
      textarea.style.height = 'auto';
      const contentHeight = textarea.scrollHeight;
      const nextHeight = Math.min(Math.max(contentHeight, 32), 200);
      textarea.style.height = `${currentHeight}px`;
      // Commit the current size before transitioning to the measured height.
      void textarea.offsetHeight;
      textarea.style.height = `${nextHeight}px`;
      textarea.style.overflowY = contentHeight > 200 ? 'auto' : 'hidden';
    };
    resize();
    let lastWidth = textarea.getBoundingClientRect().width;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width;
      if (width && Math.abs(width - lastWidth) > 0.5) {
        lastWidth = width;
        resize();
      }
    });
    observer?.observe(textarea);
    return () => observer?.disconnect();
  }, [question, messages.length === 0]);
  useLayoutEffect(() => {
    const origin = composerMorphOriginRef.current;
    if (!origin || messages.length === 0 || reducedMotion) return;
    const composer = document.querySelector('.chat-bottom > .composer');
    composerMorphOriginRef.current = null;
    if (!composer || typeof composer.animate !== 'function') return;
    const destination = composer.getBoundingClientRect();
    const scaleX = origin.width / Math.max(destination.width, 1);
    const scaleY = origin.height / Math.max(destination.height, 1);
    composer.animate([
      { transform: `translate(${origin.left - destination.left}px, ${origin.top - destination.top}px) scale(${scaleX}, ${scaleY})`, transformOrigin: 'top left', borderRadius: '32px' },
      { transform: 'translate(0, 0) scale(1, 1)', transformOrigin: 'top left', borderRadius: '24px' },
    ], { duration: 620, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }, [messages.length, reducedMotion]);
  useEffect(() => { conversationIdRef.current = conversationId; }, [conversationId]);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setReducedMotion(preference.matches);
    preference.addEventListener?.('change', updatePreference);
    return () => preference.removeEventListener?.('change', updatePreference);
  }, []);
  useEffect(() => () => requestRef.current?.abort(), []);
  useEffect(() => () => window.clearTimeout(copyTimerRef.current), []);
  const followLatest = useCallback(() => {
    const container = scrollRef.current;
    if (container && followRef.current) container.scrollTop = container.scrollHeight;
  }, []);
  const copyMessage = async (text, index) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(text);
      setCopied({index, success:true});
    } catch {
      setCopied({index, success:false});
    }
    window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => setCopied(null), 1800);
  };
  const reuseQuestion = text => {
    if (!text) return;
    if (question.trim() && question !== text && !window.confirm('Replace the current draft with this question?')) return;
    setQuestion(text);
    requestAnimationFrame(() => {
      const input = composerInputRef.current;
      input?.focus();
      input?.setSelectionRange(text.length, text.length);
    });
  };

  async function sendQuestion(event) {
    event.preventDefault();
    const text = question.trim();
    if (!text || loading) return;
    followRef.current = true;
    const controller = new AbortController();
    requestRef.current = controller;
    if (messages.length === 0 && !reducedMotion) composerMorphOriginRef.current = document.querySelector('.chat-empty-state > .composer')?.getBoundingClientRect() ?? null;
    setQuestion(''); setError(''); setLoading(true);
    setRecent(previous => [text, ...previous.filter(item => item !== text)].slice(0, 4));
    setMessages(previous => [...previous, {role:'user', text}]);
    try {
      const data = await workspaceJson('/demo/chat', {
        method:'POST', data:{question:text, conversation_id:conversationIdRef.current}, signal:controller.signal,
      });
      if (!controller.signal.aborted) {
        const reply = {role:'assistant', text:data.answer, sources:data.sources};
        setMessages(previous => [...previous, reply]);
        if (!conversationIdRef.current) {
          conversationIdRef.current = data.conversation.id;
          onConversationCreated?.(data.conversation);
        } else {
          onConversationUpdated?.();
        }
      }
    } catch (err) {
      if (requestRef.current === controller) {
        setMessages(previous => previous.slice(0, -1));
        setQuestion(text);
        if (err.name !== 'AbortError') {
          setError(err instanceof TypeError ? 'Cannot reach the backend. Make sure it is running on port 8000.' : err.message);
        }
      }
    } finally { if (requestRef.current === controller) { requestRef.current = null; setLoading(false); } }
  }
  const composer = <form className="composer" onSubmit={sendQuestion}><label className="sr-only" htmlFor="question">Ask Dash a question</label><textarea ref={composerInputRef} id="question" rows="1" maxLength={2000} placeholder="Ask about Nexora..." value={question} onChange={event=>setQuestion(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();event.currentTarget.form.requestSubmit();}}}/><div className="composer-footer"><span><Icon name="spark" size={15}/> Dash Intelligence</span><SendButton loading={loading} ready={Boolean(question.trim())} onStop={()=>requestRef.current?.abort()} reducedMotion={reducedMotion}/></div></form>;
  const suggestionChips = <div className="suggestions" aria-label="Suggested questions">{suggestions.map((item,i)=><button key={item} className="suggestion" onClick={()=>setQuestion(item)}><span className="suggestion-icon"><Icon name={i===2?'chart':'file'} size={16}/></span><span>{item}</span></button>)}</div>;
  return <section className={`chat-view${messages.length===0?' is-empty':''}`} aria-label="Dash Chat">
    <div className="chat-scroll" ref={scrollRef} onScroll={event=>{const el=event.currentTarget;followRef.current=el.scrollHeight-el.scrollTop-el.clientHeight<100;setShowLatest(!followRef.current);}}>
    {messages.length === 0 && <div className="chat-empty-state">
      <div className="chat-garden-hero">
        <GardenArt growth={Math.min(3, Math.ceil(question.trim().length / 14))} />
        <h1 className="chat-empty-title garden-display" id="chat-title">
          <span>What would you</span>{' '}<span>like to understand?</span>
        </h1>
        <GardenArt variant="weave" />
      </div>
      {composer}
      {suggestionChips}
      {recent.length > 0 && <div className="recent-prompts"><span>RECENT QUESTIONS</span>{recent.map(item => <button key={item} onClick={() => setQuestion(item)}>{item}</button>)}</div>}
      <p className="under-composer chat-empty-footnote">Local demo · Answers use Nexora records and documents. Questions are sent to Groq.</p>
    </div>}
    {messages.length > 0 && <div className="conversation" aria-live="polite" aria-label="Conversation">{messages.map((message,index) => <div className={`message-turn is-${message.role}`} key={index}>
      <article className={`message ${message.role}`}><span className="message-label">{message.role==='user'?'YOU':'DASH'}</span>{message.role==='assistant'?<AnswerText text={message.text} onReveal={followLatest}/>:<div className="message-text">{message.text}</div>}
        {message.sources?.length > 0 && <div className={`source-list ${expandedSources[index]?'is-expanded':''}`}><button type="button" className="source-heading" aria-expanded={Boolean(expandedSources[index])} aria-controls={`sources-${index}`} onClick={()=>setExpandedSources(previous=>({...previous,[index]:!previous[index]}))}><span>Data sources · {message.sources.length}</span><span className="source-chevron" aria-hidden="true">⌄</span></button><div id={`sources-${index}`} className="source-reveal" aria-hidden={!expandedSources[index]}><div className="source-reveal-inner"><div className="source-items">{message.sources.map(source=><span className={`source-chip source-chip-${source.type || 'pdf'}`} key={source.id}>{source.type === 'sql' ? <>Database · {source.tables?.join(', ') || 'business records'}</> : <>PDF · {source.document} · p. {source.page}</>}</span>)}</div></div></div></div>}
      </article>
      <div className="message-actions" aria-label={message.role==='user'?'Question actions':'Answer actions'}>
        <button type="button" onClick={()=>copyMessage(message.text,index)} title={message.role==='user'?'Copy question':'Copy answer'} aria-label={message.role==='user'?'Copy question':'Copy answer'}><Icon name="copy" size={15}/></button>
        {message.role==='user' ? <button type="button" title="Reuse and edit question" aria-label="Reuse and edit question" onClick={()=>reuseQuestion(message.text)}><Icon name="edit" size={15}/></button> : <button type="button" title="Reuse the previous question" aria-label="Reuse the previous question" onClick={()=>reuseQuestion(messages[index-1]?.role==='user'?messages[index-1].text:'')}><Icon name="refresh" size={15}/></button>}
        {copied?.index === index && <span className="message-copy-status" role="status">{copied.success?'Copied':'Couldn’t copy'}</span>}
      </div>
    </div>)}{loading && <div className="thinking" role="status"><span className="reply-morph" aria-hidden="true"/> Preparing your answer…</div>}</div>}
    </div>
    {showLatest && <button type="button" className="jump-latest" aria-label="Scroll to latest message" onClick={()=>{followRef.current=true;scrollRef.current?.scrollTo({top:scrollRef.current.scrollHeight,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});setShowLatest(false);}}><Icon name="arrow" size={17}/></button>}
    {messages.length>0&&<div className="chat-bottom has-conversation">{composer}{error&&<p className="chat-error" role="alert">{error}</p>}<p className="under-composer">Local demo · Answers use Nexora records and documents. Questions are sent to Groq.</p></div>}
  </section>;
}

function Analytics() {
  const [metrics, setMetrics] = useState(null);
  const [metricsError, setMetricsError] = useState('');
  const [refreshMetrics, setRefreshMetrics] = useState(0);
  useEffect(() => { const controller = new AbortController(); workspaceFetch('/api/v1/demo/analytics', {signal:controller.signal}).then(async response => { const data = await response.json().catch(() => null); if (!response.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : `Analytics request failed (HTTP ${response.status}).`); return data; }).then(setMetrics).catch(error => { if (error.name === 'AbortError') return; setMetricsError(error instanceof TypeError ? 'Cannot reach the backend. Make sure it is running on port 8000.' : error.message); }); return () => controller.abort(); }, [refreshMetrics]);
  const money = value => `$${Number(value || 0).toLocaleString(undefined, {maximumFractionDigits:0})}`;
  const monthly = metrics?.monthly || [];
  const points = key => { const values = monthly.map(item => Number(item[key] || 0)); const max = Math.max(...values, 1); return values.map((value, index) => `${(index / Math.max(values.length - 1, 1)) * 600},${155 - (value / max) * 130}`).join(' '); };
  const q4 = monthly.filter(item => item.month.slice(0, 7) >= '2025-10' && item.month.slice(0, 7) <= '2025-12');
  const q4Sum = key => q4.reduce((sum, item) => sum + Number(item[key] || 0), 0);
  return <section className="analytics" aria-labelledby="analytics-title"><div className="section-heading garden-section-heading"><div><span className="eyebrow">YOUR COMPANY AT A GLANCE</span><h1 className="garden-display" id="analytics-title">Company analytics</h1><p>Understand the numbers behind your business.</p></div><GardenArt variant="sprig" /></div>
    <div className="demo-banner"><span className="status-dot"/>Demo dataset <span className="banner-divider"/> {metricsError || 'Figures are loaded from the synthetic Nexora database.'}</div>
    {metrics && <><div className="metric-grid"><Metric title="Q4 2025 REVENUE" value={money(metrics.revenue)} note="Paid orders · Oct–Dec 2025" accent="↗"/><Metric title="CUSTOMERS" value={metrics.customers.toLocaleString()} note={`${metrics.active_customers.toLocaleString()} currently active`} accent="◉"/><Metric title="TEAM MEMBERS" value={metrics.employees.toLocaleString()} note="Active employees" accent="◌"/><Metric title="Q4 CUSTOMER CHURN" value={metrics.churned.toLocaleString()} note="Customers with a Q4 churn date" accent="◷"/></div>
    <div className="analytics-grid"><div className="panel performance"><div className="panel-top"><div><span className="eyebrow">MONTHLY PERFORMANCE</span><h2>Revenue and operating costs</h2></div><span className="panel-icon"><Icon name="chart"/></span></div><p>Paid order revenue and expenses from January 2024 through December 2025.</p><div className="chart-placeholder live-chart" role="img" aria-label="Monthly paid order revenue and expenses"><div className="chart-grid"><span/><span/><span/><span/></div><svg className="chart-line live-chart-lines" viewBox="0 0 600 180" preserveAspectRatio="none" aria-hidden="true"><polyline className="chart-revenue-line" points={points('revenue')}/><polyline className="chart-expense-line" points={points('expenses')}/></svg></div><div className="analytics-legend"><span><i className="legend-revenue"/>Paid revenue</span><span><i className="legend-expense"/>Expenses</span></div></div>
      <div className="panel insights"><span className="eyebrow">Q4 2025 SNAPSHOT</span><h2>Business activity</h2><div className="insight"><span className="insight-num">01</span><div><strong>Operating costs</strong><small>{money(q4Sum('expenses'))} in expenses</small></div></div><div className="insight"><span className="insight-num">02</span><div><strong>Marketing efficiency</strong><small>{money(q4Sum('campaign_spend'))} spend · {q4Sum('leads').toLocaleString()} leads</small></div></div><div className="insight"><span className="insight-num">03</span><div><strong>Campaign conversions</strong><small>{q4Sum('conversions').toLocaleString()} conversions · {money(q4Sum('attributed_revenue'))} attributed revenue</small></div></div></div></div></>}
    {!metrics && <div className="analytics-load-state" role={metricsError?'alert':'status'}>{metricsError || 'Loading live demo analytics…'}{metricsError && <button type="button" onClick={()=>{setMetricsError('');setMetrics(null);setRefreshMetrics(value=>value+1);}}>Retry</button>}</div>}<p className="analytics-note">Demo workspace · Calculated from the synthetic Nexora database.</p></section>;
}
function Metric({title,value,note,accent}) { return <div className="metric panel"><div className="metric-top"><span>{title}</span><span className="metric-icon">{accent}</span></div><strong>{value}</strong><small>{note}</small></div>; }

async function chatActionResponseError(response, fallback) {
  const data = await response.json().catch(() => null);
  return new Error(typeof data?.detail === 'string' ? data.detail : fallback);
}

function RecentChats({activeId, refreshVersion, onSelect, onDeleted}) {
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [openMenu, setOpenMenu] = useState(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortMode, setSortMode] = useState('recent');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [renameError, setRenameError] = useState('');
  const [pendingChats, setPendingChats] = useState(() => new Set());
  const pendingChatsRef = useRef(new Set());
  const changesVersionRef = useRef(0);
  const loadSequenceRef = useRef(0);
  const didLoadRef = useRef(false);
  const menuTriggerRefs = useRef({});
  const menuRef = useRef(null);
  const historySectionRef = useRef(null);
  const viewAllRef = useRef(null);
  const filterTriggerRef = useRef(null);
  const filterMenuRef = useRef(null);
  const historySearchRef = useRef(null);
  const recentListRef = useRef(null);
  const topEdgeRef = useRef(null);
  const bottomEdgeRef = useRef(null);
  const scrollIdleTimerRef = useRef(null);
  const [menuPosition, setMenuPosition] = useState(null);
  const [filterMenuPosition, setFilterMenuPosition] = useState(null);
  const API = '/api/v1/conversations';

  const loadChats = useCallback(async (signal) => {
    if (pendingChatsRef.current.size) return;
    const sequence = ++loadSequenceRef.current;
    const version = changesVersionRef.current;
    setLoading(!didLoadRef.current);
    try {
      const items = await fetchChatJson(API, {signal, fetcher:workspaceFetch, fallback:'Could not load recent chats.'});
      if (!signal?.aborted && sequence === loadSequenceRef.current && version === changesVersionRef.current && !pendingChatsRef.current.size) {
        setChats(items);
        setError('');
        didLoadRef.current = true;
      }
    } catch (loadError) {
      if (loadError.name !== 'AbortError' && sequence === loadSequenceRef.current && version === changesVersionRef.current && !pendingChatsRef.current.size) setError(loadError.message);
    } finally {
      if (!signal?.aborted && sequence === loadSequenceRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadChats(controller.signal);
    return () => controller.abort();
  }, [loadChats, refreshVersion]);
  useEffect(() => { const timer = window.setInterval(() => loadChats(), 8000); return () => window.clearInterval(timer); }, [loadChats]);

  useEffect(() => {
    const list = recentListRef.current;
    const topEdge = topEdgeRef.current;
    const bottomEdge = bottomEdgeRef.current;
    if (!list || !topEdge || !bottomEdge || !window.IntersectionObserver) return undefined;
    const observer = new IntersectionObserver(entries => {
      if (!list.clientHeight) {
        list.classList.remove('has-top-overflow', 'has-bottom-overflow');
        return;
      }
      for (const entry of entries) {
        if (entry.target === topEdge) list.classList.toggle('has-top-overflow', !entry.isIntersecting);
        if (entry.target === bottomEdge) list.classList.toggle('has-bottom-overflow', !entry.isIntersecting);
      }
    }, {root: list, threshold: 1});
    observer.observe(topEdge);
    observer.observe(bottomEdge);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => window.clearTimeout(scrollIdleTimerRef.current), []);

  const markRecentScrolling = event => {
    const list = event.currentTarget;
    list.classList.add('is-scrolling');
    window.clearTimeout(scrollIdleTimerRef.current);
    scrollIdleTimerRef.current = window.setTimeout(() => list.classList.remove('is-scrolling'), 650);
  };

  useLayoutEffect(() => {
    if (!openMenu) { setMenuPosition(null); return undefined; }
    const updatePosition = () => {
      const trigger = menuTriggerRefs.current[openMenu];
      const menu = menuRef.current;
      if (!trigger || !menu) return;
      const anchor = trigger.getBoundingClientRect();
      const bounds = menu.getBoundingClientRect();
      setMenuPosition(getRecentMenuPosition(anchor, bounds, {width:window.innerWidth, height:window.innerHeight}));
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [openMenu]);

  useLayoutEffect(() => {
    if (!filterOpen) { setFilterMenuPosition(null); return undefined; }
    const updatePosition = () => {
      const trigger = filterTriggerRef.current;
      const menu = filterMenuRef.current;
      if (!trigger || !menu) return;
      setFilterMenuPosition(getRecentMenuPosition(trigger.getBoundingClientRect(), menu.getBoundingClientRect(), {width:window.innerWidth, height:window.innerHeight}));
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [filterOpen]);

  useEffect(() => {
    if (!openMenu) return undefined;
    const closeOnPointerDown = event => {
      if (menuRef.current?.contains(event.target) || menuTriggerRefs.current[openMenu]?.contains(event.target)) return;
      setOpenMenu(null);
    };
    const closeOnEscape = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpenMenu(null);
      menuTriggerRefs.current[openMenu]?.focus();
    };
    document.addEventListener('pointerdown', closeOnPointerDown);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnPointerDown);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [openMenu]);

  useEffect(() => {
    if (!filterOpen) return undefined;
    const closeOnPointerDown = event => {
      if (filterMenuRef.current?.contains(event.target) || filterTriggerRef.current?.contains(event.target)) return;
      setFilterOpen(false);
    };
    const closeOnEscape = event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setFilterOpen(false);
      filterTriggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', closeOnPointerDown);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnPointerDown);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [filterOpen]);

  useEffect(() => {
    if (!showAllHistory) return undefined;
    historySearchRef.current?.focus();
    return undefined;
  }, [showAllHistory]);

  useEffect(() => {
    if (!showAllHistory) return undefined;
    const closeOnEscape = event => {
      if (event.key !== 'Escape' || openMenu) return;
      event.preventDefault();
      setShowAllHistory(false);
      requestAnimationFrame(() => viewAllRef.current?.focus());
    };
    const closeOnOutside = event => {
      if (historySectionRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
      setShowAllHistory(false);
      setOpenMenu(null);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOnOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOnOutside);
    };
  }, [showAllHistory, openMenu]);

  const beginChange = id => {
    if (pendingChatsRef.current.has(id)) return false;
    pendingChatsRef.current.add(id);
    changesVersionRef.current += 1;
    setPendingChats(new Set(pendingChatsRef.current));
    setActionError('');
    return true;
  };
  const endChange = id => {
    pendingChatsRef.current.delete(id);
    changesVersionRef.current += 1;
    setPendingChats(new Set(pendingChatsRef.current));
  };

  const mutate = async (id, patch) => {
    const before = chats.find(chat => chat.id === id);
    if (!before || !beginChange(id)) return;
    setChats(current => current.map(chat => chat.id === id ? {...chat, ...patch} : chat));
    setOpenMenu(null);
    try {
      const response = await workspaceFetch(`${API}/${id}`, {method:'PATCH', headers:{'Content-Type':'application/json'}, body:JSON.stringify(patch)});
      if (!response.ok) throw await chatActionResponseError(response, 'Could not update this chat.');
      const saved = await response.json();
      setChats(current => current.map(chat => chat.id === id ? {...chat, ...saved} : chat));
    } catch (updateError) {
      setChats(current => current.map(chat => chat.id === id ? {...chat, ...Object.fromEntries(Object.keys(patch).map(key=>[key, before[key]]))} : chat));
      setActionError(updateError instanceof TypeError ? 'Cannot reach the backend. Check that it is running and restart it if needed.' : updateError.message);
    } finally {
      endChange(id);
    }
  };

  const deleteChat = async chat => {
    if (!window.confirm(`Delete “${chat.title}”? This cannot be undone.`)) return;
    if (!beginChange(chat.id)) return;
    setChats(current => current.filter(item => item.id !== chat.id));
    setOpenMenu(null);
    try {
      const response = await workspaceFetch(`${API}/${chat.id}`, {method:'DELETE'});
      if (!response.ok) throw await chatActionResponseError(response, 'Could not delete this chat.');
      onDeleted(chat.id);
    } catch (deleteError) {
      setChats(current => current.some(item=>item.id===chat.id) ? current : [...current, chat]);
      setActionError(deleteError instanceof TypeError ? 'Cannot reach the backend. Check that it is running and restart it if needed.' : deleteError.message);
    } finally {
      endChange(chat.id);
    }
  };

  const orderedChats = useMemo(() => sortRecentChats(chats, sortMode), [chats, sortMode]);
  const visibleChats = pinnedOnly ? orderedChats.filter(chat => chat.is_pinned) : orderedChats;
  const searchedHistory = orderedChats.filter(chat => (chat.title || '').toLocaleLowerCase().includes(historySearch.trim().toLocaleLowerCase()));

  const openFullHistory = () => {
    const section = historySectionRef.current;
    const sidebar = section?.closest('.sidebar');
    if (section && sidebar) {
      const bounds = section.getBoundingClientRect();
      const sidebarBounds = sidebar.getBoundingClientRect();
      section.style.setProperty('--history-expand-top', `${Math.max(0, bounds.top - sidebarBounds.top - 12)}px`);
      section.style.setProperty('--history-expand-bottom', `${Math.max(0, sidebarBounds.bottom - bounds.bottom - 12)}px`);
    }
    setFilterOpen(false);
    setHistorySearch('');
    setShowAllHistory(true);
  };

  const closeFullHistory = () => {
    setOpenMenu(null);
    setShowAllHistory(false);
    requestAnimationFrame(() => viewAllRef.current?.focus());
  };

  const saveRename = async id => {
    const title = draftTitle.trim();
    if (!title) { setRenameError('Enter a name for this chat.'); return; }
    setRenameError('');
    setEditingId(null);
    await mutate(id, {title});
  };

  return <section ref={historySectionRef} className={`sidebar-history${showAllHistory?' is-expanded-history':''}`} aria-labelledby="chats-heading">
    <div className="recent-heading">
      <h2 id="chats-heading" className="recent-heading-title">Chats</h2>
      <button ref={filterTriggerRef} type="button" className="recent-filter-trigger" aria-label={showAllHistory?'Close all chats':'Filter chats'} title={showAllHistory?'Close all chats':'Filter chats'} aria-haspopup={showAllHistory?undefined:'menu'} aria-expanded={showAllHistory?undefined:filterOpen} onClick={()=>{if(showAllHistory)closeFullHistory();else{setOpenMenu(null);setFilterOpen(value=>!value);}}}><span className="history-filter-icon" aria-hidden="true"><Icon name="filter" size={17}/></span><span className="history-close-icon" aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></span></button>
    </div>
      <div className="history-inline-search" inert={!showAllHistory} aria-hidden={!showAllHistory}>
        <label className="history-search" htmlFor="history-search-input">
          <Icon name="search" size={17}/>
          <input
            ref={historySearchRef}
            id="history-search-input"
            name="history-search"
            type="search"
            value={historySearch}
            onChange={event=>setHistorySearch(event.target.value)}
            placeholder="Search chats..."
            aria-label="Search all chats"
          />
        </label>
      </div>
      <div className="recent-scroll-area">
        <div id="recent-chat-list" ref={recentListRef} className="recent-list" onScroll={markRecentScrolling}>
          <span ref={topEdgeRef} className="recent-edge-sentinel" aria-hidden="true"/>
          {(actionError || renameError) && <p className="recent-action-error" role="alert">{actionError || renameError}</p>}
          {loading && <div className="recent-skeletons" aria-label="Loading chats">{Array.from({length:4},(_,i)=><i key={i}/>)}</div>}
          {!loading && error && <div className="recent-error" role="alert">{error}<button onClick={()=>loadChats()}>Retry</button></div>}
          {!loading && !error && chats.length === 0 && <p className="recent-empty">Your conversations will appear here.</p>}
          {!loading && chats.length > 0 && (showAllHistory?searchedHistory:visibleChats).length === 0 && <p className="recent-empty">{showAllHistory?'No matching chats.':'No pinned chats yet.'}</p>}
          {!loading && (showAllHistory?searchedHistory:visibleChats).map(chat => <div className={`recent-row ${activeId===chat.id?'is-active':''}`} key={chat.id} tabIndex={0} role="button" aria-label={chat.title} aria-current={activeId===chat.id?'page':undefined} onClick={()=>{selectRecentChat(chat.id,onSelect);if(showAllHistory)setShowAllHistory(false);}} onKeyDown={event=>{if((event.key==='Enter'||event.key===' ') && event.target===event.currentTarget){event.preventDefault();selectRecentChat(chat.id,onSelect);if(showAllHistory)setShowAllHistory(false);}}}>
            {editingId === chat.id ? <input className="recent-rename" autoFocus maxLength={200} value={draftTitle} aria-invalid={Boolean(renameError)} onChange={event=>{setDraftTitle(event.target.value);setRenameError('');}} onClick={event=>event.stopPropagation()} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();saveRename(chat.id);}if(event.key==='Escape'){event.stopPropagation();setRenameError('');setEditingId(null);}}} aria-label="Rename conversation"/> : <><span className="recent-row-dot" aria-hidden="true"/><span className="recent-open" title={chat.title}>{chat.title}</span></>}
            <button ref={node=>{menuTriggerRefs.current[chat.id]=node;}} id={`recent-menu-trigger-${chat.id}`} className="recent-menu-trigger" disabled={pendingChats.has(chat.id)} aria-label={`Actions for ${chat.title}`} aria-haspopup="menu" aria-expanded={openMenu===chat.id} onClick={event=>{event.stopPropagation();setFilterOpen(false);setOpenMenu(current=>current===chat.id?null:chat.id);}} onKeyDown={event=>event.stopPropagation()}><span aria-hidden="true">⋯</span></button>
          </div>)}
          <span ref={bottomEdgeRef} className="recent-edge-sentinel" aria-hidden="true"/>
        </div>
        <span className="recent-edge-fade is-top" aria-hidden="true"/>
        <span className="recent-edge-fade is-bottom" aria-hidden="true"/>
      </div>
      <button ref={viewAllRef} type="button" className="history-view-all" tabIndex={showAllHistory?-1:0} aria-hidden={showAllHistory} onClick={openFullHistory}>View all</button>
    {openMenu && createPortal((() => {
      const chat = chats.find(item => item.id === openMenu);
      if (!chat) return null;
      return <div ref={menuRef} className="recent-menu" role="menu" aria-labelledby={`recent-menu-trigger-${chat.id}`} style={{left:menuPosition?.left ?? 0,top:menuPosition?.top ?? 0,visibility:menuPosition?'visible':'hidden'}} onClick={event=>event.stopPropagation()}>
        <button role="menuitem" onClick={()=>{setActionError('');setRenameError('');setDraftTitle(chat.title);setEditingId(chat.id);setOpenMenu(null);}}><Icon name="edit" size={17}/><span>Rename</span></button>
        <button role="menuitem" onClick={()=>mutate(chat.id,{is_pinned:!chat.is_pinned})}><Icon name="pin" size={17}/><span>{chat.is_pinned?'Unpin':'Pin'}</span></button>
        <button role="menuitem" className="is-danger" onClick={()=>deleteChat(chat)}><Icon name="trash" size={17}/><span>Delete</span></button>
      </div>;
    })(), document.body)}
    {filterOpen && createPortal(<div ref={filterMenuRef} className="recent-filter-menu" role="menu" aria-label="Chat filters" style={{left:filterMenuPosition?.left ?? 0,top:filterMenuPosition?.top ?? 0,visibility:filterMenuPosition?'visible':'hidden'}} onClick={event=>event.stopPropagation()}>
      <div className="recent-filter-label">Sort by</div>
      <button role="menuitemradio" aria-checked={sortMode==='recent'} onClick={()=>{setSortMode('recent');setFilterOpen(false);}}><span>Recent</span>{sortMode==='recent'&&<span aria-hidden="true">✓</span>}</button>
      <button role="menuitemradio" aria-checked={sortMode==='name'} onClick={()=>{setSortMode('name');setFilterOpen(false);}}><span>Name</span>{sortMode==='name'&&<span aria-hidden="true">✓</span>}</button>
      <div className="recent-filter-divider"/>
      <button role="menuitemcheckbox" aria-checked={pinnedOnly} onClick={()=>setPinnedOnly(value=>!value)}><span>Show pinned only</span><span aria-hidden="true">{pinnedOnly?'✓':''}</span></button>
    </div>, document.body)}
  </section>;
}

function App({ session, onSignOut }) {
  const isMaster = session.role === 'master_admin';
  const [signOutError, setSignOutError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const pageTitle = {chat:'Dash Chat', analytics:'Company Analytics', management:'Management access'};
  const [tab, setTab] = useState('chat');
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia('(max-width: 680px)').matches);
  const [brandPresent, setBrandPresent] = useState(sidebarOpen);
  const [palette, setPalette] = useState(false);
  const [paletteOrigin, setPaletteOrigin] = useState(null);
  const [paletteClosing, setPaletteClosing] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteChats, setPaletteChats] = useState([]);
  const [paletteChatsLoading, setPaletteChatsLoading] = useState(false);
  const [paletteSelectedIndex, setPaletteSelectedIndex] = useState(0);
  const [chatGeneration, setChatGeneration] = useState(0);
  const [backendOnline, setBackendOnline] = useState(null);
  const [activeChatId, setActiveChatId] = useState(() => new URLSearchParams(window.location.search).get('conversation'));
  const [activeThread, setActiveThread] = useState(null);
  const [threadLoading, setThreadLoading] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const activeChatIdRef = useRef(activeChatId);
  const openRequest = useRef(null);
  const palettePanelRef = useRef(null);
  const paletteAnimationRef = useRef(null);
  const paletteClosingRef = useRef(false);
  const paletteOpenRef = useRef(palette);
  const closePaletteRef = useRef(null);
  paletteOpenRef.current = palette;

  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 680px)');
    const onChange = event => { if (event.matches) setSidebarOpen(false); };
    mobile.addEventListener?.('change', onChange);
    return () => mobile.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    if (sidebarOpen) { setBrandPresent(true); return undefined; }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setBrandPresent(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setBrandPresent(false), 220);
    return () => window.clearTimeout(timer);
  }, [sidebarOpen]);

  useEffect(() => { const onKey = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='k') { event.preventDefault(); if (paletteOpenRef.current) closePaletteRef.current?.(); else { setPaletteOrigin(null); setPaletteQuery(''); setPaletteSelectedIndex(0); paletteClosingRef.current=false; setPaletteClosing(false); setPalette(true); } } if (event.key==='Escape') closePaletteRef.current?.(); }; window.addEventListener('keydown',onKey); return()=>window.removeEventListener('keydown',onKey); }, []);
  useEffect(() => {
    if (!palette) { setPaletteOrigin(null); setPaletteQuery(''); setPaletteSelectedIndex(0); setPaletteClosing(false); return undefined; }
    const controller = new AbortController();
    setPaletteChatsLoading(true);
    workspaceFetch('/api/v1/conversations', {signal:controller.signal})
      .then(async response => { if (!response.ok) throw new Error('Could not search conversations.'); return response.json(); })
      .then(items => { if (!controller.signal.aborted) setPaletteChats(items); })
      .catch(error => { if (error.name !== 'AbortError' && !controller.signal.aborted) setPaletteChats([]); })
      .finally(() => { if (!controller.signal.aborted) setPaletteChatsLoading(false); });
    return () => controller.abort();
  }, [palette]);
  useLayoutEffect(() => {
    const panel = palettePanelRef.current;
    if (!palette || !paletteOrigin || !panel || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = panel.getBoundingClientRect();
    const scaleX = Math.max(0.08, Math.min(1, paletteOrigin.width / target.width));
    const scaleY = Math.max(0.08, Math.min(1, paletteOrigin.height / target.height));
    panel.style.transformOrigin = 'top left';
    const animation = panel.animate([
      { opacity: 0.9, transform: `translate(${paletteOrigin.left - target.left}px, ${paletteOrigin.top - target.top}px) scale(${scaleX}, ${scaleY})`, borderRadius: '999px' },
      { opacity: 1, transform: 'translate(0, 0) scale(1, 1)', borderRadius: '28px' },
    ], { duration: 460, easing: 'cubic-bezier(.22, 1.12, .36, 1)', fill: 'both' });
    paletteAnimationRef.current = animation;
    return () => {
      animation.cancel();
      if (paletteAnimationRef.current === animation) paletteAnimationRef.current = null;
    };
  }, [palette, paletteOrigin]);
  useEffect(() => { let live=true; const check=()=>workspaceFetch('/api/v1/health',{signal:AbortSignal.timeout(1800)}).then(()=>live&&setBackendOnline(true)).catch(()=>live&&setBackendOnline(false)); check(); const timer=window.setInterval(check,12000); return()=>{live=false;window.clearInterval(timer);}; }, []);
  useEffect(() => {
    const onPopState = () => { const id = new URLSearchParams(window.location.search).get('conversation'); activeChatIdRef.current=id; setActiveChatId(id); setActiveThread(null); setChatGeneration(value=>value+1); };
    window.addEventListener('popstate', onPopState); return()=>window.removeEventListener('popstate',onPopState);
  }, []);
  useEffect(() => {
    if (!activeChatId || activeThread?.id === activeChatId) { setThreadLoading(false); return; }
    const controller = new AbortController(); openRequest.current?.abort(); openRequest.current=controller; setThreadLoading(true); setActiveThread(null);
    fetchChatJson(`/api/v1/conversations/${activeChatId}`,{signal:controller.signal,fetcher:workspaceFetch,fallback:'Could not open this conversation.'}).then(thread=>{if(!controller.signal.aborted)setActiveThread(thread);}).catch(error=>{if(error.name!=='AbortError'&&!controller.signal.aborted)setActiveThread({id:activeChatId,error:error.message});}).finally(()=>{if(!controller.signal.aborted)setThreadLoading(false);});
    return()=>controller.abort();
  }, [activeChatId, activeThread?.id]);

  const setRoute = id => { activeChatIdRef.current=id; const url = new URL(window.location.href); if (id) url.searchParams.set('conversation',id); else url.searchParams.delete('conversation'); window.history.pushState({},'',url); };
  const startNewChat = () => { openRequest.current?.abort(); setRoute(null); setActiveChatId(null); setActiveThread(null); setThreadLoading(false); setChatGeneration(value=>value+1); setTab('chat'); };
  const openChat = id => { if (id===activeChatId) { setTab('chat'); return; } openRequest.current?.abort(); setRoute(id); setActiveChatId(id); setActiveThread(null); setThreadLoading(true); setChatGeneration(value=>value+1); setTab('chat'); };
  const onConversationCreated = thread => { setRoute(thread.id); setActiveChatId(thread.id); setActiveThread(thread); setThreadLoading(false); setHistoryVersion(value=>value+1); };
  const onConversationDeleted = id => { if (activeChatIdRef.current===id) startNewChat(); };
  const closePalette = () => {
    if (!palette || paletteClosingRef.current) return;
    const animation = paletteAnimationRef.current;
    if (!paletteOrigin || !animation || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      paletteClosingRef.current = false;
      setPalette(false);
      return;
    }
    paletteClosingRef.current = true;
    setPaletteClosing(true);
    setPaletteQuery('');
    setPaletteSelectedIndex(0);
    requestAnimationFrame(() => {
      if (paletteAnimationRef.current !== animation) {
        paletteClosingRef.current = false;
        setPalette(false);
        return;
      }
      animation.reverse();
      animation.finished.then(() => {
        paletteClosingRef.current = false;
        setPalette(false);
      }).catch(() => {
        paletteClosingRef.current = false;
      });
    });
  };
  closePaletteRef.current = closePalette;
  const chooseTab = next => { setTab(next); closePalette(); };
  const openPaletteFromSearch = event => {
    const rect = event.currentTarget.getBoundingClientRect();
    paletteClosingRef.current = false;
    setPaletteClosing(false);
    setPaletteOrigin({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
    setPaletteQuery('');
    setPaletteSelectedIndex(0);
    setPalette(true);
  };
  const paletteMatches = useMemo(() => {
    const query = paletteQuery.trim().toLocaleLowerCase();
    if (!query) return [];
    const pages = [
      {kind:'page', id:'chat', title:'Dash Chat', type:'Page'},
      {kind:'page', id:'analytics', title:'Company Analytics', type:'Page'},
    ].filter(item => item.title.toLocaleLowerCase().includes(query));
    const conversations = paletteChats
      .filter(item => item.title.toLocaleLowerCase().includes(query))
      .map(item => ({kind:'chat', id:item.id, title:item.title, type:'Chat'}));
    return [...pages, ...conversations];
  }, [paletteQuery, paletteChats]);
  const selectPaletteMatch = item => {
    if (!item) return;
    closePalette();
    if (item.kind === 'chat') openChat(item.id);
    else chooseTab(item.id);
  };
  const handlePaletteKeyDown = event => {
    if (event.key === 'ArrowDown' && paletteMatches.length) {
      event.preventDefault();
      setPaletteSelectedIndex(index => (index + 1) % paletteMatches.length);
    } else if (event.key === 'ArrowUp' && paletteMatches.length) {
      event.preventDefault();
      setPaletteSelectedIndex(index => (index - 1 + paletteMatches.length) % paletteMatches.length);
    } else if (event.key === 'Enter' && paletteMatches.length) {
      event.preventDefault();
      selectPaletteMatch(paletteMatches[paletteSelectedIndex]);
    }
  };
  const initialMessages = activeThread?.messages?.map(message=>({role:message.role,text:message.content,sources:message.sources||[]})) || [];

  return <div className="app">
    <aside className={sidebarOpen?'sidebar':'sidebar is-collapsed'} id="workspace-sidebar">
      <div className="sidebar-garden"><GardenArt variant="sidebar" /></div>
      <div className="sidebar-heading"><button type="button" className="sidebar-toggle" aria-label={sidebarOpen?'Collapse sidebar':'Open sidebar'} title={sidebarOpen?'Collapse sidebar':'Open sidebar'} data-tooltip={sidebarOpen?'Collapse sidebar':'Open sidebar'} aria-controls="workspace-sidebar" aria-expanded={sidebarOpen} onClick={()=>setSidebarOpen(value=>!value)}><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/></svg></button>{(sidebarOpen||brandPresent)&&<div className="brand" aria-label="Dash Intelligence" aria-hidden={!sidebarOpen}><span className="brand-name">Dash Intelligence</span></div>}</div>
      <div className="sidebar-panel">
      <div className="workspace-label" aria-hidden="true">WORKSPACE</div>
      <nav aria-label="Main navigation">
        <button type="button" className="new-chat-button" aria-label="New chat" title="New chat" data-tooltip="New chat" onClick={startNewChat}><span aria-hidden="true">+</span><span className="nav-label">New chat</span></button>
        <button className={tab==='chat'?'nav active':'nav'} onClick={()=>chooseTab('chat')} aria-label="Dash Chat" title="Dash Chat" data-tooltip="Dash Chat" aria-current={tab==='chat'?'page':undefined}><Icon name="chat" size={18}/><span className="nav-label">Dash Chat</span></button>
        <button className={tab==='analytics'?'nav active':'nav'} onClick={()=>chooseTab('analytics')} aria-label="Company Analytics" title="Company Analytics" data-tooltip="Company Analytics" aria-current={tab==='analytics'?'page':undefined}><Icon name="chart" size={18}/><span className="nav-label">Company Analytics</span></button>
        {isMaster && <button type="button" className={tab==='management'?'nav active':'nav'} onClick={()=>chooseTab('management')}
          aria-label="Management access" title="Management access" data-tooltip="Management access"
          aria-current={tab==='management'?'page':undefined}><Icon name="lock" size={18}/><span className="nav-label">Management access</span></button>}
      </nav>
      <RecentChats activeId={activeChatId} refreshVersion={historyVersion} onSelect={openChat} onDeleted={onConversationDeleted}/>
      <div className="sidebar-bottom sidebar-utilities" aria-label="Workspace tools">
        <button type="button" className={`sidebar-utility-button${palette&&paletteOrigin&&!paletteClosing?' is-morph-origin':''}`} aria-label="Search" title="Search" data-tooltip="Search" onClick={openPaletteFromSearch}><Icon name="search" size={18}/><span className="nav-label">Search</span></button>
        <button type="button" className="sidebar-utility-button" aria-label="Notifications" title="Notifications" data-tooltip="Notifications"><Icon name="bell" size={18}/><span className="nav-label">Notifications</span></button>
      </div>
      </div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="breadcrumbs">Workspace <span>/</span> <strong>{pageTitle[tab]}</strong></div><div className="header-right"><span className={`connection-pill ${backendOnline===true?'is-online':backendOnline===false?'is-offline':''}`}><span/>{backendOnline===true?'Connected':backendOnline===false?'Offline':'Connecting'}</span><span className="demo-pill" title={session.email}>{session.company}</span>
        <div className="garden-toolbar-palette"><GardenPalette /></div>
        <GardenPalette compact />
        <button className="access-secondary workspace-signout" disabled={signingOut} onClick={async ()=>{
          setSigningOut(true);
          setSignOutError('');
          try { await onSignOut(); }
          catch (problem) { setSignOutError(problem.message); setSigningOut(false); }
        }}>Sign out</button></div></header>
      <div className="chat-container" hidden={tab!=='chat'}>{threadLoading ? <div className="thread-loading" role="status">Opening conversation…</div> : activeThread?.error ? <div className="thread-error" role="alert">{activeThread.error}<button onClick={()=>{setActiveThread(null);setThreadLoading(true);}}>Retry</button></div> : <Chat key={chatGeneration} conversationId={activeChatId} initialMessages={initialMessages} onConversationCreated={onConversationCreated} onConversationUpdated={()=>setHistoryVersion(value=>value+1)}/>}</div>
      {signOutError && <p className="chat-error" role="alert">{signOutError}</p>}
      {tab==='analytics'&&<Analytics/>}
      {isMaster&&tab==='management'&&<Management/>}
    </main>
    <div className="mobile-nav"><button className={tab==='chat'?'active':''} onClick={()=>chooseTab('chat')}><Icon name="chat"/><span>Chat</span></button><button className={tab==='analytics'?'active':''} onClick={()=>chooseTab('analytics')}><Icon name="chart"/><span>Analytics</span></button>{isMaster&&<button className={tab==='management'?'active':''} onClick={()=>chooseTab('management')}><Icon name="lock"/><span>Manage</span></button>}</div>
    {palette&&<div className={`palette-backdrop${paletteClosing?' is-closing':''}`} onMouseDown={closePalette}><div ref={palettePanelRef} className={`command-palette${paletteOrigin?' is-search-morph':''}`} role="dialog" aria-label="Search" onMouseDown={event=>event.stopPropagation()}><div className="palette-search"><Icon name="search" size={18}/><input autoFocus type="text" value={paletteQuery} onChange={event=>{if (!paletteClosingRef.current) { setPaletteQuery(event.target.value);setPaletteSelectedIndex(0); }}} onKeyDown={handlePaletteKeyDown} aria-label="Search chats and pages" placeholder="Search..."/></div>{paletteQuery.trim()&&<div className="palette-results" role="listbox" aria-label="Search results">{paletteChatsLoading&&paletteMatches.length===0&&<div className="palette-search-status">Searching…</div>}{!paletteChatsLoading&&paletteMatches.length===0&&<div className="palette-search-status">No results</div>}{paletteMatches.map((item,index)=><button key={`${item.kind}-${item.id}`} type="button" role="option" aria-selected={paletteSelectedIndex===index} className={paletteSelectedIndex===index?'is-selected':''} onMouseEnter={()=>setPaletteSelectedIndex(index)} onClick={()=>selectPaletteMatch(item)}><span className="palette-result-title">{item.title}</span><span className="palette-result-type">{item.type}</span></button>)}</div>}</div></div>}
  </div>;
}


createRoot(document.getElementById('root')).render(<GardenPaletteProvider><WorkspaceGate Workspace={App}/></GardenPaletteProvider>);
