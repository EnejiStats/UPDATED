/** Support — open a ticket with the EnejiStats team and continue the conversation. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { supportApi } from '../api';
import EmptyState from '../components/EmptyState';
import EnejiLoader from '../components/EnejiLoader';
import { errorText, formatDateTime, text, timeAgo } from '../lib/format';
import { useDco } from '../state/useDco';
import { useLoad } from '../state/useLoad';
import type { SupportTicket } from '../types';

const REASONS = ['Assignment problem', 'Stats tracker problem', 'Player or club registration', 'Tokens or payment', 'Payout', 'Account or profile', 'Other'];
const ticketId = (ticket: SupportTicket): string => text(ticket.ticket_id) || text(ticket._id);

function Conversation({ ticket, onBack }: { ticket: SupportTicket; onBack: () => void }) {
  const { toast } = useDco();
  const id = ticketId(ticket);
  const chat = useLoad((signal) => supportApi.messages(id, signal), [id]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const messages = chat.data?.messages ?? [];
  const closed = /closed|resolved/i.test(text(ticket.status));

  // New replies from the support team are picked up while the conversation is open.
  useEffect(() => { const timer = window.setInterval(() => { if (!document.hidden) chat.reload(); }, 15000); return () => window.clearInterval(timer); }, [id]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length]);

  const send = async (event: Event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending) return;
    setSending(true);
    try { await supportApi.send(id, message); setDraft(''); chat.reload(); }
    catch (error) { toast(errorText(error, 'Your message could not be sent.'), 'error'); } finally { setSending(false); }
  };

  return (
    <div class="card">
      <div class="support-ticket-head">
        <button type="button" class="btn btn-sm btn-outline" onClick={onBack}><i class="fas fa-arrow-left" aria-hidden="true"></i> All tickets</button>
        <div><strong>{text(ticket.reason) || 'Support request'}</strong> <span class="dc-mono">{id}</span> <span class={`badge ${closed ? 'badge-green' : 'badge-yellow'}`}>{text(ticket.status) || 'open'}</span></div>
      </div>
      <div class="chat-window" role="log" aria-live="polite" aria-label="Conversation">
        <div class="chat-msg user"><div class="chat-msg-bubble">{text(ticket.message) || '—'}</div><div class="chat-msg-meta">You · {formatDateTime(ticket.created_at)}</div></div>
        {chat.loading && !chat.data ? <EnejiLoader variant="inline" label="Loading conversation…" /> : null}
        {chat.error && !chat.data ? <EmptyState tone="error" compact title="The conversation could not be loaded" onRetry={chat.reload} /> : null}
        {messages.map((message, index) => {
          const mine = !/admin|agent|support|cc|staff/i.test(text(message.sender));
          return (
            <div key={index} class={`chat-msg ${mine ? 'user' : 'agent'}`}>
              <div class="chat-msg-bubble">{text(message.message || message.text)}</div>
              <div class="chat-msg-meta">{mine ? 'You' : 'EnejiStats Support'} · {timeAgo(message.created_at)}</div>
            </div>
          );
        })}
        <div ref={end}></div>
      </div>
      {closed ? <div class="chat-system">This ticket is closed. Open a new ticket if you still need help.</div> : (
        <form class="chat-input-row" onSubmit={send}>
          <label class="sr-only" for="dc-chat-input">Your message</label>
          <input id="dc-chat-input" class="chat-input" value={draft} maxLength={1000} placeholder="Type your message…" onInput={(event) => setDraft(event.currentTarget.value)} />
          <button type="submit" class="chat-send-btn" disabled={sending || !draft.trim()} aria-label="Send message"><i class={`fas ${sending ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`} aria-hidden="true"></i></button>
        </form>
      )}
    </div>
  );
}

export default function SupportTab(_props: { active: boolean }) {
  const { toast } = useDco();
  const tickets = useLoad((signal) => supportApi.tickets(signal), []);
  const [reason, setReason] = useState(REASONS[0]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<SupportTicket | null>(null);
  const list = tickets.data?.tickets ?? [];

  const create = async (event: Event) => {
    event.preventDefault();
    if (busy) return;
    if (message.trim().length < 10) { toast('Describe the problem in at least 10 characters.', 'warning'); return; }
    setBusy(true);
    try {
      await supportApi.open(reason, message.trim());
      setMessage('');
      tickets.reload();
      toast('Your ticket was sent to EnejiStats Support.', 'success');
    } catch (error) { toast(errorText(error, 'Your ticket could not be sent.'), 'error'); } finally { setBusy(false); }
  };

  if (open) return <Conversation ticket={open} onBack={() => { setOpen(null); tickets.reload(); }} />;

  return (
    <div>
      <div class="card">
        <div class="card-title"><i class="fas fa-headset" aria-hidden="true"></i> Contact Support</div>
        <form onSubmit={create} noValidate>
          <div class="form-group">
            <label for="dc-support-reason">What do you need help with?</label>
            <select id="dc-support-reason" class="dc-select ticket-reason-select" value={reason} onChange={(event) => setReason(event.currentTarget.value)}>
              {REASONS.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
          <div class="form-group">
            <label for="dc-support-message">Describe the problem</label>
            <textarea id="dc-support-message" rows={4} maxLength={1500} value={message} placeholder="Include the match, player or reference number if there is one." onInput={(event) => setMessage(event.currentTarget.value)}></textarea>
          </div>
          <button type="submit" class="btn btn-primary" disabled={busy}>{busy ? <><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Sending…</> : <><i class="fas fa-paper-plane" aria-hidden="true"></i> Send to Support</>}</button>
        </form>
      </div>

      <div class="card">
        <div class="card-title"><i class="fas fa-ticket" aria-hidden="true"></i> Your Tickets</div>
        {tickets.loading && !tickets.data ? <EnejiLoader variant="inline" label="Loading tickets…" />
          : tickets.error && !tickets.data ? <EmptyState tone="error" title="Tickets could not be loaded" onRetry={tickets.reload} />
          : list.length === 0 ? <EmptyState icon="fa-inbox" title="No support tickets yet" />
          : list.map((ticket) => (
            <button type="button" key={ticketId(ticket)} class="support-ticket" onClick={() => setOpen(ticket)}>
              <span class="support-ticket__main">
                <strong>{text(ticket.reason) || 'Support request'}</strong> <span class="dc-mono">{ticketId(ticket)}</span>
                <span class="support-ticket__last">{text(ticket.message)}</span>
              </span>
              <span class="support-ticket__side">
                <span class={`badge ${/closed|resolved/i.test(text(ticket.status)) ? 'badge-green' : 'badge-yellow'}`}>{text(ticket.status) || 'open'}</span>
                <span class="support-ticket__time">{timeAgo(ticket.created_at)}</span>
              </span>
            </button>
          ))}
      </div>
    </div>
  );
}
