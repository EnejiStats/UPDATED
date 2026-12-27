// @ts-nocheck — ported from the original EnejiStats dashboard; logic preserved line for line.
/** Stats tab components — radar chart, metric breakdown, stat matrix card, action map and timeline. */
import { useState, useEffect } from 'preact/hooks';
import {
  field, getTrackerMetricValue, trackerMetricHasData, statFieldHasData, getStatSchema, getStatValue, matchId, matchTeamName,
} from './engine';
import {
  normaliseMatchEvents, actionLabel, eventClock,
} from './events';

// ── RADAR CHART ──
export function RadarChart({ data, labels, size = 180 }) {
  const cx = size/2, cy = size/2, r = size*0.38, n = labels.length;
  const gridPts = (scale) => Array.from({length:n},(_,i)=>{ const a=(Math.PI*2*i/n)-Math.PI/2; return `${cx+r*scale*Math.cos(a)},${cy+r*scale*Math.sin(a)}`; }).join(' ');
  const dataPts = data.map((v,i) => { const a=(Math.PI*2*i/n)-Math.PI/2; return [cx+r*(v/10)*Math.cos(a), cy+r*(v/10)*Math.sin(a)]; });
  const labelPts = Array.from({length:n},(_,i) => { const a=(Math.PI*2*i/n)-Math.PI/2; return [cx+(r+18)*Math.cos(a), cy+(r+18)*Math.sin(a)]; });
  return <svg width={size+60} height={size+40} viewBox={`0 0 ${size+60} ${size+40}`} style="overflow:visible;">
    <g transform="translate(30,20)">
      {[0.2,0.4,0.6,0.8,1].map(s => <polygon key={s} points={gridPts(s)} fill="none" stroke="#e2e8f0" stroke-width="1" />)}
      {Array.from({length:n},(_,i) => { const a=(Math.PI*2*i/n)-Math.PI/2; return <line key={i} x1={cx} y1={cy} x2={cx+r*Math.cos(a)} y2={cy+r*Math.sin(a)} stroke="#e2e8f0" stroke-width="1" />; })}
      <polygon points={dataPts.map(p=>p.join(',')).join(' ')} fill="rgba(0,74,173,0.15)" stroke="var(--primary)" stroke-width="2" />
      {dataPts.map((p,i) => <circle key={i} cx={p[0]} cy={p[1]} r="4" fill="var(--primary)" />)}
      {labelPts.map((p,i) => <text key={i} x={p[0]} y={p[1]} text-anchor="middle" dominant-baseline="middle" class="radar-label">{labels[i]}</text>)}
    </g>
  </svg>;
}

// ── MATRIX CARD ──
export const normalizeMetricBreakdown = (source) => source && typeof source === 'object' ? source : {};
export const metricBreakdownFor = (breakdown, metricKey) => normalizeMetricBreakdown(breakdown)[metricKey] || null;
export const metricBreakdownEntries = (breakdown, metricKey) => {
  const row = metricBreakdownFor(breakdown, metricKey);
  if (!row) return [];
  const values = row.sub_keys && Object.keys(row.sub_keys).length ? row.sub_keys : row.value_types || {};
  return Object.values(values).filter(item => item && Number(item.count || 0) > 0);
};
export const metricBreakdownLabel = (item) => item?.label || String(item?.key || '').replace(/[_-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
export const MetricBreakdown = ({ breakdown, metricKey }) => {
  const row = metricBreakdownFor(breakdown, metricKey);
  if (!row || !Number(row.total || 0)) return null;
  const outcomeKeys = Object.keys(row.outcomes || {});
  const entries = metricBreakdownEntries(breakdown, metricKey);
  const showOutcomeTotals = outcomeKeys.filter(key => !['success','successful','failure','unsuccessful'].includes(key));
  const hasOutcomeTotals = Boolean(row.success || row.failure || showOutcomeTotals.length);
  return <div class="metric-breakdown" aria-label={`${metricBreakdownLabel(row)} breakdown`}>
      {hasOutcomeTotals ? <div class="metric-breakdown-summary">
        {(row.success || row.failure) ? <span class="metric-breakdown-pill success" title={`Successful: ${row.success || 0}`}><span class="metric-result-icon success" aria-label={`Successful: ${row.success || 0}`}>{row.success || 0}</span></span> : ''}
        {(row.success || row.failure) ? <span class="metric-breakdown-pill failure" title={`Failed: ${row.failure || 0}`}><span class="metric-result-icon failure" aria-label={`Failed: ${row.failure || 0}`}>{row.failure || 0}</span></span> : ''}
        {showOutcomeTotals.map(key=><span key={`outcome-${key}`} class="metric-breakdown-pill"><strong>{metricBreakdownLabel(row.outcomes[key])}</strong> {row.outcomes[key].count}</span>)}
      </div> : ''}
      {entries.length>0 && <div class="metric-breakdown-details">{entries.map(item=><div key={item.key} class="metric-breakdown-detail">
          <span class="metric-breakdown-detail-label">{metricBreakdownLabel(item)}</span>
          <span class="metric-breakdown-subpill">{item.count}</span>
          {(item.success !== undefined && item.failure !== undefined && (item.success || item.failure)) ? <>
            <span class="metric-result-icon success" title={`Successful: ${item.success || 0}`} aria-label={`Successful: ${item.success || 0}`}>{item.success || 0}</span>
            <span class="metric-result-icon failure" title={`Failed: ${item.failure || 0}`} aria-label={`Failed: ${item.failure || 0}`}>{item.failure || 0}</span>
          </> : ''}
        </div>)}
      </div>}
    </div>;
};

export function MatrixCard({ title, performanceBadge, stats, filterCat, goalBreakdown, posGroup = 'Outfield', availableKeys = null, playerCategory = 'professional', metricBreakdown = null }) {
  const schema = getStatSchema(posGroup, stats, availableKeys, playerCategory);
  const filtered = (filterCat === 'all' ? schema : schema.filter(s => s.id === filterCat));
  return <div class="matrix-card">
      <div class="matrix-card-hd">
        <div class="matrix-card-title">{title}</div>
        {performanceBadge ? <span class="matrix-badge" style={`background:${performanceBadge.bg||'#fff'};color:${performanceBadge.color||'#475569'};border-color:${performanceBadge.bg||'#e2e8f0'};`}>{performanceBadge.label}</span> : ''}
      </div>
      <div class="matrix-card-body">
        {filtered.map(cat => <div key={cat.id} class={`category-block category-${cat.id}`}>
            <div class="cat-chip">{cat.title}</div>
            <div class="fields-grid">
              {cat.fields.filter(f => f.metricKey
                ? trackerMetricHasData(stats, f.metricKey, availableKeys)
                : statFieldHasData(stats, f, availableKeys)
              ).map(f => <div key={f.key} class="stat-field">
                  <div class="stat-field-head">
                    <span class="label">{f.label}</span>
                    <span class="value">{f.metricKey ? getTrackerMetricValue(stats, f.metricKey) : getStatValue(stats, f)}</span>
                  </div>
                  {f.metricKey && metricBreakdown ? <MetricBreakdown breakdown={metricBreakdown} metricKey={f.metricKey} /> : ''}
                </div>)}
            </div>

          </div>)}
        {filtered.length === 0 && <div class="visible-stat-empty"><i class="fas fa-chart-bar"></i><div>No stats data yet</div><div style="font-size:0.75rem;">Only submitted fields are shown here.</div></div>}
      </div>
    </div>;
}

// ── INLINE HEATMAP & ACTION TIMELINE ──
export function HeatmapInline({ matchData, title = 'Heatmap & Actions' }) {
  const [open, setOpen] = useState(true);
  const [isPrinting, setIsPrinting] = useState(false);
  const [viewMode, setViewMode] = useState('map');
  const [metricFilter, setMetricFilter] = useState('all');
  useEffect(() => {
    const beforePrint = () => { setIsPrinting(true); setOpen(true); };
    const afterPrint = () => { setIsPrinting(false); setOpen(false); };
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    return () => {
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
    };
  }, []);
  const allMatches = Array.isArray(matchData) ? matchData : [];
  const events = allMatches.flatMap(match => normaliseMatchEvents(match).map(event => ({ ...event, match })));
  const metricOptions = [...new Set(events.map(event => event.metric).filter(Boolean))];
  const visibleEvents = metricFilter === 'all' ? events : events.filter(event => event.metric === metricFilter);
  const points = visibleEvents.filter(event => event.location);
  const intensityClass = event => {
    if (event.outcome === 'failure') return 'failure';
    if (event.metric && /goal|shot|save|tackle|interception|clearance|assist/i.test(event.metric)) return 'high';
    return 'mid';
  };
  const nearbyCount = point => points.filter(other => {
    const dx = other.location.x - point.location.x, dy = other.location.y - point.location.y;
    return Math.sqrt(dx * dx + dy * dy) < 0.12;
  }).length;
  return <div class="heatmap-inline-card">
      <button class="heatmap-inline-toggle" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>
        <i class="fas fa-crosshairs"></i>
        <span class="heatmap-inline-toggle-copy">
          <span class="heatmap-inline-toggle-title">Action map</span>
          <span class="heatmap-inline-toggle-meta">{events.length ? `${events.length} recorded action${events.length===1?'':'s'}` : 'No recorded actions yet'} · {open ? 'Hide' : 'Show'}</span>
        </span>
        <i class={`fas fa-chevron-${open ? 'up' : 'down'}`}></i>
      </button>
      {(open || isPrinting) && <div class="heatmap-inline-panel">
          <div class="heatmap-view-toggle" role="tablist" aria-label="Action map view">
            <button class={viewMode === 'map' ? 'active' : ''} aria-selected={viewMode === 'map'} onClick={()=>setViewMode('map')}>Action map</button>
            <button class={viewMode === 'timeline' ? 'active' : ''} aria-selected={viewMode === 'timeline'} onClick={()=>setViewMode('timeline')}>Timeline</button>
          </div>
          {viewMode === 'map' ? <div>
              <div class="heatmap-filter-bar">
                <select aria-label="Filter action map by metric" value={metricFilter} onChange={event=>setMetricFilter(event.currentTarget.value)}>
                  <option value="all">All actions</option>
                  {metricOptions.map(metric => <option key={metric} value={metric}>{String(metric).replace(/[_-]+/g,' ')}</option>)}
                </select>
                <span class="heatmap-result-count">{points.length} positioned · {visibleEvents.length} total</span>
                {metricFilter !== 'all' && <button class="heatmap-filter-reset" onClick={()=>setMetricFilter('all')}>Reset filter</button>}
              </div>
              <div class="action-map-field" aria-label="Football action map">
                <svg viewBox="0 0 100 64" preserveAspectRatio="none" role="img" aria-label="Football pitch with recorded actions">
                  <defs>
                    <linearGradient id="pitch-gradient" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#173d35" /><stop offset="1" stop-color="#0d2925" /></linearGradient>
                    <radialGradient id="pitch-vignette" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#2a6652" stop-opacity=".16" /><stop offset="1" stop-color="#061814" stop-opacity=".28" /></radialGradient>
                  </defs>
                  <rect x="0" y="0" width="100" height="64" fill="url(#pitch-gradient)" />
                  <g opacity=".16">
                    <rect x="1" y="1" width="32.67" height="62" fill="#8be0b6" />
                    <rect x="34.67" y="1" width="30.66" height="62" fill="#ffffff" />
                    <rect x="67.33" y="1" width="31.67" height="62" fill="#8be0b6" />
                  </g>
                  <rect x="0" y="0" width="100" height="64" fill="url(#pitch-vignette)" />
                  <g fill="none" stroke="rgba(235,248,244,.76)" stroke-width=".42" vector-effect="non-scaling-stroke">
                    <rect x="1" y="1" width="98" height="62" rx=".4" />
                    <line x1="50" y1="1" x2="50" y2="63" />
                    <circle cx="50" cy="32" r="8.6" />
                    <circle cx="50" cy="32" r=".65" fill="rgba(235,248,244,.9)" />
                    <rect x="1" y="16" width="16" height="32" /><rect x="1" y="24" width="5.5" height="16" />
                    <rect x="83" y="16" width="16" height="32" /><rect x="93.5" y="24" width="5.5" height="16" />
                    <path d="M17 24 A9 9 0 0 1 17 40 M83 24 A9 9 0 0 0 83 40" />
                    <circle cx="11" cy="32" r=".55" /><circle cx="89" cy="32" r=".55" />
                    <path d="M0 8 H100 M0 16 H100 M0 24 H100 M0 32 H100 M0 40 H100 M0 48 H100 M0 56 H100" opacity=".11" />
                    <path d="M33.33 1 V63 M66.67 1 V63" opacity=".10" />
                  </g>
                  <g class="action-map-label"><text x="3" y="5">DEFENSIVE THIRD</text><text x="43" y="5">MIDDLE THIRD</text><text x="82" y="5">ATTACKING THIRD</text></g>
                  {points.filter(point => nearbyCount(point) > 1).map((point,i) => <circle key={`density-${point.id}-${i}`} class="action-map-density" cx={point.location.x*100} cy={point.location.y*64} r={Math.min(7, 2 + nearbyCount(point) * .7)} />)}
                  {points.map((event,i) => {
                    const intensity = intensityClass(event);
                    const radius = intensity === 'high' ? 1.35 : 1.02;
                    return <circle key={event.id} class={`action-map-event ${intensity}`} cx={event.location.x*100} cy={event.location.y*64} r={radius}>
                      <title>{`${actionLabel(event.metric,event.valueType,event.outcome)} · ${eventClock(event)} · ${Math.round(event.location.x*100)}%, ${Math.round(event.location.y*100)}%`}</title>
                    </circle>;
                  })}
                </svg>
              </div>
              {points.length === 0 && <div class="action-map-empty"><i class="fas fa-location-crosshairs"></i><div>No location data recorded for this match</div></div>}
              <div class="action-map-caption">
                <span>{points.length} positioned action{points.length === 1 ? '' : 's'}</span>
                <span class="action-map-legend"><span><i class="high"></i> Key</span><span><i class="mid"></i> Active</span><span><i class="low"></i> Other</span></span>
              </div>
            </div> : <div class="heatmap-timeline">
              {events.length === 0
                ? <div class="empty-state" style="padding:1rem;"><i class="fas fa-timeline"></i><div>No recorded action data</div></div>
                : events.map(event=><div key={`${matchId(event.match)}-${event.id}`} class="action-timeline-item">
                    <span class="action-minute">{eventClock(event)}</span>
                    <span class="action-desc">{actionLabel(event.metric,event.valueType,event.outcome)}{allMatches.length>1 ? ` · ${matchTeamName(event.match,'home')} — ${matchTeamName(event.match,'away')}` : ''}</span>
                    <span class="action-zone">{event.location ? `${Math.round(event.location.x*100)}%, ${Math.round(event.location.y*100)}%` : 'No location'}</span>
                  </div>)}
            </div>}
        </div>}
    </div>;
}
