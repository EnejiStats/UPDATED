/* EnejiStats Supervisor Dashboard shared browser utilities. Live API only. */
(function(g){
  const h=preact.h, render=preact.render;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function api(path, options={}){
    const opts={credentials:'include',cache:'no-store',...options,headers:{...(options.body instanceof FormData?{}:{'Content-Type':'application/json'}),...(options.headers||{})}};
    if(opts.body && !(opts.body instanceof FormData) && typeof opts.body!=='string') opts.body=JSON.stringify(opts.body);
    const r=await fetch(path,opts); let data=null; const raw=await r.text();
    try{data=raw?JSON.parse(raw):null}catch{data={detail:raw||'Unexpected server response'}};
    if(!r.ok) throw new Error(data?.detail||data?.message||`Request failed (${r.status})`);
    return data;
  }
  async function identity(){
    const d=await api('/api/supervisor/session');
    const u=d?.user||d?.data?.user||d?.data||d;
    const role=String(u?.role||u?.user_type||'').toLowerCase();
    if(role && !['supervisor','admin'].includes(role)) throw new Error('This account does not have supervisor dashboard access.');
    const id=String(d?.supervisor_id||u?.supervisor_id||u?.user_id||u?.id||u?._id||'');
    if(!id) throw new Error('Your supervisor account identifier could not be resolved. Please sign in again.');
    return {user:u,id};
  }
  const money=v=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',maximumFractionDigits:2}).format(Number(v||0));
  const date=v=>{if(!v)return '—';const d=new Date(v);return isNaN(d)?String(v):d.toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})};
  const shortDate=v=>{if(!v)return '—';const d=new Date(v);return isNaN(d)?String(v):d.toLocaleDateString('en-GB',{dateStyle:'medium'})};
  const pick=(o,...ks)=>{for(const k of ks)if(o?.[k]!==undefined&&o?.[k]!==null&&o?.[k]!=='')return o[k];return '—'};
  const badge=s=>{const x=String(s||'unknown').toLowerCase().replace(/[_-]/g,' ');let c='neutral';if(/approved|active|online|completed|paid/.test(x))c='good';else if(/pending|progress|review|standby/.test(x))c='warn';else if(/reject|fail|cancel|offline|expired/.test(x))c='bad';return h('span',{class:`sv-badge ${c}`},x)};
  const btn=(label,fn,kind='secondary',disabled=false)=>h('button',{class:`sv-btn ${kind}`,onClick:fn,disabled},label);
  const input=(label,value,onChange,props={})=>h('label',{class:'sv-field'},h('span',null,label),h('input',{value:value??'',onInput:e=>onChange(e.target.value),...props}));
  const select=(label,value,onChange,items,props={})=>h('label',{class:'sv-field'},h('span',null,label),h('select',{value:value??'',onChange:e=>onChange(e.target.value),...props},h('option',{value:''},'Select…'),...items.map(x=>h('option',{value:typeof x==='string'?x:x.value},typeof x==='string'?x:x.label))));
  const textarea=(label,value,onChange,props={})=>h('label',{class:'sv-field'},h('span',null,label),h('textarea',{value:value??'',onInput:e=>onChange(e.target.value),rows:props.rows||3,...props}));
  const panel=(title,sub,actions,...children)=>h('section',{class:'sv-panel'},h('div',{class:'sv-panel-head'},h('div',null,h('h2',null,title),sub?h('p',null,sub):null),actions||null),...children);
  const stat=(label,value,detail)=>h('div',{class:'sv-stat'},h('span',null,label),h('strong',null,value??'—'),detail?h('small',null,detail):null);
  const table=(cols,rows,empty='No live records found.')=>h('div',{class:'sv-table-wrap'},h('table',null,h('thead',null,h('tr',null,...cols.map(c=>h('th',null,c.label)))),h('tbody',null,rows.length?rows.map((r,i)=>h('tr',{key:r.id||r._id||i},...cols.map(c=>h('td',null,c.render?c.render(r):pick(r,...(c.keys||[c.key])))))):h('tr',null,h('td',{colSpan:cols.length,class:'sv-empty'},empty)))));
  function mount(App){const node=document.getElementById('app');render(h(App),node)}
  function start(App){mount(function Boot(){const [ctx,setCtx]=preactHooks.useState(null),[error,setError]=preactHooks.useState('');preactHooks.useEffect(()=>{identity().then(setCtx).catch(e=>setError(e.message))},[]);if(error)return h('div',{class:'sv-error'},h('strong',null,'Unable to load dashboard'),h('p',null,error));if(!ctx)return h('div',{class:'sv-loading'},'Loading live supervisor data…');return h(App,{...ctx})})}
  g.SV={h,render,api,identity,money,date,shortDate,pick,badge,btn,input,select,textarea,panel,stat,table,start,esc};
})(window);
