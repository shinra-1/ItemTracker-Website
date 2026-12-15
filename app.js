const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const K='itemtrack_paper_v1',SK='itemtrack_paper_session';
const CATS=['Identification Cards','Wallets & Money','Mobile Phones','Notebooks & Books','Keys','Bags & Bottles','Electronics','Clothing & Accessories','Other'];
const today=()=>new Date().toISOString().slice(0,10);
let db={items:[],claims:[],log:[]},me=null,view='dashboard',F={q:'',type:'All',cat:'All',st:'All'};
let tt;function toast(m){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(tt);tt=setTimeout(()=>t.style.display='none',3200)}
const isAdmin=()=>me&&me.role==='Admin';
/* ---------- database access (talks to the Node + SQLite server) ---------- */
async function api(path,method,body){
 const r=await fetch(path,{method:method||'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin'});
 let d={};try{d=await r.json()}catch(e){}
 if(!r.ok){const err=new Error(d.error||'Request failed');err.status=r.status;throw err}return d}
async function refresh(){
 const [i,c]=await Promise.all([api('/api/items'),api('/api/claims')]);
 db.items=i.items;db.claims=c.claims;db.log=isAdmin()?(await api('/api/log')).log:[]}

/* ---------- automated item matching (paper: description, category, color, location, date) ---------- */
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
function allMatches(){const out=[];
 db.items.filter(i=>i.type==='Lost'&&!['Returned','Claimed'].includes(i.status)).forEach(l=>
 db.items.filter(i=>i.type==='Found'&&!['Returned','Claimed'].includes(i.status)).forEach(f=>{const m=score(l,f);if(m.s>=50)out.push({l,f,s:m.s,r:m.r})}));
 return out.sort((a,b)=>b.s-a.s)}

/* ---------- views ---------- */
const itemCard=i=>`<article class="card" tabindex="0" data-act="open" data-id="${i.id}">${i.image?`<img src="${esc(i.image)}" alt="">`:''}
<div class="row"><span class="pill ${esc(i.type)}">${esc(i.type)}</span><span class="pill ${esc(i.status)}">${esc(i.status)}</span></div>
<h3>${esc(i.name)}</h3><p>${esc(i.category)} · ${esc(i.color)}</p><p class="mut">${esc(i.location)} · ${esc(i.date)}</p></article>`;
const grid=l=>l.length?l.map(itemCard).join(''):'<div class="empty">No reports found.</div>';
function filtered(){const q=F.q.trim().toLowerCase();
 return db.items.filter(i=>(F.type==='All'||i.type===F.type)&&(F.cat==='All'||i.category===F.cat)&&(F.st==='All'||i.status===F.st)&&
 (!q||[i.name,i.description,i.location,i.color,i.category].some(x=>String(x).toLowerCase().includes(q))))}
const opts=(a,s)=>a.map(x=>`<option ${x===s?'selected':''}>${esc(x)}</option>`).join('');

function vDash(){const it=db.items,c=s=>it.filter(i=>i.status===s).length;
 const st=[['Total reports',it.length],['Pending',c('Pending')],['Matched',c('Matched')],['Claim requests',db.claims.filter(x=>x.status==='Pending').length],['Returned',c('Returned')]];
 return`<h1>Welcome, ${esc(me.firstName)}</h1><p class="sub">${esc(me.role)} · Andres Bonifacio College</p>
 <div class="stats">${st.map(([k,v])=>`<div class="stat"><span>${k}</span><b>${v}</b></div>`).join('')}</div>
 <div class="bar"><h2>Recent reports</h2><button class="btn" data-act="nav" data-id="report">+ Report an item</button></div>
 <div class="grid">${grid(it.slice(0,6))}</div>`}
const vBrowse=()=>`<h1>Browse &amp; search</h1><p class="sub">Search by name, description, location, color, category or status.</p><br>
 <div class="filters"><input id="fq" placeholder="Search items…" value="${esc(F.q)}" aria-label="Search">
 <select id="ft">${opts(['All','Lost','Found'],F.type)}</select><select id="fc">${opts(['All',...CATS],F.cat)}</select>
 <select id="fs">${opts(['All','Pending','Matched','Claimed','Returned'],F.st)}</select></div><div class="grid" id="results">${grid(filtered())}</div>`;
const vReport=()=>`<h1>Report an item</h1><p class="sub">Accurate details help the system find possible matches.</p>
 <form id="reportForm" class="panel form"><div class="g2"><div><label>Report type</label><select name="type"><option>Lost</option><option>Found</option></select></div>
 <div><label>Category</label><select name="category">${opts(CATS)}</select></div></div>
 <label>Item name</label><input name="name" required maxlength="100" placeholder="e.g. Black umbrella">
 <div class="g2"><div><label>Color</label><input name="color" required maxlength="40" placeholder="e.g. Black"></div>
 <div><label>Date lost / found</label><input name="date" type="date" required max="${today()}" value="${today()}"></div></div>
 <label>Location on campus</label><input name="location" required maxlength="120" placeholder="e.g. Library, Canteen, Room 302">
 <label>Description</label><textarea name="description" rows="3" required maxlength="800" placeholder="Brand, markings, stickers, contents…"></textarea>
 <label>Photograph (optional)</label><input name="image" type="file" accept="image/*"><br>
 <button class="btn" type="submit">Submit report</button></form>`;
const vMine=()=>`<h1>My reports</h1><br><div class="grid">${grid(db.items.filter(i=>i.by===me.id))}</div>`;
function vMatches(){let m=allMatches();if(!isAdmin())m=m.filter(x=>x.l.by===me.id||x.f.by===me.id);
 return`<h1>Possible matches</h1><p class="sub">Compared by category, color, location, date and description.</p><br>
 <div class="note">These are only possible matches. A similar description does not guarantee the same object, and the final decision stays with school staff.</div>
 ${m.length?m.map(x=>`<div class="panel"><div class="row"><span class="score">${x.s}% match</span>
 ${isAdmin()&&!(x.l.status==='Matched'&&x.f.status==='Matched')?`<button class="btn" data-act="confirm" data-l="${x.l.id}" data-f="${x.f.id}">Confirm match</button>`:(x.l.status==='Matched'&&x.f.status==='Matched'?'<span class="pill Found">Match confirmed</span>':'')}</div>
 <p class="mut">${esc(x.r.join(', '))}</p><div class="g2" style="margin-top:10px">
 <div><span class="pill Lost">Lost</span><h3 data-act="open" data-id="${x.l.id}" style="cursor:pointer">${esc(x.l.name)}</h3><p class="mut">${esc(x.l.location)} · ${esc(x.l.date)}</p></div>
 <div><span class="pill Found">Found</span><h3 data-act="open" data-id="${x.f.id}" style="cursor:pointer">${esc(x.f.name)}</h3><p class="mut">${esc(x.f.location)} · ${esc(x.f.date)}</p></div></div></div>`).join(''):'<div class="empty">No possible matches yet.</div>'}`}
function vClaims(){const l=isAdmin()?db.claims:db.claims.filter(c=>c.by===me.id);
 return`<h1>${isAdmin()?'Claim verification':'My claims'}</h1><p class="sub">Items are released only after an administrator verifies ownership.</p><br>
 ${l.length?l.map(c=>{const it=db.items.find(i=>i.id===c.itemId);return`<div class="panel"><div class="row"><div><h3>${esc(it?it.name:'Removed item')}</h3>
 <p class="mut">${esc(c.name)} (${esc(c.sid)}) · ${esc(c.date)}</p></div><span class="pill ${esc(c.status)}">${esc(c.status)}</span></div>
 <p style="margin:8px 0;background:var(--bg);padding:10px;border-radius:9px">“${esc(c.proof)}”</p>
 ${isAdmin()&&c.status==='Pending'?`<button class="btn ok" data-act="approve" data-id="${c.id}">Approve</button> <button class="btn bad" data-act="reject" data-id="${c.id}">Reject</button>`:''}
 ${isAdmin()&&c.status==='Approved'&&it&&it.status==='Claimed'?`<button class="btn" data-act="return" data-id="${it.id}">Mark as returned to owner</button>`:''}</div>`}).join(''):'<div class="empty">No claim requests.</div>'}`}
const vLog=()=>`<h1>System activity</h1><br>${db.log.length?db.log.slice(0,100).map(l=>`<div class="panel"><b>${esc(l.text)}</b><p class="mut">${esc(l.who)} · ${esc(l.t)}</p></div>`).join(''):'<div class="empty">No activity yet.</div>'}`;

function vAuth(mode,err){const su=mode==='up';
 return`<div class="auth"><div class="acard"><div class="ahead"><b>ItemTrack</b><p>Lost and Found Management System · Andres Bonifacio College</p></div><div class="abody">
 <div class="tabs"><button data-act="mode" data-id="in" class="${su?'':'on'}">Sign in</button><button data-act="mode" data-id="up" class="${su?'on':''}">Sign up</button></div>
 ${err?`<div class="msg" role="alert">${esc(err)}</div>`:''}
 ${su?`<form id="signupForm"><label>Account type</label><select name="role"><option>Student</option><option>Teacher</option></select>
 <div class="g2"><div><label>First name</label><input name="firstName" required></div><div><label>Last name</label><input name="lastName" required></div></div>
 <div class="g2"><div><label>ID number</label><input name="idNumber" required></div><div><label>Contact no.</label><input name="contactNo" type="tel" required></div></div>
 <label>Email</label><input name="email" type="email" required><label>Password (min. 6)</label><input name="password" type="password" minlength="6" required><br><button class="btn" style="width:100%">Create account</button></form>`
 :`<form id="loginForm"><label>ID number</label><input name="idNumber" required autocomplete="username"><label>Password</label><input name="password" type="password" required autocomplete="current-password"><br><button class="btn" style="width:100%">Sign in</button></form>`}</div></div></div>`}

const TITLES={dashboard:'Dashboard',browse:'Browse Items',report:'Report an Item',mine:'My Reports',matches:'Possible Matches',claims:'Claim Verification',log:'Activity Log'};
function navBtn(k,label,badge){const on=view===k;
 return`<li><button type="button" data-act="nav" data-id="${k}" class="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-medium transition-all cursor-pointer ${on?'bg-[#2364D2] text-white shadow-sm':'text-slate-300 hover:text-white hover:bg-white/10'}">
 <span class="w-1.5 h-1.5 rounded-full bg-current ${on?'opacity-80':'opacity-60'}"></span><span class="flex-1 text-left">${label}</span>
 ${badge?`<span class="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-white/15 text-white">${badge}</span>`:''}</button></li>`}
function render(err,mode){const a=$('#app');document.body.classList.toggle('login-bg',!me);document.body.classList.toggle('app-bg',!!me);
 if(!me){a.innerHTML=vAuth(mode||window._mode||'in',err);return}
 const ini=((me.firstName[0]||'')+(me.lastName[0]||'')).toUpperCase(),pend=db.claims.filter(c=>c.status==='Pending').length;
 const V={dashboard:vDash,browse:vBrowse,report:vReport,mine:vMine,matches:vMatches,claims:vClaims,log:vLog};
 const sec=t=>`<div class="px-3 mb-2 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400/80">${t}</div>`;
 a.innerHTML=`<div class="flex min-h-screen">
 <div id="backdrop" data-act="sb" class="hidden fixed inset-0 z-30 bg-slate-900/50 lg:hidden"></div>
 <aside id="sidebar" class="fixed lg:sticky top-0 left-0 z-40 h-screen w-[240px] shrink-0 bg-[#162A4C] text-white flex flex-col justify-between transition-transform duration-300 -translate-x-full lg:translate-x-0 select-none overflow-y-auto">
  <div>
   <div class="px-5 pt-6 pb-5 flex items-center justify-between">
    <div class="flex items-center gap-3 cursor-pointer" data-act="nav" data-id="dashboard">
     <div class="w-9 h-9 rounded-xl bg-white flex items-center justify-center shadow-sm shrink-0"><span class="text-[#162A4C] font-extrabold text-xl leading-none">I</span></div>
     <div class="min-w-0"><div class="text-[17px] font-bold tracking-tight leading-tight">ItemTrack</div>
     <div class="text-[9px] font-semibold tracking-[0.06em] uppercase text-slate-300/80 truncate mt-0.5">Andres Bonifacio College</div></div></div>
    <button type="button" data-act="sb" aria-label="Close menu" class="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-white/10 text-lg leading-none">&times;</button></div>
   <nav class="px-3.5 mt-2 space-y-6" aria-label="Main navigation">
    <div>${sec('Workspace')}<ul class="space-y-1">${navBtn('dashboard','Dashboard')}${navBtn('browse','Browse Items')}${navBtn('report','Report an Item')}${navBtn('mine','My Reports')}${navBtn('matches','Possible Matches')}${navBtn('claims',isAdmin()?'Claim Verification':'My Claims',isAdmin()&&pend?pend:0)}</ul></div>
    ${isAdmin()?`<div>${sec('Administration')}<ul class="space-y-1">${navBtn('log','Activity Log')}</ul></div>`:''}
   </nav></div>
  <div class="p-4 border-t border-white/10 space-y-2.5">
   <div class="flex items-center gap-3 px-2 py-1.5 rounded-xl bg-white/5">
    <div class="w-9 h-9 rounded-full bg-white text-[#162A4C] font-bold text-xs flex items-center justify-center shrink-0">${esc(ini)}</div>
    <div class="min-w-0"><div class="text-[13px] font-semibold truncate">${esc(me.firstName+' '+me.lastName)}</div>
    <div class="flex items-center gap-1.5 mt-0.5"><span class="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span><span class="text-[11px] text-emerald-300 font-medium truncate">Signed In &bull; ${esc(me.role)}</span></div></div></div>
   <button type="button" data-act="logout" class="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-red-500/20 text-slate-200 hover:text-red-200 border border-white/10 text-xs font-semibold transition-all cursor-pointer">Log Out</button></div>
 </aside>
 <div class="flex-1 flex flex-col min-w-0">
  <header class="sticky top-0 z-20 bg-white border-b border-[#E5EAF2] px-4 sm:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
   <div class="flex items-center gap-3 min-w-0">
    <button type="button" data-act="sb" aria-label="Open menu" class="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100 cursor-pointer"><svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"/></svg></button>
    <div class="min-w-0"><div class="text-lg sm:text-[20px] font-bold text-[#162A4C] tracking-tight truncate leading-tight">${TITLES[view]||'Dashboard'}</div><div class="text-xs text-slate-400 font-medium truncate mt-0.5">Andres Bonifacio College</div></div></div>
   <div class="hidden md:flex items-center flex-1 max-w-md mx-4"><input id="gsearch" type="search" value="${esc(F.q)}" placeholder="Search items and reports..." aria-label="Search items" class="w-full pl-4 pr-4 py-2 rounded-xl bg-[#F7F9FC] border border-[#E5EAF2] text-sm"></div>
   <details class="menu"><summary aria-label="Profile menu">${esc(ini)}</summary><div class="pop"><div class="who"><b>${esc(me.firstName+' '+me.lastName)}</b><div class="mut">${esc(me.role)}</div></div>
    <button data-act="nav" data-id="dashboard">Dashboard</button><button data-act="nav" data-id="mine">My Reports</button><button class="out" data-act="logout">Log out</button></div></details>
  </header>
  <main class="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-8 py-6 sm:py-8"><div class="page">${(V[view]||vDash)()}</div></main>
 </div></div>`}

function openItem(id){const i=db.items.find(x=>x.id==id);if(!i)return;
 const canClaim=i.type==='Found'&&!['Claimed','Returned'].includes(i.status)&&i.by!==me.id;
 const reporter=i.reporterName?{firstName:i.reporterName,lastName:''}:null;
 const canDel=isAdmin()||(i.by===me.id&&i.status==='Pending');
 $('#dlg').innerHTML=`<div class="dbody">${i.image?`<img src="${esc(i.image)}" alt="${esc(i.name)}">`:''}
 <div class="row"><span class="pill ${esc(i.type)}">${esc(i.type)}</span><span class="pill ${esc(i.status)}">${esc(i.status)}</span><span class="mut">${esc(i.code)}</span></div>
 <h2>${esc(i.name)}</h2><p style="margin-top:6px">${esc(i.description)}</p>
 <div class="facts"><div><span>Category</span>${esc(i.category)}</div><div><span>Color</span>${esc(i.color)}</div><div><span>Location</span>${esc(i.location)}</div><div><span>Date</span>${esc(i.date)}</div>
 <div><span>Reported by</span>${esc(reporter?reporter.firstName+' '+reporter.lastName:'Unknown')}</div></div>
 ${canClaim?`<form id="claimForm" data-id="${i.id}"><h3>Claim this item</h3><label>Full name</label><input name="name" required value="${esc(me.firstName+' '+me.lastName)}">
 <label>ID number</label><input name="sid" required value="${esc(me.idNumber)}"><label>Proof of ownership</label>
 <textarea name="proof" rows="3" required maxlength="800" placeholder="Describe markings, contents, or details only the owner would know"></textarea><br><button class="btn">Submit claim</button></form>`
 :(i.type==='Lost'?'<p class="mut">Found this item? Submit a “Found” report so it can be matched.</p>':'')}
 <br>${canDel?`<button class="btn bad" data-act="del" data-id="${i.id}">Delete report</button> `:''}<button class="btn alt" data-act="close">Close</button>
 ${i.by===me.id&&!canDel?'<p class="mut" style="margin-top:10px">This report is already matched or processed, so only an administrator can delete it.</p>':''}</div>`;$('#dlg').showModal()}

/* ---------- events ---------- */
const fail=e=>{if(e.status===401){me=null;render('Please sign in again.','in')}else toast(e.message)};
const run=fn=>fn().catch(fail);
document.addEventListener('click',e=>{
 if(!e.target.closest('.menu'))document.querySelectorAll('.menu[open]').forEach(d=>d.removeAttribute('open'));
 const el=e.target.closest('[data-act]');if(!el)return;const a=el.dataset.act,id=el.dataset.id;
 if(a==='mode'){window._mode=id;render(null,id)}
 else if(a==='nav'){view=id;$('#dlg').open&&$('#dlg').close();render();
  if(id!=='report')refresh().then(()=>{if(view===id)render()}).catch(()=>{})}
 else if(a==='open')openItem(id);
 else if(a==='sb'){$('#sidebar').classList.toggle('-translate-x-full');$('#backdrop').classList.toggle('hidden')}
 else if(a==='close')$('#dlg').close();
 else if(a==='logout')run(async()=>{await api('/api/auth/logout','POST');me=null;view='dashboard';db={items:[],claims:[],log:[]};render()});
 else if(a==='confirm')run(async()=>{await api('/api/matches/confirm','POST',{lostId:+el.dataset.l,foundId:+el.dataset.f});await refresh();render();toast('Match confirmed.')});
 else if(a==='approve'||a==='reject')run(async()=>{await api('/api/claims/'+id,'PATCH',{action:a});await refresh();render();toast('Claim '+(a==='approve'?'approved':'rejected')+'.')});
 else if(a==='return')run(async()=>{await api('/api/items/'+id+'/return','PATCH');await refresh();render();toast('Recorded as returned.')});
 else if(a==='del'){
  if(el.dataset.sure!=='1'){el.dataset.sure='1';el.textContent='Click again to confirm delete';return}
  run(async()=>{await api('/api/items/'+id,'DELETE');$('#dlg').close();await refresh();render();toast('Report deleted.')})}
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('.card'))e.target.click()});
document.addEventListener('input',e=>{
 if(e.target.id==='gsearch'){F.q=e.target.value;if(view!=='browse'){view='browse';render();const g=$('#gsearch');g.focus();g.setSelectionRange(g.value.length,g.value.length)}else{$('#results').innerHTML=grid(filtered());const q=$('#fq');if(q)q.value=F.q}return}
 const m={fq:'q',ft:'type',fc:'cat',fs:'st'}[e.target.id];if(m){F[m]=e.target.value;$('#results').innerHTML=grid(filtered())}});
function shrink(file){return new Promise(res=>{const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const k=Math.min(1,480/Math.max(im.width,im.height)),c=document.createElement('canvas');
 c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);res(c.toDataURL('image/jpeg',.7))};im.onerror=()=>res('');im.src=r.result};r.onerror=()=>res('');r.readAsDataURL(file)})}
const val=(fd,k,n)=>String(fd.get(k)||'').trim().slice(0,n||200);
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target,fd=new FormData(f);
 if(f.id==='signupForm')run(async()=>{
  try{await api('/api/auth/signup','POST',{role:fd.get('role'),firstName:val(fd,'firstName',60),lastName:val(fd,'lastName',60),idNumber:val(fd,'idNumber',40),
   contactNo:val(fd,'contactNo',30),email:val(fd,'email',120),password:String(fd.get('password')||'')})}
  catch(x){return render(x.message,'up')}
  window._mode='in';render('Account created. Please sign in.','in')});
 else if(f.id==='loginForm')run(async()=>{
  try{me=(await api('/api/auth/login','POST',{idNumber:val(fd,'idNumber',40),password:String(fd.get('password')||'')})).user}
  catch(x){return render(x.message,'in')}
  if(me.role==='Admin')return location.replace('/admin');view='dashboard';await refresh();render()});
 else if(f.id==='reportForm')run(async()=>{const file=fd.get('image'),img=file&&file.size?await shrink(file):'';
  await api('/api/items','POST',{type:fd.get('type'),category:val(fd,'category',60),name:val(fd,'name',100),color:val(fd,'color',40),location:val(fd,'location',120),
   date:val(fd,'date',10)||today(),description:val(fd,'description',800),image:img});
  await refresh();view='mine';render();toast('Report submitted.')});
 else if(f.id==='claimForm')run(async()=>{
  await api('/api/items/'+f.dataset.id+'/claims','POST',{name:val(fd,'name',120),sid:val(fd,'sid',40),proof:val(fd,'proof',800)});
  $('#dlg').close();await refresh();view='claims';render();toast('Claim sent for verification.')});
});
/* start: restore the signed-in session from the server, if any */
(async()=>{try{me=(await api('/api/auth/me')).user;if(me.role==='Admin')return location.replace('/admin');await refresh()}catch(e){me=null}render()})();