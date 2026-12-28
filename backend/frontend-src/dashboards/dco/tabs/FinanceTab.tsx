/** Finance & Activity — tokens, earnings and payouts, and everything the officer has submitted. */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { financeApi } from '../api';
import DataTable, { type Column } from '../components/DataTable';
import EmptyState from '../components/EmptyState';
import EnejiLoader from '../components/EnejiLoader';
import ModalDrawer from '../components/ModalDrawer';
import SubTabs from '../components/SubTabs';
import { errorText, formatDate, formatDateTime, naira, text, titleCase, uid as newId } from '../lib/format';
import { useDco } from '../state/useDco';
import { useLoad } from '../state/useLoad';
import type { Dict, Submission, TokenPackage } from '../types';

type View = 'tokens' | 'earnings' | 'activity';
const statusTone = (status: string): string =>
  /approved|completed|paid|verified|success/.test(status) ? 'badge-green' : /reject|declin|fail|cancel/.test(status) ? 'badge-red' : 'badge-yellow';
const statusLabel = (status: string): string => titleCase(status === 'pending_approval' ? 'awaiting approval' : status || 'pending');

/* ── Tokens ─────────────────────────────────────────────────── */
function PurchaseDialog({ pkg, bank, onClose, onDone }: { pkg: TokenPackage; bank: Dict; onClose: () => void; onDone: () => void }) {
  const { toast } = useDco();
  const [intent, setIntent] = useState<Dict | null>(null);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const [proof, setProof] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    financeApi.purchaseIntent(pkg.key)
      .then((result) => { if (live) { setIntent(result); setReference(text(result.reference)); } })
      .catch((failure) => { if (live) setError(errorText(failure, 'The purchase could not be started.')); });
    return () => { live = false; };
  }, [pkg.key]);

  const details = Object.entries((intent?.bank_details as Dict) ?? bank ?? {}).filter(([, value]) => text(value));
  const pickProof = (event: Event) => {
    const file = (event.currentTarget as HTMLInputElement).files?.[0] ?? null;
    if (file && !/^(image\/(jpeg|png)|application\/pdf)$/.test(file.type)) { toast('Upload a JPG, PNG or PDF receipt.', 'warning'); return; }
    if (file && file.size > 10 * 1024 * 1024) { toast('The receipt must be 10 MB or smaller.', 'warning'); return; }
    setProof(file);
  };
  const submit = async (event: Event) => {
    event.preventDefault();
    if (busy || !intent) return;
    if (!reference.trim()) { toast('Enter the transfer reference.', 'warning'); return; }
    if (!proof) { toast('Attach your payment receipt.', 'warning'); return; }
    setBusy(true);
    try {
      await financeApi.purchase(pkg.key, reference.trim(), text(intent.intent_id), proof);
      toast('Receipt submitted. Your tokens are added once the admin confirms the payment.', 'success', 7000);
      onDone();
    } catch (failure) { toast(errorText(failure, 'The receipt could not be submitted.'), 'error'); } finally { setBusy(false); }
  };

  return (
    <ModalDrawer title={<><i class="fas fa-university" aria-hidden="true"></i> Buy {pkg.total_tokens} Token{pkg.total_tokens === 1 ? '' : 's'}</>} onClose={onClose} width={520} dismissOnBackdrop={false}>
      {error ? <EmptyState tone="error" compact title={error} /> : !intent ? <EnejiLoader variant="inline" label="Preparing your purchase…" /> : (
        <form onSubmit={submit} noValidate>
          <p class="info-note"><i class="fas fa-circle-info" aria-hidden="true"></i> Transfer <strong>{naira(pkg.price)}</strong> to the account below, then upload the receipt.</p>
          {details.length ? (
            <dl class="kv-grid">
              {details.map(([key, value]) => [<dt class="kv-k" key={`${key}-k`}>{titleCase(key)}</dt>, <dd class="kv-v" key={`${key}-v`}>{String(value)}</dd>])}
              <dt class="kv-k">Payment reference</dt><dd class="kv-v dc-mono">{text(intent.reference)}</dd>
            </dl>
          ) : <EmptyState compact tone="error" title="Bank details are not available" hint="Contact support before making a transfer." />}
          <div class="form-group"><label for="dc-buy-ref">Transfer reference</label><input id="dc-buy-ref" value={reference} maxLength={80} onInput={(event) => setReference(event.currentTarget.value)} required /></div>
          <div class="form-group"><label for="dc-buy-proof">Payment receipt (JPG, PNG or PDF · up to 10 MB)</label><input id="dc-buy-proof" type="file" accept="image/jpeg,image/png,application/pdf" onChange={pickProof} required /></div>
          <div class="btn-row">
            <button type="button" class="btn btn-outline" onClick={onClose} disabled={busy}>Cancel</button>
            <button type="submit" class="btn btn-primary" disabled={busy || !details.length}>{busy ? <><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Submitting…</> : 'Submit receipt'}</button>
          </div>
        </form>
      )}
    </ModalDrawer>
  );
}

const TX_COLUMNS: Column<Dict>[] = [
  { key: 'date', header: 'Date', render: (t) => formatDateTime(t.date || t.created_at) || '—' },
  { key: 'activity', header: 'Activity', render: (t) => text(t.activity || t.description || t.reason) || titleCase(t.type) || '—' },
  { key: 'ref', header: 'Reference', render: (t) => <span class="dc-mono">{text(t.reference) || '—'}</span> },
  { key: 'tokens', header: 'Tokens', render: (t) => { const n = Number(t.tokens ?? t.amount_tokens ?? 0); return <span class={n < 0 ? 'token-debit' : 'token-credit'}>{t.type === 'purchase' && !n ? `${t.requested_tokens ?? 0} requested` : n}</span>; } },
  { key: 'amount', header: 'Amount', render: (t) => (t.amount ? naira(t.amount) : '—') },
  { key: 'status', header: 'Status', render: (t) => <span class={`badge ${statusTone(text(t.status).toLowerCase())}`}>{statusLabel(text(t.status).toLowerCase())}</span> },
];

function Tokens() {
  const { uid, reload } = useDco();
  const info = useLoad((signal) => financeApi.tokenInfo(signal), []);
  const history = useLoad((signal) => financeApi.transactions(uid, 1, signal).then(async (first) => {
    // The history table pages locally, so every page is fetched once.
    const items = [...(first.items ?? [])];
    for (let page = 2; page <= Math.min(first.totalPages ?? 1, 20); page += 1) items.push(...((await financeApi.transactions(uid, page, signal)).items ?? []));
    return items;
  }), [uid]);
  const [buying, setBuying] = useState<TokenPackage | null>(null);
  const packages = info.data?.packages ?? [];

  if (info.loading && !info.data) return <EnejiLoader label="Loading tokens…" />;
  if (info.error && !info.data) return <div class="card"><EmptyState tone="error" title="Tokens could not be loaded" onRetry={info.reload} /></div>;
  return (
    <div>
      {buying ? <PurchaseDialog pkg={buying} bank={info.data?.bank_details ?? {}} onClose={() => setBuying(null)} onDone={() => { setBuying(null); history.reload(); info.reload(); void reload(['metrics']); }} /> : null}
      <div class="token-balance-card">
        <div class="token-balance-amount">{info.data?.balance ?? 0}</div>
        <div class="token-balance-label">Token Balance</div>
        {info.data?.expiry ? <div style="font-size:.72rem;opacity:.75;margin-top:2px;">Valid until {formatDate(info.data.expiry)}</div> : null}
      </div>
      <div class="card">
        <div class="card-title"><i class="fas fa-shopping-cart" aria-hidden="true"></i> Purchase Tokens</div>
        <p class="dc-muted" style="margin-bottom:.75rem;">Tokens are used when you register a player or club, or update a player's bio. Choose a package to pay by bank transfer.</p>
        {packages.length ? (
          <div class="token-packages">
            {packages.map((pkg) => (
              <button type="button" key={pkg.key} class="token-pkg" onClick={() => setBuying(pkg)} aria-label={`Buy ${pkg.total_tokens} tokens for ${naira(pkg.price)}`}>
                <div class="pkg-tokens">{pkg.tokens}</div>
                <div class="pkg-unit">Token{pkg.tokens > 1 ? 's' : ''}{pkg.label ? ` · ${pkg.label}` : ''}</div>
                <div class="pkg-price">{naira(pkg.price)}</div>
                {pkg.bonus_tokens ? <div class="pkg-bonus">+{pkg.bonus_tokens} bonus</div> : null}
              </button>
            ))}
          </div>
        ) : <EmptyState compact icon="fa-tags" title="No token packages are available right now" hint="Packages are set by the platform and appear here as soon as they are available." />}
      </div>
      <div class="card">
        <div class="card-title"><i class="fas fa-receipt" aria-hidden="true"></i> Token History</div>
        {history.error && !history.data ? <EmptyState tone="error" title="Token history could not be loaded" onRetry={history.reload} />
          : history.loading && !history.data ? <EnejiLoader variant="inline" label="Loading history…" />
          : <DataTable caption="Token transactions" columns={TX_COLUMNS} rows={history.data ?? []} pageSize={10} tableClass="dc-table"
              rowKey={(t, index) => String(t.id || t._id || t.reference || index)} emptyIcon="fa-receipt" emptyTitle="No token transactions yet" />}
      </div>
    </div>
  );
}

/* ── Earnings & payouts ─────────────────────────────────────── */
const ACTIVITY_COLUMNS: Column<Dict>[] = [
  { key: 'date', header: 'Date', render: (a) => formatDate(a.date) || '—' },
  { key: 'match', header: 'Match', render: (a) => text(a.match).replace(/^vs$/, '') || '—' },
  { key: 'entity', header: 'Tracked', render: (a) => text(a.entity) || '—' },
  { key: 'category', header: 'Category', render: (a) => titleCase(a.category) || '—' },
  { key: 'amount', header: 'Amount', render: (a) => naira(a.amount) },
  { key: 'status', header: 'Status', render: (a) => <span class={`badge ${statusTone(text(a.status).toLowerCase())}`}>{statusLabel(text(a.status).toLowerCase())}</span> },
];
const PAYOUT_COLUMNS: Column<Dict>[] = [
  { key: 'date', header: 'Requested', render: (p) => formatDateTime(p.created_at) || '—' },
  { key: 'ref', header: 'Reference', render: (p) => <span class="dc-mono">{text(p.reference) || '—'}</span> },
  { key: 'amount', header: 'Amount', render: (p) => naira(p.amount) },
  { key: 'account', header: 'Account', render: (p) => [text(p.bank_name), text(p.account_number)].filter(Boolean).join(' · ') || '—' },
  { key: 'status', header: 'Status', render: (p) => <span class={`badge ${statusTone(text(p.status).toLowerCase())}`}>{statusLabel(text(p.status).toLowerCase())}</span> },
];

function Earnings({ active }: { active: boolean }) {
  const { uid, toast, goTab } = useDco();
  const earnings = useLoad((signal) => financeApi.earnings(uid, signal), [uid]);
  const payouts = useLoad((signal) => financeApi.payouts(uid, signal), [uid]);
  const account = useLoad((signal) => financeApi.withdrawalAccount(uid, signal), [uid]);
  // A bank account saved on the Account tab counts here straight away.
  useEffect(() => { if (active) account.reload(); }, [active]);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(newId);

  if (earnings.loading && !earnings.data) return <EnejiLoader label="Loading earnings…" />;
  if (earnings.error && !earnings.data) return <div class="card"><EmptyState tone="error" title="Earnings could not be loaded" onRetry={earnings.reload} /></div>;
  const data = earnings.data ?? {};
  const requested = (payouts.data?.requests ?? []).filter((p) => /pending|processing/.test(text(p.status).toLowerCase())).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const available = Math.max(0, (Number(data.available_amount) || 0) - requested);
  const hasAccount = !!text(account.data?.account_number);
  const rates = Object.entries((data.rates as Dict) ?? {});

  const request = async (event: Event) => {
    event.preventDefault();
    const value = Number(amount);
    if (busy) return;
    if (!Number.isFinite(value) || value <= 0) { toast('Enter the amount you want to withdraw.', 'warning'); return; }
    if (value > available) { toast(`You can request up to ${naira(available)}.`, 'warning'); return; }
    setBusy(true);
    try {
      const result = await financeApi.requestPayout(uid, value, key);
      toast(`Payout requested. Reference ${text(result.reference)}.`, 'success', 7000);
      setAmount(''); setKey(newId()); payouts.reload(); earnings.reload();
    } catch (error) { toast(errorText(error, 'The payout could not be requested.'), 'error'); } finally { setBusy(false); }
  };

  return (
    <div>
      <div class="metrics-grid dc-metrics">
        <div class="metric-card"><div class="metric-val">{naira(data.total_earnings)}</div><div class="metric-lbl">Total earned</div></div>
        <div class="metric-card"><div class="metric-val">{naira(available)}</div><div class="metric-lbl">Available to withdraw</div></div>
        <div class="metric-card"><div class="metric-val">{naira(requested)}</div><div class="metric-lbl">Payouts in progress</div></div>
        <div class="metric-card"><div class="metric-val">{naira(data.paid_amount)}</div><div class="metric-lbl">Paid out</div></div>
      </div>
      <div class="card">
        <div class="card-title"><i class="fas fa-money-bill-transfer" aria-hidden="true"></i> Request a Payout</div>
        {account.error ? <EmptyState tone="error" compact title="Your withdrawal account could not be loaded" onRetry={account.reload} />
          : !hasAccount ? <EmptyState compact icon="fa-building-columns" title="No withdrawal account on file" hint="Add your bank account before requesting a payout."><button type="button" class="btn btn-sm btn-outline" style="margin-top:.5rem;" onClick={() => goTab('account', 'bank')}>Add bank account</button></EmptyState>
          : (
            <form onSubmit={request} noValidate>
              <dl class="kv-grid"><dt class="kv-k">Bank</dt><dd class="kv-v">{text(account.data?.bank_name) || '—'}</dd><dt class="kv-k">Account</dt><dd class="kv-v dc-mono">{text(account.data?.account_number)}</dd><dt class="kv-k">Name</dt><dd class="kv-v">{text(account.data?.account_name) || '—'}</dd></dl>
              <div class="form-row">
                <div class="form-group"><label for="dc-payout-amount">Amount (₦) — up to {naira(available)}</label><input id="dc-payout-amount" type="number" inputMode="decimal" min="1" max={available} step="0.01" value={amount} onInput={(event) => setAmount(event.currentTarget.value)} /></div>
              </div>
              <button type="submit" class="btn btn-primary" disabled={busy || available <= 0}>{busy ? <><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Requesting…</> : 'Request payout'}</button>
            </form>
          )}
      </div>
      <div class="card">
        <div class="card-title"><i class="fas fa-list-check" aria-hidden="true"></i> Earning Activity {data.tier ? <span class="badge badge-blue">Tier {String(data.tier)}</span> : null}</div>
        <DataTable caption="Earning activity" columns={ACTIVITY_COLUMNS} rows={(data.activities as Dict[]) ?? []} pageSize={10} tableClass="dc-table"
          rowKey={(_a, index) => index} emptyIcon="fa-sack-dollar" emptyTitle="No earnings yet" emptyHint="Approved submissions appear here with the amount earned." />
        {rates.length ? <p class="dc-muted" style="margin-top:.75rem;">Your rates: {rates.map(([name, value]) => `${titleCase(name)} ${naira(value)}`).join(' · ')}</p> : null}
      </div>
      <div class="card">
        <div class="card-title"><i class="fas fa-clock-rotate-left" aria-hidden="true"></i> Payout History</div>
        {payouts.error && !payouts.data ? <EmptyState tone="error" title="Payouts could not be loaded" onRetry={payouts.reload} />
          : <DataTable caption="Payout requests" columns={PAYOUT_COLUMNS} rows={payouts.data?.requests ?? []} pageSize={10} tableClass="dc-table"
              rowKey={(p, index) => String(p._id || p.reference || index)} emptyIcon="fa-money-check" emptyTitle="No payout requests yet" />}
      </div>
    </div>
  );
}

/* ── Submission history ─────────────────────────────────────── */
function Activity() {
  const { uid, goTab } = useDco();
  const [status, setStatus] = useState('');
  const [entity, setEntity] = useState('');
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => { const timer = window.setTimeout(() => { setTerm(search.trim()); setPage(1); }, 350); return () => window.clearTimeout(timer); }, [search]);
  const summary = useLoad((signal) => financeApi.submissionSummary(uid, signal), [uid]);
  const list = useLoad((signal) => financeApi.submissions(uid, { page, status, entity, search: term }, signal), [uid, page, status, entity, term]);
  const rows = list.data?.items ?? [];
  const pages = list.data?.totalPages ?? 1;
  const totals = summary.data ?? {};

  const columns = useMemo<Column<Submission>[]>(() => [
    { key: 'date', header: 'Submitted', render: (s) => formatDateTime(s.submitted_at) || '—' },
    { key: 'kind', header: 'Type', render: (s) => <span class={`dc-kind dc-kind--${s.entity_type}`}><i class={`fas ${s.entity_type === 'club' ? 'fa-shield-halved' : 'fa-person-running'}`} aria-hidden="true"></i> {s.tracking_type === 'reason' ? 'Not tracked' : s.entity_type === 'club' ? 'Club match' : 'Player'}</span> },
    { key: 'what', header: 'Tracked', render: (s) => (s.entity_type === 'club' ? `${text(s.home_team) || 'Home'} ${s.home_score ?? '–'} : ${s.away_score ?? '–'} ${text(s.away_team) || 'Away'}` : text(s.player_name) || '—') },
    { key: 'match', header: 'Match', render: (s) => (s.entity_type === 'club' ? formatDate(s.match_date) || '—' : [text(s.home_team), text(s.away_team)].filter(Boolean).join(' vs ') || '—') },
    { key: 'events', header: 'Events', render: (s) => (s.tracking_type === 'reason' ? '—' : s.event_count ?? 0) },
    { key: 'status', header: 'Status', render: (s) => <span class={`badge ${statusTone(s.status)}`} title={text(s.rejection_reason || s.reason)}>{statusLabel(s.status)}</span> },
  ], []);

  return (
    <div>
      <div class="metrics-grid dc-metrics">
        <div class="metric-card"><div class="metric-val">{totals.total ?? '—'}</div><div class="metric-lbl">Submissions</div></div>
        <div class="metric-card"><div class="metric-val">{totals.approved ?? '—'}</div><div class="metric-lbl">Approved</div></div>
        <div class="metric-card"><div class="metric-val">{totals.pending ?? '—'}</div><div class="metric-lbl">Awaiting approval</div></div>
        <div class="metric-card"><div class="metric-val">{totals.needs_action ?? '—'}</div><div class="metric-lbl">Sent back</div></div>
        <div class="metric-card"><div class="metric-val">{totals.total ? `${totals.approval_rate}%` : '—'}</div><div class="metric-lbl">Approval rate</div></div>
      </div>
      <div class="card">
        <div class="card-title"><i class="fas fa-folder-open" aria-hidden="true"></i> Submission History</div>
        <div class="dc-filters">
          <label class="sr-only" for="dc-sub-search">Search submissions</label>
          <input id="dc-sub-search" type="search" placeholder="Search player, club or match…" value={search} onInput={(event) => setSearch(event.currentTarget.value)} />
          <select class="dc-select" aria-label="Status" value={status} onChange={(event) => { setStatus(event.currentTarget.value); setPage(1); }}>
            <option value="">All statuses</option><option value="approved">Approved</option><option value="pending_approval">Awaiting approval</option><option value="rejected">Sent back</option>
          </select>
          <select class="dc-select" aria-label="Type" value={entity} onChange={(event) => { setEntity(event.currentTarget.value); setPage(1); }}>
            <option value="">Players and clubs</option><option value="player">Players</option><option value="club">Club matches</option>
          </select>
        </div>
        {list.error && !list.data ? <EmptyState tone="error" title="Submissions could not be loaded" onRetry={list.reload} />
          : list.loading && !list.data ? <EnejiLoader variant="inline" label="Loading submissions…" />
          : <DataTable caption="Stats submissions" columns={columns} rows={rows} tableClass="dc-table" rowKey={(s, index) => s._id || index}
              emptyIcon="fa-folder-open" emptyTitle="No submissions found" emptyHint="Stats you submit from the tracker are listed here with their approval status." />}
        {pages > 1 ? (
          <div class="pagination" role="navigation" aria-label="Submission pages">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        ) : null}
        {rows.some((s) => s.status === 'rejected') ? <p class="info-note" style="margin-top:.75rem;"><i class="fas fa-circle-info" aria-hidden="true"></i> Work that was sent back can be tracked and submitted again from <button type="button" class="dc-link" onClick={() => goTab('assignments')}>Assignments</button>.</p> : null}
      </div>
    </div>
  );
}

export default function FinanceTab({ active }: { active: boolean }) {
  const { requestedSubTab } = useDco();
  const [view, setView] = useState<View>('tokens');
  useEffect(() => { if (active && requestedSubTab && ['tokens', 'earnings', 'activity'].includes(requestedSubTab)) setView(requestedSubTab as View); }, [active, requestedSubTab]);
  return (
    <div>
      <SubTabs label="Finance sections" maxWidth={560} active={view} onChange={setView} items={[
        { id: 'tokens', label: 'Tokens', icon: 'fa-coins' },
        { id: 'earnings', label: 'Earnings & Payouts', icon: 'fa-sack-dollar' },
        { id: 'activity', label: 'Submissions', icon: 'fa-folder-open' },
      ]} />
      {view === 'tokens' ? <Tokens /> : view === 'earnings' ? <Earnings active={active} /> : <Activity />}
    </div>
  );
}
