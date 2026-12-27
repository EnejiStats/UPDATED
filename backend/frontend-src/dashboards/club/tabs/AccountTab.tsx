/**
 * AccountTab — club badge, editable contact details and bio, management team,
 * password, read-only account information, and the support desk.
 *
 * Identity set at registration (club name, level, club ID, sign-in email, CAC
 * number, location) is read-only for the club.
 */
import { useEffect, useState } from 'preact/hooks';
import { ApiError, clubApi } from '../api';
import EmptyState from '../components/EmptyState';
import ManagementModal from '../components/ManagementModal';
import SubTabs from '../components/SubTabs';
import { badgeFallback, clubBadge, clubEmail, clubLevel, clubName, clubNickname, clubPhone, clubUid, fmtDate, imageFallback } from '../lib/format';
import { useDashboard } from '../state/useClubDashboard';
import { useManagement } from '../state/useManagement';
import SupportPanel from './account/SupportPanel';

const MAX_BADGE_BYTES = 5 * 1024 * 1024;   // enforced by POST /club/{uid}/logo
const MIN_PASSWORD_LENGTH = 6;             // enforced by POST /club/{uid}/change-password
type Section = 'settings' | 'support';
interface EditForm { club_nickname: string; phone: string; whatsapp: string; club_email: string; website: string; jersey_color: string; bio: string; }

export default function AccountTab({ active }: { active: boolean }) {
  const { data, uid, toast, patch, reload, logout, requestedSubTab } = useDashboard();
  const { club, tokens } = data;
  const mgmt = useManagement();
  const [section, setSection] = useState<Section>('settings');
  const [form, setForm] = useState<EditForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [badgeFile, setBadgeFile] = useState<File | null>(null);
  const [badgePreview, setBadgePreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [changing, setChanging] = useState(false);

  const name = clubName(club);
  const startEdit = () => setForm({
    club_nickname: clubNickname(club), phone: clubPhone(club), whatsapp: String(club?.whatsapp || ''), club_email: String(club?.club_email || ''),
    website: String(club?.website || ''), jersey_color: String(club?.jersey_color || ''), bio: String(club?.bio || ''),
  });

  useEffect(() => {
    if (!active) return;
    if (requestedSubTab === 'support') setSection('support');
    else if (requestedSubTab === 'edit') { setSection('settings'); startEdit(); }
  }, [active, requestedSubTab]);
  useEffect(() => () => { if (badgePreview) URL.revokeObjectURL(badgePreview); }, [badgePreview]);

  const set = (key: keyof EditForm) => (event: Event) => {
    const value = (event.currentTarget as HTMLInputElement | HTMLTextAreaElement).value;
    setForm((current) => (current ? { ...current, [key]: value } : current));
  };

  const saveDetails = async (event: Event) => {
    event.preventDefault();
    if (!form || saving) return;
    setSaving(true);
    try {
      const changes = Object.fromEntries((Object.keys(form) as Array<keyof EditForm>).map((key) => [key, form[key].trim()]));
      const result = await clubApi.updateProfile(uid, changes);
      if (result?.club) patch((current) => ({ club: { ...current.club, ...result.club } }));
      else await reload(['profile']);
      toast('Club details updated!', 'success');
      setForm(null);
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'Your changes could not be saved. Please try again.', 'error');
    } finally { setSaving(false); }
  };

  const selectBadge = (event: Event) => {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('Choose an image file for the club badge.', 'warning'); return; }
    if (file.size > MAX_BADGE_BYTES) { toast('The badge image must be 5 MB or smaller.', 'warning'); return; }
    setBadgeFile(file);
    setBadgePreview(URL.createObjectURL(file));
  };
  const clearBadge = () => { setBadgeFile(null); setBadgePreview(null); };
  const saveBadge = async () => {
    if (!badgeFile || uploading) return;
    setUploading(true);
    try {
      const result = await clubApi.uploadBadge(uid, badgeFile);
      if (result?.photo_url) patch((current) => ({ club: current.club ? { ...current.club, photo_url: result.photo_url } : current.club }));
      else await reload(['profile']);
      clearBadge();
      toast('Club badge updated!', 'success');
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'The badge could not be uploaded. Please try again.', 'error');
    } finally { setUploading(false); }
  };

  const changePassword = async (event: Event) => {
    event.preventDefault();
    if (changing) return;
    if (!pw.current || !pw.next || !pw.confirm) { toast('Fill in all fields', 'warning'); return; }
    if (pw.next.length < MIN_PASSWORD_LENGTH) { toast(`Your new password must be at least ${MIN_PASSWORD_LENGTH} characters.`, 'warning'); return; }
    if (pw.next !== pw.confirm) { toast('Passwords do not match', 'error'); return; }
    setChanging(true);
    try {
      await clubApi.changePassword(uid, pw.current, pw.next);
      toast('Password changed!', 'success');
      setPw({ current: '', next: '', confirm: '' });
    } catch (error) {
      toast(error instanceof ApiError ? error.message : 'Your password could not be changed.', 'error');
    } finally { setChanging(false); }
  };

  return (
    <div>
      <SubTabs label="Account sections" active={section} onChange={setSection} items={[
        { id: 'settings', label: 'Settings', icon: 'fa-gear' },
        { id: 'support', label: 'Support', icon: 'fa-headset' },
      ]} />

      {mgmt.target !== null ? <ManagementModal key={String(mgmt.target)} person={mgmt.person} busy={mgmt.busy} onSave={mgmt.save} onDelete={mgmt.remove} onClose={mgmt.close} /> : null}

      {section === 'settings' ? (
        <div>
          <div class="card">
            <div class="card-title"><i class="fas fa-image" aria-hidden="true"></i> Club Badge / Photo</div>
            <div class="badge-edit-row">
              <img class="badge-edit-img" src={badgePreview || clubBadge(club)} alt={`${name} badge`} onError={imageFallback(badgeFallback(name))} />
              <div style="flex:1;">
                <div style="font-size:.85rem;font-weight:700;color:#374151;margin-bottom:.5rem;">Upload a new club badge or photo</div>
                <div class="btn-row">
                  <label class="btn btn-outline btn-sm file-btn"><i class="fas fa-upload" aria-hidden="true"></i> Choose Image<input type="file" accept="image/*" onChange={selectBadge} /></label>
                  {badgeFile ? <button type="button" class="btn btn-primary btn-sm" disabled={uploading} onClick={() => { void saveBadge(); }}>{uploading ? <><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Uploading…</> : <><i class="fas fa-check" aria-hidden="true"></i> Save Badge</>}</button> : null}
                  {badgePreview ? <button type="button" class="btn btn-ghost btn-sm" disabled={uploading} onClick={clearBadge}><i class="fas fa-times" aria-hidden="true"></i> Cancel</button> : null}
                </div>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-title" style="justify-content:space-between;">
              <span><i class="fas fa-pen-to-square" aria-hidden="true"></i> Club Details</span>
              {!form ? <button type="button" class="btn btn-primary btn-sm" onClick={startEdit}><i class="fas fa-edit" aria-hidden="true"></i> Edit Details</button> : null}
            </div>
            {form ? (
              <form onSubmit={saveDetails}>
                <div class="form-row">
                  <div class="form-group"><label for="cd-edit-nick">Nickname</label><input id="cd-edit-nick" type="text" maxLength={80} value={form.club_nickname} onInput={set('club_nickname')} placeholder="e.g. The Lions" /></div>
                  <div class="form-group"><label for="cd-edit-jersey">Default Jersey Colour</label><input id="cd-edit-jersey" type="text" maxLength={60} value={form.jersey_color} onInput={set('jersey_color')} placeholder="e.g. Blue and White" /></div>
                </div>
                <div class="form-row">
                  <div class="form-group"><label for="cd-edit-phone">Phone</label><input id="cd-edit-phone" type="tel" autocomplete="tel" maxLength={24} value={form.phone} onInput={set('phone')} placeholder="+234..." /></div>
                  <div class="form-group"><label for="cd-edit-whatsapp">WhatsApp</label><input id="cd-edit-whatsapp" type="tel" maxLength={24} value={form.whatsapp} onInput={set('whatsapp')} placeholder="+234..." /></div>
                </div>
                <div class="form-row">
                  <div class="form-group"><label for="cd-edit-email">Public Club Email</label><input id="cd-edit-email" type="email" maxLength={160} value={form.club_email} onInput={set('club_email')} placeholder="contact@yourclub.com" /></div>
                  <div class="form-group"><label for="cd-edit-website">Website</label><input id="cd-edit-website" type="url" maxLength={200} value={form.website} onInput={set('website')} placeholder="https://..." /></div>
                </div>
                <div class="form-group"><label for="cd-edit-bio">Club History &amp; Bio</label><textarea id="cd-edit-bio" rows={5} maxLength={3000} value={form.bio} onInput={set('bio')} placeholder="Tell players, scouts and other clubs about your club..."></textarea></div>
                <div class="btn-row">
                  <button type="button" class="btn btn-outline btn-sm" onClick={() => setForm(null)} disabled={saving}>Cancel</button>
                  <button type="submit" class="btn btn-primary" disabled={saving}>{saving ? <><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Saving…</> : <><i class="fas fa-save" aria-hidden="true"></i> Save Changes</>}</button>
                </div>
              </form>
            ) : (
              <p class="cd-muted">Update your nickname, contact details, website, default jersey colour and club bio. These appear on your Club Profile and pre-fill your match and stats requests.</p>
            )}
          </div>

          <div class="card">
            <div class="card-title" style="justify-content:space-between;">
              <span><i class="fas fa-users-gear" aria-hidden="true"></i> Management Team</span>
              <button type="button" class="btn btn-primary btn-sm" onClick={mgmt.add}><i class="fas fa-plus" aria-hidden="true"></i> Add Personnel</button>
            </div>
            {mgmt.team.length === 0 ? <EmptyState compact icon="fa-users-slash" title="No management personnel added yet" />
              : mgmt.team.map((person, index) => (
                <div key={`${person.position}-${person.name}-${index}`} class="mgmt-person-row">
                  <span class="mgmt-pos-chip">{person.position}</span>
                  <span class="mgmt-name">{person.name}</span>
                  <button type="button" class="mgmt-edit-btn" onClick={() => mgmt.edit(index)}><i class="fas fa-pen" aria-hidden="true"></i> Edit</button>
                </div>
              ))}
          </div>

          <form class="card" onSubmit={changePassword}>
            <div class="card-title"><i class="fas fa-lock" aria-hidden="true"></i> Change Password</div>
            <div class="form-group"><label for="cd-pw-current">Current Password</label><input id="cd-pw-current" type="password" autocomplete="current-password" value={pw.current} onInput={(event) => setPw({ ...pw, current: event.currentTarget.value })} placeholder="Enter current password" /></div>
            <div class="form-row">
              <div class="form-group"><label for="cd-pw-new">New Password</label><input id="cd-pw-new" type="password" autocomplete="new-password" minLength={MIN_PASSWORD_LENGTH} value={pw.next} onInput={(event) => setPw({ ...pw, next: event.currentTarget.value })} placeholder="New password" /></div>
              <div class="form-group"><label for="cd-pw-confirm">Confirm New Password</label><input id="cd-pw-confirm" type="password" autocomplete="new-password" value={pw.confirm} onInput={(event) => setPw({ ...pw, confirm: event.currentTarget.value })} placeholder="Confirm new password" /></div>
            </div>
            <button type="submit" class="btn btn-primary" disabled={!pw.current || !pw.next || !pw.confirm || changing}>
              {changing ? <><i class="fas fa-spinner fa-spin" aria-hidden="true"></i> Changing…</> : <><i class="fas fa-key" aria-hidden="true"></i> Change Password</>}
            </button>
          </form>

          <div class="card">
            <div class="card-title"><i class="fas fa-info-circle" aria-hidden="true"></i> Account Information</div>
            <dl class="kv-grid" style="max-width:520px;">
              <dt class="kv-k">Club ID</dt><dd class="kv-v cd-mono">{clubUid(club) || uid}</dd>
              <dt class="kv-k">Club Name</dt><dd class="kv-v">{name}</dd>
              <dt class="kv-k">Sign-in Email</dt><dd class="kv-v kv-v--raw">{club?.email || clubEmail(club) || '—'}</dd>
              <dt class="kv-k">Category</dt><dd class="kv-v">{clubLevel(club) || '—'}</dd>
              <dt class="kv-k">Country</dt><dd class="kv-v">{club?.country || '—'}</dd>
              <dt class="kv-k">Verification</dt><dd class="kv-v">{club?.is_verified ? 'Verified' : 'Not yet verified'}</dd>
              <dt class="kv-k">Token Balance</dt><dd class="kv-v">{tokens.balance ?? 0} tokens{tokens.locked ? ` · ${tokens.locked} reserved` : ''}</dd>
              {club?.created_at ? <><dt class="kv-k">Member Since</dt><dd class="kv-v">{fmtDate(club.created_at)}</dd></> : null}
            </dl>
          </div>

          <div class="card">
            <div class="card-title"><i class="fas fa-sign-out-alt" aria-hidden="true"></i> Session</div>
            <button type="button" class="btn btn-danger" onClick={logout}><i class="fas fa-sign-out-alt" aria-hidden="true"></i> Logout</button>
          </div>
        </div>
      ) : <SupportPanel active={active && section === 'support'} />}
    </div>
  );
}
