/** Update a registered player's biography and achievements (POST /api/dco/update-bio — uses one token). */
import { useState } from 'preact/hooks';
import { registrationApi } from '../../api';
import { errorText, text } from '../../lib/format';
import { useDco } from '../../state/useDco';
import type { Dict } from '../../types';
import { DirectorySearch, Field } from './fields';

export default function BioForm() {
  const { toast, reload, data } = useDco();
  const [player, setPlayer] = useState<Dict | null>(null);
  const [bio, setBio] = useState('');
  const [achievements, setAchievements] = useState('');
  const [busy, setBusy] = useState(false);
  const balance = Number(data.metrics.token_balance ?? 0) || 0;

  const choose = (item: Dict | null) => {
    setPlayer(item);
    const record = (item?.data ?? {}) as Dict;
    setBio(text(record.bio));
    setAchievements(Array.isArray(record.achievements) ? record.achievements.map((a: unknown) => (typeof a === 'string' ? a : text((a as Dict)?.title))).filter(Boolean).join('\n') : '');
  };
  const submit = async (event: Event) => {
    event.preventDefault();
    if (busy) return;
    if (!player) { toast('Choose the player first.', 'warning'); return; }
    if (bio.trim().length < 20) { toast('Write at least 20 characters about the player.', 'warning'); return; }
    setBusy(true);
    try {
      await registrationApi.updateBio(text(player.player_id || player.id), bio.trim(), achievements.split('\n').map((line) => line.trim()).filter(Boolean));
      toast(`${text(player.name)}'s bio was updated.`, 'success');
      choose(null);
      void reload(['metrics']);
    } catch (error) { toast(errorText(error, 'The bio could not be updated.'), 'error'); } finally { setBusy(false); }
  };

  return (
    <form class="card rg-form" onSubmit={submit} noValidate>
      <div class="card-title"><i class="fas fa-pen-to-square" aria-hidden="true"></i> Update a Player's Bio</div>
      <p class="info-note"><i class="fas fa-coins" aria-hidden="true"></i> A bio update uses 1 token. Your balance: <strong>{balance}</strong>.</p>
      <DirectorySearch id="rb-player" label="Player" required placeholder="Search by name, email or player ID…" selected={player} onSelect={choose}
        search={(q, signal) => registrationApi.searchPlayers(q, signal).then((r) => r.results ?? [])}
        describe={(p) => ({ title: text(p.name) || text(p.email), detail: [text(p.player_id || p.id), text(p.category), text(p.email)].filter(Boolean).join(' · ') })} />
      <Field id="rb-bio" label="Biography" required hint={`${bio.length}/1500`}><textarea id="rb-bio" rows={5} maxLength={1500} value={bio} onInput={(event) => setBio(event.currentTarget.value)}></textarea></Field>
      <Field id="rb-ach" label="Achievements (one per line)"><textarea id="rb-ach" rows={4} maxLength={1500} value={achievements} onInput={(event) => setAchievements(event.currentTarget.value)}></textarea></Field>
      <button type="submit" class="btn btn-primary" disabled={busy || !player}>{busy ? <><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Saving…</> : 'Save bio'}</button>
    </form>
  );
}
