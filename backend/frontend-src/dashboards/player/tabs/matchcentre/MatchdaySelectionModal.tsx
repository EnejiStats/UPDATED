// @ts-nocheck — ported from the original EnejiStats dashboard; logic preserved line for line.
/** Match Centre — matchday squad announcement shown when a club publishes a squad that includes the player. */
import { useEffect, useRef } from 'preact/hooks';
import {
  WINDOW_MAX_H, lc, plural, fmtDate, fmtWhen, fmtDuration, windowState, windowChip,
} from './logic';
import {
  useModalLock,
} from './hooks';

/* ═══════════════════════════════════════════════════════════
   MATCHDAY SQUAD ANNOUNCEMENT
   Shown only while kickoff is in the future, the club has not withdrawn the squad and no live stats request exists.
   The shared clock re-evaluates this continuously, so it disappears the moment kickoff passes.
═══════════════════════════════════════════════════════════ */
export const sideTeam = (s) => s.club_name || (lc(s.player_represents) === 'away' ? s.away_team : s.home_team) || 'Your club';
export function MatchdaySelectionModal({ sel, now, more, onDismiss, onRequest }) {
  useModalLock();
  const btn = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onDismiss(); };
    document.addEventListener('keydown', onKey);
    if (btn.current) btn.current.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const w = windowState(sel.match_date, sel.match_time, sel.match_timezone, now);
  const chip = windowChip(w, now);
  const ko = sel._ko;
  const place = [sel.venue_detailed_address, sel.venue_city, sel.venue_state, sel.venue_lga, sel.venue_region, sel.venue_province, sel.venue_county, sel.venue_country].filter(Boolean);
  const Cell = ({ icon, label, wide, children }) => <div class="matchday-selection-field" style={wide ? { gridColumn: '1/-1' } : null}><small><i class={`fas ${icon}`}></i> {label}</small>{children}</div>;
  return <div class="matchday-selection-overlay" role="dialog" aria-modal="true" aria-labelledby="matchday-selection-title" onClick={(e) => e.target === e.currentTarget && onDismiss()}>
      <section class="matchday-selection-card">
        <div class="matchday-selection-head">
          <div style="font-size:.7rem;font-weight:900;letter-spacing:.12em;text-transform:uppercase;opacity:.82"><i class="fas fa-circle-check"></i> Club announcement</div>
          <h2 id="matchday-selection-title" style="font-size:1.35rem;margin:8px 0 5px;font-weight:900">You made the matchday squad!</h2>
          <p style="margin:0;opacity:.9;font-size:.88rem">Your club has published its lineup and selected you for this fixture.{Number.isFinite(ko) ? ` Kickoff is in ${fmtDuration(ko - now)}.` : ''}</p>
        </div>
        <div class="matchday-selection-body">
          <div style="font-size:1.05rem;font-weight:900;text-align:center">{sel.home_team || 'Home team'} <span style="color:#0b8290">vs</span> {sel.away_team || 'Away team'}</div>
          <div style="text-align:center;margin-top:.5rem;"><span class={`chip chip-${chip.tone}`}><i class={`fas ${chip.icon}`}></i> {chip.text}</span></div>
          <div class="matchday-selection-grid">
            <Cell icon="fa-calendar" label="Match date"><strong>{sel.match_date ? fmtDate(sel.match_date) : 'To be confirmed'}</strong></Cell>
            <Cell icon="fa-clock" label="Kick-off"><strong>{sel.match_time ? `${sel.match_time} (${sel.match_timezone})` : 'To be confirmed'}</strong></Cell>
            <Cell icon="fa-trophy" label="Competition"><strong>{sel.competition || sel.match_type || 'Match'}</strong></Cell>
            <Cell icon="fa-shirt" label="Your club / side"><strong>{sideTeam(sel)} · {(sel.player_represents || 'home').toUpperCase()}</strong></Cell>
            <Cell icon="fa-location-dot" label="Venue & location" wide>
              <strong>{sel.venue_name || sel.venue_address || 'Venue to be confirmed'}</strong>
              {place.length ? <span style="font-size:.78rem;color:var(--text-light)">{place.join(', ')}</span> : null}
              {sel.venue_type ? <span style="display:block;font-size:.75rem;color:var(--text-light);margin-top:4px">Venue type: {sel.venue_type}</span> : null}
            </Cell>
            <Cell icon="fa-hashtag" label="Match reference"><strong>{sel.match_id}</strong></Cell>
            <Cell icon="fa-user-check" label="Squad status"><strong>Selected · Matchday squad</strong></Cell>
          </div>
          <p style={`font-size:.78rem;color:var(--text-light);margin:0 0 ${w.state === 'early' ? '8px' : '15px'}`}>
            {w.state === 'early' ? `You can prepare your request now, but it can only be submitted from ${fmtWhen(w.opensAt)} (${WINDOW_MAX_H} hours before kickoff).`
              : 'You can request official match statistics for this fixture. The match reference and fixture details are carried into the request form automatically. Requesting is optional.'}
          </p>
          {more > 0 ? <p style="font-size:.74rem;color:var(--text-light);margin:0 0 12px"><i class="fas fa-layer-group"></i> {plural(more, 'more upcoming selection')} waiting for you in Upcoming Matches.</p> : null}
          <div class="matchday-selection-actions">
            <button type="button" class="matchday-selection-dismiss" onClick={onDismiss}>Maybe later</button>
            <button type="button" ref={btn} class="matchday-selection-request" onClick={() => onRequest(sel)}>
              <i class="fas fa-paper-plane"></i> {w.state === 'early' ? 'Prepare request' : 'Request match stats'}
            </button>
          </div>
        </div>
      </section>
    </div>;
}
