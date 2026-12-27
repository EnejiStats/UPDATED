'use strict';
const { h, render, Fragment } = preact;
const { useState, useEffect, useRef, useCallback } = preactHooks;
const html = htm.bind(h);
/* ════════ API CONFIG — Supervisor (all role-specific calls use /api/supervisor/ prefix) ════════ */
const API_CONFIG = {
  authMe:                  '/api/auth/me',
  supProfile:              (id) => `/api/supervisor/${id}/profile`,
  supPhoto:                (id) => `/api/supervisor/${id}/photo`,
  supWithdrawal:           (id) => `/api/supervisor/${id}/withdrawal-account`,
  supDCOs:                 (id) => `/api/supervisor/${id}/dcos`,
  supLiveMonitor:          (id) => `/api/supervisor/${id}/live-monitoring`,
  supAssignments:          (id) => `/api/supervisor/${id}/assignments`,
  supPendingApprovals:     (id) => `/api/supervisor/${id}/pending-approvals`,
  supHistory:              (id) => `/api/supervisor/${id}/submissions-history`,
  supEarnings:             (id) => `/api/supervisor/${id}/earnings`,
  supPayout:               (id) => `/api/supervisor/${id}/payout-requests`,
  supNotifications:        (id) => `/api/supervisor/${id}/notifications`,
  supApprove:              (id, sid) => `/api/supervisor/${id}/submissions/${sid}/approve`,
  supReject:               (id, sid) => `/api/supervisor/${id}/submissions/${sid}/reject`,
  supAddDCO:               (id) => `/api/supervisor/${id}/dcos/add`,
  supRemoveDCO:            (id, dcoid) => `/api/supervisor/${id}/dcos/${dcoid}/remove`,
  supCreateAssignment:     (id) => `/api/supervisor/${id}/assignments/create`,
  supUpdateAssignment:     (id, aid) => `/api/supervisor/${id}/assignments/${aid}`,
  supDeleteAssignment:     (id, aid) => `/api/supervisor/${id}/assignments/${aid}/delete`,
  supChatThreads:          (id) => `/api/supervisor/${id}/chat/threads`,
  supChatMessages:         (id, tid) => `/api/supervisor/${id}/chat/threads/${tid}/messages`,
  supChatSend:             (id, tid) => `/api/supervisor/${id}/chat/threads/${tid}/send`,
  support:                 '/api/support/tickets',
  supportChat:             (tid) => `/api/support/chat/${tid}`,
};

/* ════════ TIER RATES (Supervisor) ════════ */
/* ════════ API HELPERS ════════ */
async function apiFetch(endpoint, options = {}) {
  try {
    const storedToken = localStorage.getItem('enejistats_token') || localStorage.getItem('supervisor_token') || localStorage.getItem('token');
    const authHeaders = storedToken ? { 'Authorization': 'Bearer ' + storedToken } : {};
    const response = await fetch(endpoint, { credentials:'include', cache:'no-store', headers: { ...authHeaders, ...(options.headers || {}) }, ...options });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        localStorage.clear(); sessionStorage.clear();
        window.location.replace('/login');
        const e = new Error('Session expired'); e.status = response.status; throw e;
      }
      const errorText = await response.text();
      const e = new Error(`HTTP ${response.status}: ${errorText}`); e.status = response.status; throw e;
    }
    if (response.status === 204) return {};
    const responseText = await response.text();
    if (!responseText) return {};
    try { return JSON.parse(responseText); }
    catch { return { raw: responseText }; }
  } catch (error) {
    if (!error.status) console.error(`API error (${endpoint}):`, error);
    const now = Date.now();
    if (error.status !== 401 && error.status !== 403 && now - (window.__supervisorApiErrorAt || 0) > 5000) {
      window.__supervisorApiErrorAt = now;
      if (typeof showScoutNotification === 'function') showScoutNotification('A live dashboard request failed. Please refresh or try again.', 'error');
    }
    throw error;
  }
}
async function apiFetchFormData(endpoint, formData) {
  try {
    const storedToken = localStorage.getItem('enejistats_token') || localStorage.getItem('supervisor_token') || localStorage.getItem('token');
    const authHeaders = storedToken ? { 'Authorization': 'Bearer ' + storedToken } : {};
    const response = await fetch(endpoint, { method:'POST', credentials:'include', cache:'no-store', headers: authHeaders, body:formData });
    if (!response.ok) { const t = await response.text(); throw new Error(`HTTP ${response.status}: ${t}`); }
    if (response.status === 204) return {};
    const responseText = await response.text();
    if (!responseText) return {};
    try { return JSON.parse(responseText); }
    catch { return { raw: responseText }; }
  } catch (error) {
    console.error(`API error (${endpoint}):`, error);
    const now = Date.now();
    if (now - (window.__supervisorApiErrorAt || 0) > 5000) {
      window.__supervisorApiErrorAt = now;
      if (typeof showScoutNotification === 'function') showScoutNotification('A live dashboard upload failed. Please try again.', 'error');
    }
    throw error;
  }
}

/* ════════ TITLE CASE ════════ */
function toTitleCase(str) {
  if (!str) return '';
  return String(str).replace(/\w\S*/g, txt => txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase());
}

/* ════════ NOTIFICATIONS ════════ */
function showScoutNotification(message, type = 'info', duration = 5000) {
  document.querySelectorAll('.widget-notification').forEach(el => el.remove());
  const n = document.createElement('div');
  n.className = `widget-notification ${type}`;
  n.setAttribute('role', type === 'error' ? 'alert' : 'status');
  n.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
  const icons = { error:'exclamation-circle', success:'check-circle', warning:'exclamation-triangle', info:'info-circle' };
  const icon = document.createElement('i');
  icon.className = `fas fa-${icons[type] || 'info-circle'}`;
  icon.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.style.marginLeft = '10px';
  text.style.flex = '1';
  text.textContent = String(message ?? '');
  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', 'Dismiss notification');
  close.style.cssText = 'background:none;border:none;color:white;cursor:pointer;margin-left:10px';
  const closeIcon = document.createElement('i');
  closeIcon.className = 'fas fa-times';
  close.setAttribute('aria-hidden', 'true');
  close.appendChild(closeIcon);
  close.addEventListener('click', () => n.remove());
  n.append(icon, text, close);
  document.body.appendChild(n);
  setTimeout(() => { if (n.parentElement) n.remove(); }, duration);
}


/* ENEJISTATS REGISTER GEO CONTRACT — exact endpoint/reset semantics mirrored from register(5).html. */
function useRegisterGeoCountries(){const [countries,setCountries]=useState([]);useEffect(()=>{let cancelled=false;const c=new AbortController();fetch('/api/public/countries',{credentials:'include',cache:'no-store',signal:c.signal}).then(r=>r.ok?r.json():Promise.reject(new Error('countries request failed'))).then(d=>{if(cancelled)return;const list=Array.isArray(d)?d:(d.countries||d.data||[]);setCountries(list.map(c=>({code:c.code||c.v||c.value||c.id,name:c.name||c.l||c.label||c.code||c.v||c.value||c.id,regionLabel:c.region_label||'State / Region',subregionLabel:c.subregion_label||'LGA / Local Area'})).filter(c=>c.code&&c.name));}).catch(e=>{if(e.name!=='AbortError')setCountries([])});return()=>{cancelled=true;c.abort()};},[]);return countries}
function useRegisterGeoRegions(countryCode){const [items,setItems]=useState([]),[loading,setLoading]=useState(false),[label,setLabel]=useState('State / Region');useEffect(()=>{if(!countryCode){setItems([]);setLabel('State / Region');return}const c=new AbortController();setLoading(true);fetch('/api/public/countries/'+encodeURIComponent(String(countryCode).toUpperCase())+'/regions',{credentials:'include',cache:'no-store',signal:c.signal}).then(r=>r.ok?r.json():Promise.reject(new Error('regions request failed'))).then(d=>{const a=Array.isArray(d)?d:(d.regions||[]);setItems(a.map(x=>typeof x==='string'?x:(x?.name||x?.state||x?.region||'')).filter(Boolean));setLabel(d.region_label||'State / Region')}).catch(e=>{if(e.name!=='AbortError')setItems([])}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[countryCode]);return [items,loading,label]}
function useRegisterGeoSubregions(countryCode,region){const [items,setItems]=useState([]),[loading,setLoading]=useState(false),[label,setLabel]=useState('LGA / Local Area');useEffect(()=>{if(!countryCode||!region){setItems([]);setLabel('LGA / Local Area');return}const c=new AbortController();setLoading(true);fetch('/api/public/countries/'+encodeURIComponent(String(countryCode).toUpperCase())+'/regions/'+encodeURIComponent(region)+'/subregions',{credentials:'include',cache:'no-store',signal:c.signal}).then(r=>r.ok?r.json():Promise.reject(new Error('subregions request failed'))).then(d=>{const a=Array.isArray(d)?d:(d.subregions||[]);setItems(a.map(x=>typeof x==='string'?x:(x?.name||x?.lga||x?.subregion||'')).filter(Boolean));setLabel(d.subregion_label||'LGA / Local Area')}).catch(e=>{if(e.name!=='AbortError')setItems([])}).finally(()=>{if(!c.signal.aborted)setLoading(false)});return()=>c.abort()},[countryCode,region]);return [items,loading,label]}

