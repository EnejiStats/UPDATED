// @ts-nocheck — ported from the original EnejiStats dashboard; logic preserved line for line.
/** Match Centre — recent results with per-match stat matrix, filters and pagination. */
import { useState, useMemo } from 'preact/hooks';
import {
  RESULTS_PER_PAGE, lc, uniq, fmtDate,
} from './logic';
import {
  EmptyState,
} from './ui';

/* ═══════════════════════════════════════════════════════════
   MATCH STATS MATRIX & RECENT RESULTS
═══════════════════════════════════════════════════════════ */
export const STAT_SCHEMA = [
  { id: 'attack', title: 'ATTACK', fields: [
    ['goals', 'Goals'], ['assists', 'Assists'], ['shots_on_target', 'Shots On Target'], ['shots_off_target', 'Shots Off Target'],
    ['successful_dribbles', 'Succ. Dribbles'], ['unsuccessful_dribbles', 'Unsucc. Dribbles'],
    ['successful_crosses', 'Succ. Crosses'], ['unsuccessful_crosses', 'Unsucc. Crosses'], ['fouls_won', 'Fouls Won'] ] },
  { id: 'teamPlay', title: 'TEAM PLAY', fields: [
    ['successful_short_passes', 'Succ. Short Pass'], ['unsuccessful_short_passes', 'Unsucc. Short Pass'],
    ['successful_long_passes', 'Succ. Long Pass'], ['unsuccessful_long_passes', 'Unsucc. Long Pass'],
    ['passes', 'Total Passes', ['successful_short_passes', 'unsuccessful_short_passes', 'successful_long_passes', 'unsuccessful_long_passes']], ['dispossessed', 'Dispossessed'] ] },
  { id: 'defence', title: 'DEFENCE', fields: [
    ['tackles_won', 'Tackles Won'], ['tackles_lost', 'Tackles Lost'], ['interceptions', 'Interceptions'], ['clearances', 'Clearances'],
    ['aerial_duels_won', 'Aerial Duels Won'], ['aerial_duels_lost', 'Aerial Duels Lost'] ] },
  { id: 'goalkeeping', title: 'GOALKEEPING', fields: [['saves', 'Saves'], ['goals_conceded', 'Goals Conceded'], ['clean_sheets', 'Clean Sheets'], ['penalty_saves', 'Penalty Saves']] },
  { id: 'discipline', title: 'DISCIPLINE', fields: [['yellow_cards', 'Yellow Cards'], ['red_cards', 'Red Cards'], ['fouls_given', 'Fouls Given'], ['offsides', 'Offsides']] },
];
/** A field with a components list is the sum of those stats. */
export const statValue = (stats, [key, , components]) => (components ? components.reduce((a, c) => a + (Number(stats?.[c]) || 0), 0) : stats?.[key] || 0);
export const RESULT_GROUPS = { W: ['W', 'WIN'], L: ['L', 'LOSS'], D: ['D', 'DRAW'] };
export const resultClass = (r) => (RESULT_GROUPS.W.includes(String(r).toUpperCase()) ? 'result-w' : RESULT_GROUPS.L.includes(String(r).toUpperCase()) ? 'result-l' : 'result-d');
export const perfClass = (s) => (s >= 7 ? 'ps-great' : s >= 5 ? 'ps-good' : 'ps-low');
export const perfBadge = (score) => {
  const n = Number(score);
  if (!n) return null;
  const [bg, color] = n >= 7 ? ['#dcfce7', '#166534'] : n >= 5 ? ['#fef9c3', '#854d0e'] : ['#fee2e2', '#991b1b'];
  return { label: `Perf: ${n.toFixed(1)}/10`, bg, color };
};

export function MatrixCard({ title, badge, stats, goalBreakdown }) {
  const allZero = STAT_SCHEMA.every((cat) => cat.fields.every((f) => statValue(stats, f) === 0));
  return <div class="matrix-card">
      <div class="matrix-card-hd">
        <div class="matrix-card-title">{title}</div>
        {badge ? <span class="matrix-badge" style={{ background: badge.bg, color: badge.color, borderColor: badge.bg }}>{badge.label}</span> : null}
      </div>
      <div class="matrix-card-body">
        {STAT_SCHEMA.map((cat) => <div key={cat.id} class={`category-block category-${cat.id}`}>
            <div class="cat-chip">{cat.title}</div>
            <div class="fields-grid">{cat.fields.map((f) => <div key={f[0]} class="stat-field"><span class="label">{f[1]}</span><span class="value">{statValue(stats, f)}</span></div>)}</div>
            {cat.id === 'attack' && goalBreakdown ? <div class="goal-breakdown">
                <div class="goal-breakdown-title"><i class="fas fa-futbol"></i> Goal Breakdown</div>
                <div class="goal-breakdown-cells">{[['Header', 'header'], ['Shot', 'shot'], ['Penalty', 'penalty']].map(([label, k]) => <div key={k} class="goal-breakdown-cell"><strong>{goalBreakdown[k] || 0}</strong><span>{label}</span></div>)}</div>
              </div> : null}
          </div>)}
        {allZero ? <EmptyState icon="fa-chart-bar" text="No stats data yet" /> : null}
      </div>
    </div>;
}

export const EMPTY_FILTER = { result: 'all', search: '', from: '', to: '', competition: 'all' };
export function ResultsCard({ matches }) {
  const [filter, setFilter] = useState(EMPTY_FILTER);
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(null);
  const patchFilter = (p) => { setFilter((f) => ({ ...f, ...p })); setPage(1); };
  const dateOf = (m) => String(m.date || m.match_date || '').slice(0, 10);
  const competitions = useMemo(() => uniq(matches.map((m) => m.competition)).sort((a, b) => String(a).localeCompare(String(b))), [matches]);
  const filtered = useMemo(() => matches.filter((m) => {
    if (filter.result !== 'all' && !RESULT_GROUPS[filter.result].includes(String(m.result || '').toUpperCase())) return false;
    const q = lc(filter.search);
    if (q && ![m.home_team, m.away_team, m.competition, m.match_id, m._id, m.venue, m.stadium].some((x) => lc(x).includes(q))) return false;
    const date = dateOf(m);
    if (filter.from && date && date < filter.from) return false;
    if (filter.to && date && date > filter.to) return false;
    return filter.competition === 'all' || String(m.competition || '') === filter.competition;
  }).sort((a, b) => dateOf(b).localeCompare(dateOf(a))), [matches, filter]);
  const pages = Math.max(1, Math.ceil(filtered.length / RESULTS_PER_PAGE));
  const safePage = Math.min(page, pages);
  const paged = filtered.slice((safePage - 1) * RESULTS_PER_PAGE, safePage * RESULTS_PER_PAGE);
  const summary = useMemo(() => {
    const s = { W: 0, D: 0, L: 0, goals: 0, assists: 0, perf: 0, rated: 0 };
    filtered.forEach((m) => {
      const r = String(m.result || '').toUpperCase();
      Object.keys(RESULT_GROUPS).forEach((k) => { if (RESULT_GROUPS[k].includes(r)) s[k] += 1; });
      s.goals += Number(m.stats?.goals) || 0; s.assists += Number(m.stats?.assists) || 0;
      const p = Number(m.performance_score); if (p) { s.perf += p; s.rated += 1; }
    });
    return s;
  }, [filtered]);

  return <section id="mc-card-history" class="card" aria-labelledby="mc-title-history">
      <div class="card-title"><span id="mc-title-history"><i class="fas fa-flag-checkered"></i> Recent Match Results</span><span class="mc-pill mc-pill-green">{filtered.length}</span></div>
      {matches.length ? <div class="mc-filter-grid">
          <input class="mc-search" type="search" aria-label="Search match results" placeholder="Search teams, competition, venue or reference…" value={filter.search} onInput={(e) => patchFilter({ search: e.target.value })} />
          <select aria-label="Filter by result" value={filter.result} onChange={(e) => patchFilter({ result: e.target.value })}><option value="all">All results</option><option value="W">Wins</option><option value="D">Draws</option><option value="L">Losses</option></select>
          <select aria-label="Filter by competition" value={filter.competition} onChange={(e) => patchFilter({ competition: e.target.value })}><option value="all">All competitions</option>{competitions.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          <label class="mc-datef">From <input type="date" aria-label="From date" value={filter.from} onChange={(e) => patchFilter({ from: e.target.value })} /></label>
          <label class="mc-datef">To <input type="date" aria-label="To date" value={filter.to} min={filter.from || undefined} onChange={(e) => patchFilter({ to: e.target.value })} /></label>
          <button type="button" onClick={() => { setFilter(EMPTY_FILTER); setPage(1); }}>Clear filters</button>
        </div> : null}
      {filtered.length ? <div class="mc-stat-strip" aria-label="Summary of the matches shown">
          <div class="mc-stat"><strong>{filtered.length}</strong><span>Played</span></div>
          <div class="mc-stat"><strong>{summary.W}-{summary.D}-{summary.L}</strong><span>W-D-L</span></div>
          <div class="mc-stat"><strong>{summary.goals}</strong><span>Goals</span></div>
          <div class="mc-stat"><strong>{summary.assists}</strong><span>Assists</span></div>
          <div class="mc-stat"><strong>{summary.rated ? (summary.perf / summary.rated).toFixed(1) : '—'}</strong><span>Avg rating</span></div>
        </div> : null}
      {paged.length === 0
        ? <EmptyState icon="fa-futbol" text={matches.length ? 'No matches match these filters' : 'No completed results yet'} sub={matches.length ? 'Try clearing or changing your filters.' : null} />
        : paged.map((m, i) => {
            const id = m.match_id || m._id || `m${i}`;
            const perf = Number(m.performance_score);
            const toggle = () => setExpanded((cur) => (cur === id ? null : id));
            const venue = m.actual_venue || m.venue || m.stadium;
            return <div key={id} class="match-card" role="button" tabIndex="0" aria-expanded={expanded === id}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } }} onClick={toggle}>
                <div class="match-card-header">
                  <span class="match-teams-display">{m.home_team || 'Home team'} vs {m.away_team || 'Away team'}</span>
                  <span class="match-score-display">{m.home_score ?? '?'} – {m.away_score ?? '?'}</span>
                  <span class={`result-badge ${resultClass(m.result)}`}>{m.result || '?'}</span>
                  {perf ? <span class={`perf-score ${perfClass(perf)}`}>{perf.toFixed(1)}/10</span> : null}
                </div>
                <div class="match-card-meta">
                  <span><i class="fas fa-calendar"></i> {fmtDate(m.date || m.match_date)}</span>
                  {m.competition ? <span><i class="fas fa-trophy"></i> {m.competition}</span> : null}
                  {m.minutes_played != null ? <span><i class="fas fa-clock"></i> {m.minutes_played}'</span> : null}
                  {m.stats?.goals != null || m.stats?.assists != null ? <span><i class="fas fa-futbol"></i> {m.stats?.goals != null ? `${m.stats.goals}G` : '—'} / {m.stats?.assists != null ? `${m.stats.assists}A` : '—'}</span> : null}
                  {venue ? <span><i class="fas fa-location-dot"></i> {venue}</span> : null}
                </div>
                {expanded === id ? <div class="match-expanded" onClick={(e) => e.stopPropagation()}><MatrixCard title="Match Stats" stats={m.stats || {}} goalBreakdown={m.goal_breakdown || null} badge={perfBadge(m.performance_score)} /></div> : null}
              </div>;
          })}
      {pages > 1 ? <div class="pagination">
          <button type="button" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Prev</button>
          <span>Page {safePage} of {pages}</span>
          <button type="button" disabled={safePage >= pages} onClick={() => setPage(safePage + 1)}>Next</button>
        </div> : null}
    </section>;
}
