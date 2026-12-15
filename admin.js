/* ItemTrack Admin Portal: approve claims, confirm possible matches, manage reports. Admin accounts only. */
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let me=null,tab='overview',db={items:[],claims:[],users:[],log:[]};
let tt;function toast(m){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(tt);tt=setTimeout(()=>t.style.display='none',3200)}
async function api(path,method,body){
 const r=await fetch(path,{method:method||'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin'});
 let d={};try{d=await r.json()}catch(e){}
 if(!r.ok){const err=new Error(d.error||'Request failed');err.status=r.status;throw err}return d}
async function refresh(){const [i,c,u,l]=await Promise.all([api('/api/items'),api('/api/claims'),api('/api/admin/users'),api('/api/log')]);
 db.items=i.items;db.claims=c.claims;db.users=u.users;db.log=l.log}

/* same matching rules as the main site: category, color, location, date, description */
const tok=s=>new Set(String(s).toLowerCase().split(/\W+/).filter(w=>w.length>2));
const jac=(a,b)=>{const A=tok(a),B=tok(b);if(!A.size||!B.size)return 0;let n=0;A.forEach(w=>B.has(w)&&n++);return n/(A.size+B.size-n)};
function score(l,f){const r=[];let s=0;
 if(l.category===f.category){s+=30;r.push('same category')}
 if(l.color&&f.color&&l.color.trim().toLowerCase()===f.color.trim().toLowerCase()){s+=20;r.push('same color')}
 const lj=jac(l.location,f.location);if(lj>0){s+=Math.round(20*Math.min(1,lj*2));r.push('similar location')}
 const d=Math.abs(new Date(l.date)-new Date(f.date))/864e5;
 if(d<=3){s+=15;r.push('dates within 3 days')}else if(d<=7){s+=8;r.push('dates within a week')}
 const nj=Math.max(jac(l.name,f.name),jac(l.name+' '+l.description,f.name+' '+f.description));
 if(nj>0){s+=Math.round(15*Math.min(1,nj*3));r.push('similar description')}
 return{s,r}}
function matches(){const out=[],open=i=>!['Returned','Claimed'].includes(i.status);
 db.items.filter(i=>i.type==='Lost'&&open(i)).forEach(l=>db.items.filter(i=>i.type==='Found'&&open(i)).forEach(f=>{const m=score(l,f);if(m.s>=50)out.push({l,f,s:m.s,r:m.r})}));
 return out.sort((a,b)=>b.s-a.s)}

const item=id=>db.items.find(i=>i.id===id),user=id=>db.users.find(u=>u.id===id);
const pill=s=>`<span class="pill ${esc(s)}">${esc(s)}</span>`;
const empty=t=>`<div class="empty">${t}</div>`;
const pending=()=>db.claims.filter(c=>c.status==='Pending').length;
const pendingMatches=()=>matches().filter(m=>!(m.l.status==='Matched'&&m.f.status==='Matched')).length;

function vOverview(){const it=db.items,n=s=>it.filter(i=>i.status===s).length;
 const st=[['Total reports',it.length],['Pending reports',n('Pending')],['Claims to review',pending()],['Possible matches',pendingMatches()],['Returned to owners',n('Returned')],['Users',db.users.length]];
 return`<h1>Overview</h1><p class="sub">Everything that needs your decision is in the Claims and Possible Matches tabs.</p>
 <div class="stats">${st.map(([k,v])=>`<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('')}</div>
 <div class="btns"><button class="btn" data-act="tab" data-id="claims">Review claims (${pending()})</button><button class="btn alt" data-act="tab" data-id="matches">Check possible matches (${pendingMatches()})</button></div>`}

function vClaims(){return`<h1>Claim verification</h1><p class="sub">Compare the proof with the found item before approving. Items are never released automatically.</p><br>
 ${db.claims.length?db.claims.map(c=>{const it=item(c.itemId),u=user(c.by);return`<div class="panel"><div class="row"><div><h3>${esc(it?it.name:'Removed item')}</h3>
 <p class="mut">${it?esc(it.category)+' · '+esc(it.color)+' · found at '+esc(it.location)+' · '+esc(it.date):''}</p></div>${pill(c.status)}</div>
 <p style="margin:8px 0"><b>${esc(c.name)}</b> (ID ${esc(c.sid)}) · ${esc(c.date)}${u?' · '+esc(u.email)+' · '+esc(u.contactNo):''}</p>
 <p style="background:var(--bg);padding:10px;border-radius:9px">“${esc(c.proof)}”</p>
 <div class="btns">${c.status==='Pending'?`<button class="btn ok" data-act="approve" data-id="${c.id}">Approve</button><button class="btn bad" data-act="reject" data-id="${c.id}">Reject</button>`:''}
 ${c.status==='Approved'&&it&&it.status==='Claimed'?`<button class="btn" data-act="return" data-id="${it.id}">Mark as returned to owner</button>`:''}</div></div>`}).join(''):empty('No claim requests yet.')}`}

function vMatches(){const m=matches();return`<h1>Possible matches</h1><p class="sub">Compared by category, color, location, date and description.</p><br>
 <div class="note">These are only possible matches. Similar details do not guarantee the same object; confirm only after checking.</div>
 ${m.length?m.map(x=>{const done=x.l.status==='Matched'&&x.f.status==='Matched';return`<div class="panel"><div class="row"><span class="score">${x.s}% match</span>
 ${done?'<span class="pill Found">Match confirmed</span>':`<button class="btn" data-act="confirm" data-l="${x.l.id}" data-f="${x.f.id}">Confirm match</button>`}</div>
 <p class="mut">${esc(x.r.join(', '))}</p><div class="g2" style="margin-top:10px">
 <div><span class="pill Lost">Lost</span><h3>${esc(x.l.name)}</h3><p class="mut">${esc(x.l.color)} · ${esc(x.l.location)} · ${esc(x.l.date)}<br>by ${esc(x.l.reporterName)}</p></div>
 <div><span class="pill Found">Found</span><h3>${esc(x.f.name)}</h3><p class="mut">${esc(x.f.color)} · ${esc(x.f.location)} · ${esc(x.f.date)}<br>by ${esc(x.f.reporterName)}</p></div></div></div>`}).join(''):empty('No possible matches yet.')}`}

const vReports=()=>`<h1>All reports</h1><p class="sub">Delete wrong or duplicate reports. Deleting also removes the claims attached to it.</p><br>
 <div class="tw"><table><thead><tr><th></th><th>Item</th><th>Type</th><th>Reported by</th><th>Date</th><th>Status</th><th></th></tr></thead><tbody>
 ${db.items.length?db.items.map(i=>`<tr><td>${i.image?`<img class="thumb" src="${esc(i.image)}" alt="">`:''}</td><td><b>${esc(i.name)}</b><br><span class="mut">${esc(i.code)} · ${esc(i.location)}</span></td>
 <td>${pill(i.type)}</td><td>${esc(i.reporterName)}</td><td>${esc(i.date)}</td><td>${pill(i.status)}</td>
 <td><button class="btn bad" data-act="del" data-id="${i.id}">Delete</button></td></tr>`).join(''):'<tr><td colspan="7">No reports yet.</td></tr>'}</tbody></table></div>`;

function vRecovery(){const r=db.items.filter(i=>i.status==='Returned');
 return`<h1>Item recovery records</h1><p class="sub">Items that were verified and returned to their owners.</p><br>
 <div class="tw"><table><thead><tr><th>Item</th><th>Returned to</th><th>Date returned</th></tr></thead><tbody>
 ${r.length?r.map(i=>{const c=db.claims.find(x=>x.itemId===i.id&&x.status==='Approved');return`<tr><td><b>${esc(i.name)}</b><br><span class="mut">${esc(i.code)}</span></td>
 <td>${c?esc(c.name)+' ('+esc(c.sid)+')':'—'}</td><td>${esc(i.returnedAt||'—')}</td></tr>`}).join(''):'<tr><td colspan="3">Nothing returned yet.</td></tr>'}</tbody></table></div>`}

const vUsers=()=>`<h1>Users</h1><br><div class="tw"><table><thead><tr><th>Name</th><th>ID number</th><th>Role</th><th>Email</th><th>Contact</th><th>Joined</th></tr></thead><tbody>
 ${db.users.map(u=>`<tr><td><b>${esc(u.firstName+' '+u.lastName)}</b></td><td>${esc(u.idNumber)}</td><td>${esc(u.role)}</td><td>${esc(u.email)}</td><td>${esc(u.contactNo)}</td><td>${esc(String(u.createdAt).slice(0,10))}</td></tr>`).join('')}</tbody></table></div>`;
const vLog=()=>`<h1>System activity</h1><br>${db.log.length?db.log.map(l=>`<div class="panel"><b>${esc(l.text)}</b><p class="mut">${esc(l.who)} · ${esc(l.t)}</p></div>`).join(''):empty('No activity yet.')}`;

const TABS=[['overview','Overview'],['claims','Claims'],['matches','Possible Matches'],['reports','All Reports'],['recovery','Recovery Records'],['users','Users'],['log','Activity Log']];
function render(){const V={overview:vOverview,claims:vClaims,matches:vMatches,reports:vReports,recovery:vRecovery,users:vUsers,log:vLog};
 const badge={claims:pending(),matches:pendingMatches()};
 $('#app').innerHTML=`<div class="atop"><div><b>ItemTrack Admin</b><small>Andres Bonifacio College</small></div>
 <div class="who"><span>${esc(me.firstName+' '+me.lastName)}</span><button class="btn alt" data-act="logout">Log out</button></div></div>
 <div class="amain"><div class="page"><div class="atabs">${TABS.map(([k,n])=>`<button data-act="tab" data-id="${k}" class="${tab===k?'on':''}">${n}${badge[k]?`<span class="dot">${badge[k]}</span>`:''}</button>`).join('')}</div>${V[tab]()}</div></div>`}

const run=fn=>fn().catch(e=>{if(e.status===401||e.status===403)location.replace('/');else toast(e.message)});
const reload=async m=>{await refresh();render();if(m)toast(m)};
document.addEventListener('click',e=>{const el=e.target.closest('[data-act]');if(!el)return;const a=el.dataset.act,id=el.dataset.id;
 if(a==='tab'){tab=id;render();run(()=>reload())}
 else if(a==='logout')run(async()=>{await api('/api/auth/logout','POST');location.replace('/')});
 else if(a==='approve'||a==='reject')run(async()=>{await api('/api/claims/'+id,'PATCH',{action:a});await reload('Claim '+(a==='approve'?'approved':'rejected')+'.')});
 else if(a==='return')run(async()=>{await api('/api/items/'+id+'/return','PATCH');await reload('Recorded as returned.')});
 else if(a==='confirm')run(async()=>{await api('/api/matches/confirm','POST',{lostId:+el.dataset.l,foundId:+el.dataset.f});await reload('Match confirmed.')});
 else if(a==='del'){if(el.dataset.sure!=='1'){el.dataset.sure='1';el.textContent='Click again to confirm';return}
  run(async()=>{await api('/api/items/'+id,'DELETE');await reload('Report deleted.')})}});
/* start: only a signed-in Admin stays on this page (the server also blocks everyone else) */
const showError=(title,msg)=>{$('#app').innerHTML=`<div class="amain"><div class="page"><h1>${esc(title)}</h1><p class="sub">${esc(msg)}</p></div></div>`};
(async()=>{
 try{me=(await api('/api/auth/me')).user}
 catch(e){
  if(e.status===401)return location.replace('/');            // not signed in
  return showError('Cannot reach the ItemTrack server','Make sure npm start is running and open http://localhost:3000/admin (not Live Server).')}
 if(me.role!=='Admin')return location.replace('/');           // signed in, but not an Admin
 try{await refresh();render()}
 catch(e){showError('Could not load admin data',e.message+'. Check that PostgreSQL is available and that the npm start terminal shows no red errors, then reload.')}
})();