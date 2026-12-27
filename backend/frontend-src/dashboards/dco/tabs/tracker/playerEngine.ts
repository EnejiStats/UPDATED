/** Player tracker engine — builds, counts and serialises the events recorded for mounted players. */
import { uid } from '../../lib/format';
import type { Assignment, Dict, PlayerEvent, Side, TrackedPlayer, TrackingContext } from '../../types';
import { EVENT_TYPE, PLAYER_METRICS, derivedContributions, playerCategory } from './metrics';
import { periodOf, secondsOf, type ClockSnapshot } from './useMatchClock';

const same = (a: string, b: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** Which side the assigned player plays for, from the request ("represents") or the club name. */
export function sideOf(a: Assignment, home: string, away: string): Side {
  const represents = a.represents.toLowerCase();
  if (represents.includes('away')) return 'away';
  if (represents.includes('home')) return 'home';
  if (same(a.clubName, home) || same(a.represents, home)) return 'home';
  if (same(a.clubName, away) || same(a.represents, away)) return 'away';
  return 'home';
}

export function playerFrom(a: Assignment, ctx: TrackingContext): TrackedPlayer {
  const team = sideOf(a, ctx.match.home_team || a.homeTeam, ctx.match.away_team || a.awayTeam);
  return {
    assignmentId: a.id, playerId: a.playerId, name: a.playerName, club: a.clubName || (team === 'home' ? ctx.match.home_team : ctx.match.away_team) || '',
    team, position: a.position || 'CM', mainPosition: a.position || 'CM', jerseyNumber: a.jerseyNumber, category: playerCategory(a.playerLevel || a.category),
    level: a.playerLevel || a.category, requiresHeatmap: a.heatmap === true, attackingDirection: team === 'away' ? 'right-to-left' : 'left-to-right',
    events: [], participation: [0, 0], onField: true,
  };
}

/** Value of a location: actions closer to the opponent's goal weigh more on the heatmap. */
export function zoneMultiplier(x: number, y: number, direction: TrackedPlayer['attackingDirection']): number {
  const ax = direction === 'right-to-left' ? 1 - x : x;
  if (ax > 0.843 && Math.abs(y - 0.5) < 0.298) return 3;
  if (ax > 0.667) return 2;
  if (ax > 0.333) return 1.5;
  return 1;
}

export interface ActionInput { metric: string; outcome: string | null; type: string; reason?: string | null; location?: { x: number; y: number } | null; }
export function buildPlayerEvent(player: TrackedPlayer, input: ActionInput, snapshot: ClockSnapshot, heatmapRequired: boolean): PlayerEvent {
  const id = uid();
  return {
    eventId: id, clientEventId: id, metric: input.metric, type: EVENT_TYPE[input.metric] ?? input.metric, valueType: input.type, subKey: `${input.metric}_${input.type}`,
    outcome: input.outcome, clock: { period: periodOf(snapshot.phase), elapsedSeconds: secondsOf(snapshot) }, location: input.location ?? null,
    multiplier: input.location ? zoneMultiplier(input.location.x, input.location.y, player.attackingDirection) : 1, recordedAt: new Date().toISOString(),
    heatmapRequired, heatmapRecorded: !!input.location, attributes: input.reason ? { reason: input.reason } : {},
    derivedContributions: derivedContributions(input.metric, input.outcome, input.type),
  };
}

export const countOf = (player: TrackedPlayer, metric: string): number => player.events.filter((e) => e.metric === metric).length;
export const successOf = (player: TrackedPlayer, metric: string): number => player.events.filter((e) => e.metric === metric && ['successful', 'won', 'on_target', 'saved'].includes(e.outcome ?? '')).length;
export const minutesOf = (player: TrackedPlayer): number => Math.floor((player.participation[0] + player.participation[1]) / 60);
export const sentOff = (player: TrackedPlayer): boolean => player.events.some((e) => e.metric === 'cards' && e.valueType !== 'yellow');

const playerBlock = (player: TrackedPlayer, ctx: TrackingContext): Dict => ({
  playerId: player.playerId || null, assignmentId: player.assignmentId, name: player.name, club: player.club, teamSide: player.team,
  teamName: player.team === 'home' ? ctx.match.home_team : ctx.match.away_team, homeTeam: ctx.match.home_team, awayTeam: ctx.match.away_team,
  position: player.position, mainPosition: player.mainPosition, positionChanged: player.position !== player.mainPosition, positionOptions: [...new Set([player.mainPosition, player.position])],
  jerseyNumber: player.jerseyNumber || null, status: player.onField ? 'starting' : 'substituted', attackingDirection: player.attackingDirection,
  heatmap: { required: player.requiresHeatmap }, playerCategory: player.category, playerLevel: player.level || null,
  participationSecondsByPeriod: player.participation,
  events: player.events.map((e) => ({ ...e, playerId: player.playerId || null, assignmentId: player.assignmentId, position: player.position, period: e.clock.period, elapsedSeconds: e.clock.elapsedSeconds })),
});

export interface PlayerState { players: TrackedPlayer[]; clock: ClockSnapshot; score: Record<Side, number>; }

export function playerPayload(mode: 'draft' | 'submit', uidValue: string, ctx: TrackingContext, lead: Assignment, players: TrackedPlayer[], state: PlayerState, trigger: 'individual' | 'match_end' | 'autosave', geo: Dict = {}): Dict {
  const period = periodOf(state.clock.phase);
  return {
    schemaVersion: 2, mode, dcoId: uidValue, assignmentId: players[0]?.assignmentId ?? lead.id, assignmentIds: players.map((p) => p.assignmentId), supervisorId: lead.supervisorId || null,
    matchId: ctx.match_id, tracking_type: 'full', submission_trigger: trigger, homeTeam: ctx.match.home_team || lead.homeTeam, awayTeam: ctx.match.away_team || lead.awayTeam,
    homeTeamId: ctx.match.home_club_id || null, awayTeamId: ctx.match.away_club_id || null, scoreA: state.score.home, scoreB: state.score.away, ...geo,
    match: {
      id: ctx.match_id, match_id: ctx.match_id, homeTeam: ctx.match.home_team || lead.homeTeam, awayTeam: ctx.match.away_team || lead.awayTeam,
      teams: { homeId: ctx.match.home_club_id || null, awayId: ctx.match.away_club_id || null }, score: state.score, clock: { period, elapsedSeconds: secondsOf(state.clock) },
      details: {
        matchDate: ctx.match.match_date || lead.matchDate || null, matchTime: ctx.match.match_time || lead.matchTime || null, competition: ctx.match.competition || lead.competition || null,
        matchType: lead.matchType || null, matchCategory: lead.category || null, playerLevel: lead.playerLevel || null, venue: ctx.match.venue || lead.venue || null,
        venueStadium: ctx.match.venue || lead.venue || null, venueAddress: lead.venueAddress || null, venueLGA: lead.venueLga || null, venueState: lead.venueState || null, venueCountry: lead.venueCountry || null,
      },
      status: trigger === 'match_end' ? 'completed' : 'live',
    },
    players: players.map((p) => playerBlock(p, ctx)),
  };
}

/** Events saved in a server draft, back in the shape the tracker records them. */
export function eventsFromDraft(row: Dict): PlayerEvent[] {
  return (Array.isArray(row.events) ? row.events : []).filter((e: Dict) => e && PLAYER_METRICS[e.metric === 'substitution' ? 'substitutions' : e.metric]).map((e: Dict) => {
    const metric = e.metric === 'substitution' ? 'substitutions' : e.metric;
    return {
      eventId: String(e.event_id), clientEventId: String(e.client_event_id || e.event_id), metric, type: EVENT_TYPE[metric] ?? metric,
      valueType: String(e.value_type || ''), subKey: String(e.sub_key || ''), outcome: e.outcome_detail || null,
      clock: { period: Number(e.period) === 2 ? 2 : 1, elapsedSeconds: Number(e.elapsed_seconds) || 0 }, location: e.location ?? null, multiplier: Number(e.multiplier) || 1,
      recordedAt: String(e.recorded_at || ''), heatmapRequired: !!e.heatmap_required, heatmapRecorded: !!e.heatmap_recorded, attributes: e.attributes ?? {},
      derivedContributions: e.derived_contributions ?? {},
    } as PlayerEvent;
  });
}
