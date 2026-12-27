// @ts-nocheck — ported from the original EnejiStats dashboard; logic preserved line for line.
/** Match events — normalises tracker events (location, clock, outcome) for the action map and timeline. */
import {
  readFirst, matchId,
} from './engine';

export const normaliseEventLocation = (event) => {
  const location = event?.location || event?.position || event?.coordinates || {};
  let x = location.x ?? event?.x ?? event?.longitude ?? null;
  let y = location.y ?? event?.y ?? event?.latitude ?? null;
  if (x === null || x === undefined || x === '' || y === null || y === undefined || y === '') return null;
  x = Number(x); y = Number(y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x > 1 || y > 1) { x /= 100; y /= 100; }
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
};
export const eventSources = (match) => {
  const sources = [];
  const add = (value) => {
    if (Array.isArray(value) && !sources.includes(value)) sources.push(value);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      ['events','stat_events','actions','points','timeline','action_timeline','actionTimeline'].forEach(key => add(value[key]));
    }
  };
  [match?.events, match?.stat_events, match?.statEvents, match?.action_timeline, match?.actionTimeline,
    match?.heatmap_data, match?.heatmapData, match?.stats?.events].forEach(add);
  return sources.flat();
};
export const normaliseMatchEvents = (match) => {
  const seen = new Set();
  return eventSources(match).map((raw, index) => {
    const id = String(readFirst(raw, ['event_id','eventId','id'], `${matchId(match)}-event-${index}`));
    if (seen.has(id)) return null;
    seen.add(id);
    const metric = String(readFirst(raw, ['metric','action','event_type','eventType','type'], 'action')).trim();
    const outcome = String(readFirst(raw, ['outcome','result','status'], 'success')).trim().toLowerCase();
    const period = Number(readFirst(raw, ['period','half'], ''));
    const elapsedSeconds = Number(readFirst(raw, ['elapsed_seconds','elapsedSeconds','elapsed'], NaN));
    const minuteValue = readFirst(raw, ['minute','match_minute','clock'], '');
    return {
      id, metric, outcome, valueType: readFirst(raw, ['value_type','valueType'], ''),
      period: period === 2 ? 2 : 1,
      elapsedSeconds: Number.isFinite(elapsedSeconds) ? elapsedSeconds : null,
      minute: minuteValue,
      recordedAt: readFirst(raw, ['recorded_at','recordedAt','created_at','createdAt'], ''),
      location: normaliseEventLocation(raw)
    };
  }).filter(Boolean);
};
export const actionLabel = (metric, valueType, outcome) => {
  const label = String(metric || 'Action').replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const suffix = valueType && metric !== 'goals' ? ` · ${String(valueType).replace(/[_-]+/g, ' ')}` : '';
  return `${label}${suffix}${outcome && outcome !== 'success' ? ` · ${outcome}` : ''}`;
};
export const eventClock = (event) => {
  if (Number.isFinite(event.elapsedSeconds)) {
    const minutes = Math.floor(event.elapsedSeconds / 60);
    const seconds = String(Math.floor(event.elapsedSeconds % 60)).padStart(2, '0');
    return `${event.period === 2 ? '2H' : '1H'} ${minutes}:${seconds}`;
  }
  return event.minute ? String(event.minute) : '—';
};
