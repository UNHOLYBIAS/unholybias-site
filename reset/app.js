(function(){
'use strict';
const C = CONTENT, K = Core;
const SB = 'https://mdsknfeziyduphhuvujy.supabase.co', SBKEY = 'sb_publishable_WxdNrGFJhsIIlYrWdF9sQg_d5WKleM4';
const $ = (s,r=document) => r.querySelector(s), $$ = (s,r=document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const app = $('#app'), overlay = $('#overlay');
const now = () => Date.now();
let D = null, KEY = null, vault = null, tab = 'home', tick = null, otick = null, lastActive = now(), lesson = null, range = 30;

/* ---------- storage: one AES-GCM encrypted record in IndexedDB ---------- */
const idb = () => new Promise((ok,no) => { const r = indexedDB.open('reset',1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function dbDo(mode, fn){ const db = await idb(); return new Promise((ok,no) => { const t = db.transaction('kv',mode), q = fn(t.objectStore('kv')); t.oncomplete = () => { db.close(); ok(q.result); }; t.onerror = t.onabort = () => { db.close(); no(t.error); }; }); }
const b64 = u => { let s = ''; new Uint8Array(u).forEach(b => s += String.fromCharCode(b)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rand = n => crypto.getRandomValues(new Uint8Array(n));
async function passKey(pass, salt){
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2', hash:'SHA-256', salt, iterations:600000}, base, {name:'AES-GCM',length:256}, false, ['wrapKey','unwrapKey']);
}
async function wrap(key, kek){ const iv = rand(12); return {iv:b64(iv), k:b64(await crypto.subtle.wrapKey('raw', key, kek, {name:'AES-GCM',iv}))}; }
const unwrap = (w, kek) => crypto.subtle.unwrapKey('raw', unb64(w.k), kek, {name:'AES-GCM',iv:unb64(w.iv)}, {name:'AES-GCM',length:256}, true, ['encrypt','decrypt']);
async function seal(obj){ const iv = rand(12); return {iv:b64(iv), c:b64(await crypto.subtle.encrypt({name:'AES-GCM',iv}, KEY, new TextEncoder().encode(JSON.stringify(obj))))}; }
async function open_(box, key){ return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(box.iv)}, key, unb64(box.c)))); }
let chain = Promise.resolve();
function save(push=true){
  if (!D) return chain;
  D.peakLevel = Math.max(D.peakLevel||1, K.level(D, now()).n);
  D.updated = now();
  const snapshot = JSON.parse(JSON.stringify(D));
  chain = chain.then(async () => { if (!vault) return; vault.data = await seal(snapshot); await dbDo('readwrite', s => s.put(vault,'vault')); })
    .catch(() => toast('Could not save. Check that storage is allowed and not full.'));
  if (push) schedulePush();
  return chain;
}
async function createVault(pass, data){
  const salt = rand(16); KEY = await crypto.subtle.generateKey({name:'AES-GCM',length:256}, true, ['encrypt','decrypt']);
  vault = {v:1, salt:b64(salt), pass:await wrap(KEY, await passKey(pass, salt))};
  D = data; await save(false);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
}
async function unlockWith(v, key){ const data = await open_(v.data, key); vault = v; KEY = key; D = data; }

/* ---------- biometric unlock (WebAuthn PRF) ---------- */
async function prfKey(credId, salt){
  const a = await navigator.credentials.get({publicKey:{challenge:rand(32), allowCredentials:[{type:'public-key',id:unb64(credId)}], userVerification:'required', extensions:{prf:{eval:{first:unb64(salt)}}}}});
  const out = a.getClientExtensionResults().prf?.results?.first;
  if (!out) throw new Error('unsupported');
  return crypto.subtle.importKey('raw', out, 'AES-GCM', false, ['wrapKey','unwrapKey']);
}
async function enableBio(){
  const salt = b64(rand(32));
  const cred = await navigator.credentials.create({publicKey:{challenge:rand(32), rp:{name:'Reset'}, user:{id:rand(16), name:'reset', displayName:'Reset'},
    pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}], authenticatorSelection:{authenticatorAttachment:'platform', userVerification:'required'}, extensions:{prf:{}}}});
  if (!cred.getClientExtensionResults().prf?.enabled) throw new Error('unsupported');
  const id = b64(cred.rawId);
  vault.bio = Object.assign({id, salt}, await wrap(KEY, await prfKey(id, salt)));
  await save(false);
}

/* ---------- optional encrypted backup ---------- */
async function sb(path, opts={}, token){
  const r = await fetch(SB+path, Object.assign({}, opts, {headers:Object.assign({apikey:SBKEY, 'Content-Type':'application/json'}, token?{Authorization:'Bearer '+token}:{}, opts.headers||{})}));
  const t = await r.text(), j = t ? JSON.parse(t) : null;
  if (!r.ok) throw new Error(j?.error_description || j?.msg || j?.message || 'Request failed ('+r.status+')');
  return j;
}
const signIn = async (email, password) => sb('/auth/v1/token?grant_type=password', {method:'POST', body:JSON.stringify({email,password})});
async function token(){
  const s = D.cloud; if (!s) throw new Error('Backup is off');
  if (s.expires > now()+60000) return s.access;
  const r = await sb('/auth/v1/token?grant_type=refresh_token', {method:'POST', body:JSON.stringify({refresh_token:s.refresh})});
  Object.assign(s, {access:r.access_token, refresh:r.refresh_token, expires:now()+r.expires_in*1000});
  await save(false); return s.access;
}
const remoteRow = async t => (await sb('/rest/v1/reset_vault?select=blob,updated_at', {}, t))[0] || null;
let pushTimer = null;
function schedulePush(){ if (!D?.cloud) return; clearTimeout(pushTimer); pushTimer = setTimeout(() => push(false).catch(()=>{}), 4000); }
async function push(force){
  const t = await token(), remote = await remoteRow(t);
  if (!force && remote && remote.updated_at !== D.cloud.stamp){ D.cloud.conflict = true; await save(false); return false; }
  await save(false);
  const blob = {v:1, salt:vault.salt, pass:vault.pass, data:vault.data};
  const rows = await sb('/rest/v1/reset_vault?on_conflict=user_id', {method:'POST', headers:{Prefer:'resolution=merge-duplicates,return=representation'}, body:JSON.stringify({blob, updated_at:new Date().toISOString()})}, t);
  D.cloud.stamp = rows[0].updated_at; D.cloud.conflict = false; D.cloud.last = now(); await save(false); return true;
}

/* ---------- UI helpers ---------- */
function toast(msg){ const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 3200); }
const gained = (xp, what) => toast(xp ? what+' · +'+xp+' XP' : what+' · daily XP limit reached');
const clock = s => Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
const chips = (name, list, sel=[], type='checkbox') => '<div class="chips">'+list.map(x => `<label><input type="${type}" name="${name}" value="${esc(x)}" ${sel.includes(x)?'checked':''}><span>${esc(x)}</span></label>`).join('')+'</div>';
const picked = (name, r) => $$(`input[name="${name}"]:checked`, r).map(i => i.value);
const allTriggers = [...C.TRIGGERS.emotional, ...C.TRIGGERS.environmental];
const stat = (label, value) => `<div class="card stat"><span class="mut small">${label}</span><b>${value}</b></div>`;
function badge(n, locked){
  const rings = 1+Math.floor((n-1)/7), hue = 158+(n-1)*7;
  return `<svg class="badge ${locked?'locked':''}" viewBox="0 0 52 52" role="img" aria-label="Level ${n} badge"><path d="M26 2 47 14v24L26 50 5 38V14z" fill="hsl(${hue} 40% 14%)" stroke="hsl(${hue} 60% 60%)" stroke-width="2"/>${Array.from({length:rings},(_,i)=>`<circle cx="26" cy="26" r="${14+i*3}" fill="none" stroke="hsl(${hue} 60% 60%)" opacity="${.5-i*.13}"/>`).join('')}<text x="26" y="31" text-anchor="middle" fill="#e8edf2" font-size="14" font-weight="600">${n}</text></svg>`;
}
/* Bar chart: tap or hover a column to read its value. */
function chart(labels, values, {max, tip, color='#4fd1a5', every=1, muted=[]}={}){
  const W=340, H=130, n=values.length, step=(W-24)/n, top=max || Math.max(1,...values);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img"><text x="0" y="12">${top}</text><line x1="22" x2="${W}" y1="108" y2="108" stroke="#252d36"/><line x1="22" x2="${W}" y1="8" y2="8" stroke="#252d36" stroke-dasharray="2 4"/>`;
  values.forEach((v,i) => {
    const x = 24+i*step, h = v ? Math.max(3, v/top*100) : 0, text = tip ? tip(i) : labels[i]+': '+v;
    s += `<g class="col" data-tip="${esc(text)}"><rect class="hit" x="${x}" y="0" width="${step}" height="112"><title>${esc(text)}</title></rect><rect class="v" x="${x+step*.15}" y="${108-h}" width="${step*.7}" height="${h}" rx="${Math.min(3,step*.3)}" fill="${muted[i]?'#f0b35a':color}" pointer-events="none"/></g>`;
    if (i % every === 0) s += `<text x="${x+step/2}" y="124" text-anchor="middle">${esc(labels[i])}</text>`;
  });
  return s+'</svg><div class="tip" aria-live="polite"></div>';
}
document.addEventListener('pointerover', tipFor); document.addEventListener('click', tipFor);
function tipFor(e){ const g = e.target.closest?.('.col'); if (g) g.closest('svg').nextElementSibling.textContent = g.dataset.tip; }

/* ---------- lock and onboarding ---------- */
function lockScreen(){
  clearInterval(tick); closeOverlay(); app.innerHTML = `<main style="max-width:380px;padding-top:14vh">
  <h1>Reset</h1><p class="mut">Enter your passcode.</p>
  <form id="f"><input id="p" type="password" autocomplete="current-password" aria-label="Passcode" required><button class="primary wide">Unlock</button></form>
  ${vault.bio?'<button id="bio" class="wide" style="margin-top:10px">Unlock with biometrics</button>':''}
  <p class="err" id="e" role="alert"></p>
  <button id="sos" class="sos" style="margin-top:24px">I need help right now</button>
  <button id="wipe" class="link small">Forgot passcode? Erase this device</button></main>`;
  $('#f').onsubmit = async ev => { ev.preventDefault(); $('#e').textContent = 'Unlocking…';
    try { await unlockWith(vault, await unwrap(vault.pass, await passKey($('#p').value, unb64(vault.salt)))); enter(); }
    catch { $('#e').textContent = 'That passcode did not work.'; } };
  if (vault.bio) $('#bio').onclick = async () => { try { await unlockWith(vault, await unwrap(vault.bio, await prfKey(vault.bio.id, vault.bio.salt))); enter(); } catch { $('#e').textContent = 'Biometric unlock did not work. Use your passcode.'; } };
  $('#sos').onclick = () => urgeFlow(true);
  $('#wipe').onclick = async () => { if (confirm('This permanently erases the data on this device. A cloud backup, if you made one, is not touched. Continue?')){ await dbDo('readwrite', s => s.delete('vault')); vault = null; welcome(); } };
}
function welcome(){
  app.innerHTML = `<main><h1>Reset</h1><div class="card"><p>A private self-help tool for changing habits around pornography: a timer, urge tools, daily missions and honest progress.</p>
  <p class="small mut">It does not diagnose anything and is not a substitute for a psychologist, psychiatrist or therapist. If you feel unsafe or are thinking of harming yourself, contact local emergency services or someone you trust now.</p>
  <p class="small mut">Your entries are encrypted on this device with a passcode that only you know.</p></div>
  <button class="primary wide" id="go">Set up</button>
  <p style="text-align:center;margin-top:12px"><button class="link" id="rs">Restore from encrypted backup</button></p></main>`;
  $('#go').onclick = setup; $('#rs').onclick = restoreScreen;
}
function setup(){
  app.innerHTML = `<main><h1>Set up</h1><form id="f">
  <div class="card"><h2>Goals</h2><p class="small mut">Pornography and masturbation are separate behaviours. Choose what you want to work on.</p>
   <label class="check"><input type="checkbox" checked disabled> Stop or reduce pornography use</label>
   <label class="check"><input type="checkbox" id="mast"> Also track masturbation on its own timer</label>
   <label for="obj">Why does this matter to you? (your recovery objective)</label><textarea id="obj" rows="2" maxlength="500"></textarea></div>
  <div class="card"><h2>Main triggers</h2>${chips('tr',allTriggers)}<h2>Hardest times of day</h2>${chips('tm',C.TIMES)}</div>
  <div class="card"><h2>Typical pattern</h2><label for="freq">How often has use happened lately?</label><select id="freq"><option>Several times a day</option><option selected>About daily</option><option>A few times a week</option><option>About weekly</option><option>Less often</option></select>
   <h2>Activities you like</h2>${chips('ac',C.ACTIVITIES)}</div>
  <div class="card"><h2>App lock</h2><label for="p1">Passcode (6 characters or more)</label><input id="p1" type="password" autocomplete="new-password" required minlength="6">
   <label for="p2">Repeat passcode</label><input id="p2" type="password" autocomplete="new-password" required>
   <p class="small mut">There is no reset. A forgotten passcode means the data cannot be read.</p></div>
  <p class="err" id="e" role="alert"></p><button class="primary wide">Start my recovery timer</button></form></main>`;
  $('#f').onsubmit = async ev => { ev.preventDefault();
    if ($('#p1').value !== $('#p2').value) return void ($('#e').textContent = 'The passcodes do not match.');
    ev.submitter && (ev.submitter.disabled = true);
    const profile = {objective:$('#obj').value.trim(), triggers:picked('tr'), times:picked('tm'), frequency:$('#freq').value, activities:picked('ac'), trackMasturbation:$('#mast').checked};
    await createVault($('#p1').value, K.newData(profile, now())); enter(); };
}
function restoreScreen(){
  app.innerHTML = `<main><h1>Restore backup</h1><form id="f" class="card"><label for="em">Account email</label><input id="em" type="email" autocomplete="email" required>
  <label for="pw">Account password</label><input id="pw" type="password" autocomplete="current-password" required>
  <label for="pc">App passcode used when the backup was made</label><input id="pc" type="password" required>
  <button class="primary wide">Restore</button><p class="err" id="e" role="alert"></p></form><button class="link" id="b">Back</button></main>`;
  $('#b').onclick = welcome;
  $('#f').onsubmit = async ev => { ev.preventDefault(); $('#e').textContent = 'Restoring…';
    try { const r = await signIn($('#em').value, $('#pw').value); const row = await remoteRow(r.access_token);
      if (!row) throw new Error('No backup found for this account.');
      let key; try { key = await unwrap(row.blob.pass, await passKey($('#pc').value, unb64(row.blob.salt))); } catch { throw new Error('That app passcode does not open this backup.'); }
      await unlockWith(row.blob, key);
      D.cloud = {email:$('#em').value, access:r.access_token, refresh:r.refresh_token, expires:now()+r.expires_in*1000, stamp:row.updated_at, last:now()};
      await save(false); enter();
    } catch(e){ $('#e').textContent = e.message; } };
}

/* ---------- shell ---------- */
const NAV = [['home','Home','M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],['recovery','Recovery','M12 7v5l3 2M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4'],['help','Help','M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM12 9v6M9 12h6'],
 ['missions','Missions','M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2'],['progress','Progress','M4 20V10M10 20V4M16 20v-7M22 20H2'],['learn','Education','M12 6c-2-2-5-2-9-1v14c4-1 7-1 9 1 2-2 5-2 9-1V5c-4-1-7-1-9 1zM12 6v14'],['settings','Settings','M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6']];
function enter(){ tab = 'home'; lastActive = now(); render(); clearInterval(tick); tick = setInterval(beat, 1000); beat(); if (D.cloud) checkRemote(); }
async function checkRemote(){ try { const row = await remoteRow(await token()); if (row && row.updated_at !== D.cloud.stamp){ D.cloud.conflict = true; await save(false); toast('A newer backup exists. Open Settings to choose.'); } } catch {} }
function go(t){ tab = t; lesson = null; render(); scrollTo(0,0); }
function render(){
  if (!D) return;
  const views = {home, recovery, help, missions, progress, learn, settings};
  app.innerHTML = `<main id="view"></main><nav aria-label="Main">${NAV.map(([id,l,p]) => `<button data-tab="${id}" ${tab===id?'aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>${l}</button>`).join('')}</nav>`;
  $$('nav button').forEach(b => b.onclick = () => go(b.dataset.tab));
  views[tab]($('#view'));
  paintTimers(now());
}
function paintTimers(t){
  $$('[data-timer]').forEach(el => { const p = K.parts(K.cycleMs(K.current(D.goals[el.dataset.timer]), t)); const v = [p.d,p.h,p.m,p.s]; $$('b', el).forEach((b,i) => b.textContent = i ? String(v[i]).padStart(2,'0') : v[i]); });
}
function beat(){
  if (!D) return;
  const t = now();
  if (D.settings.autoLockMin && t-lastActive > D.settings.autoLockMin*60000 && overlay.hidden) return lock();
  paintTimers(t);
  const L = K.level(D, t);
  if (L.n > D.peakLevel){ save(); toast('Level '+L.n+': '+L.info.name); if (overlay.hidden && tab === 'home') render(); }
  if ($('#xp')){ $('#xp').textContent = xpLine(L); $('#xpbar').style.width = L.pct+'%'; }
  reminders(t);
}
const lock = () => { D = null; KEY = null; clearTimeout(pushTimer); lockScreen(); };
['pointerdown','keydown','scroll'].forEach(e => addEventListener(e, () => lastActive = now(), {passive:true}));
document.addEventListener('visibilitychange', () => { if (!document.hidden && D){ beat(); if (D && overlay.hidden && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) render(); } });
const xpLine = L => L.next ? L.xp.toLocaleString()+' / '+L.next.xp.toLocaleString()+' XP' : L.xp.toLocaleString()+' XP';

/* ---------- reminders ---------- */
function notify(kind, plain, explicit){
  const body = D.settings.lockText ? explicit : plain;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  navigator.serviceWorker?.getRegistration().then(r => r ? r.showNotification('Reset', {body, tag:kind}) : new Notification('Reset', {body, tag:kind})).catch(()=>{});
}
function reminders(t){
  if (!D.settings.notify) return;
  const day = K.dayKey(t), hm = new Date(t).toTimeString().slice(0,5), seen = D.seen; let dirty = false;
  const once = (k, v, fn) => { if (seen[k] !== v){ seen[k] = v; dirty = true; fn(); } };
  if (hm >= D.settings.missionTime) once('mission', day, () => notify('mission','Your plan for today is ready.','Your recovery missions for today are ready.'));
  if (hm >= D.settings.reminderTime) once('daily', day, () => notify('daily','Time for a short check-in.','Recovery check-in: try one exercise.'));
  if (new Date(t).getDay() === 1) once('weekly', K.weekKey(t), () => notify('weekly','Your weekly summary is ready.','Your weekly recovery summary is ready.'));
  const c = K.current(D.goals.porn), ms = K.cycleMs(c, t), m = [...K.MILESTONES].reverse().find(m => ms >= m.ms);
  if (m) once('mile', c.start+':'+m.label, () => { notify('mile','You reached a milestone.',m.label+' without pornography.'); toast('Milestone: '+m.label); });
  if (dirty) save(false);
}
function calendarFile(){
  const hm = s => s.replace(':','')+'00', stamp = new Date().toISOString().replace(/[-:]|\.\d+/g,''), d = K.dayKey(now()).replace(/-/g,'');
  const ev = (id,time,title,rule) => ['BEGIN:VEVENT','UID:'+id+'-'+D.created+'@reset','DTSTAMP:'+stamp,'DTSTART:'+d+'T'+hm(time),'DURATION:PT10M','RRULE:'+rule,'SUMMARY:'+title,'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+title,'TRIGGER:PT0M','END:VALARM','END:VEVENT'];
  const x = D.settings.lockText;
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Reset//EN', ...ev('mission',D.settings.missionTime,x?'Recovery missions':'Daily plan','FREQ=DAILY'), ...ev('checkin',D.settings.reminderTime,x?'Recovery check-in and exercise':'Check-in','FREQ=DAILY'), ...ev('weekly',D.settings.reminderTime,x?'Weekly recovery summary':'Weekly review','FREQ=WEEKLY'),'END:VCALENDAR'].join('\r\n');
}
function download(name, text, type){ const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text],{type})); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

/* ---------- views ---------- */
const timerCard = (goal, title) => `<div class="card timer"><h2>${title}</h2><div class="digits" data-timer="${goal}">${['days','hours','minutes','seconds'].map(l => `<span><b>0</b><small>${l}</small></span>`).join('')}</div>
 <span class="small mut">since ${new Date(K.current(D.goals[goal]).start).toLocaleString([], {dateStyle:'medium', timeStyle:'short'})}</span></div>`;
const missionRow = id => { const m = C.MISSIONS.find(x => x.id === id), done = K.today(D, now()).done.includes(id); return `<label class="check"><input type="checkbox" data-mission="${id}" ${done?'checked':''}><span class="grow">${esc(m.text)}</span><span class="tag ${done?'done':''}">${K.LIMITS.mission[0]} XP</span></label>`; };
function bindMissions(root){
  $$('[data-mission]', root).forEach(c => c.onchange = () => { const t = now(), day = K.today(D,t), id = c.dataset.mission, ref = K.dayKey(t)+':'+id;
    if (c.checked){ if (!day.done.includes(id)) day.done.push(id); gained(K.award(D,'mission',ref,t), 'Mission complete'); }
    else { day.done = day.done.filter(x => x !== id); K.revoke(D,'mission',ref); }
    claimWeekly(); save(); render(); });
}
function claimWeekly(){ const w = K.weeklyChallenge(D, now()); if (w.done && !w.claimed){ const x = K.award(D,'weekly',w.week,now()); if (x) setTimeout(() => toast('Weekly challenge complete · +'+x+' XP'), 100); } }

function home(v){
  const t = now(), L = K.level(D,t), day = K.today(D,t), next = day.missions.find(m => !day.done.includes(m));
  const m = K.MILESTONES.find(m => K.cycleMs(K.current(D.goals.porn),t) < m.ms);
  v.innerHTML = `${timerCard('porn','Without pornography')}
  <button class="sos" id="sos">Help me resist an urge</button>
  <div class="card"><div class="row">${badge(L.n)}<div class="grow"><h3>Level ${L.n} · ${L.info.name}</h3><div class="bar"><i id="xpbar" style="width:${L.pct}%"></i></div><span class="small mut" id="xp">${xpLine(L)}</span></div></div></div>
  <div class="card"><h2>Today's mission</h2>${next ? missionRow(next) : '<p>All three missions are done for today.</p>'}<button class="link" data-go="missions">All missions</button></div>
  ${D.goals.mast ? timerCard('mast','Without masturbation') : ''}
  ${m ? `<div class="card small"><span class="mut">Next milestone:</span> ${m.label} · +${m.xp} XP</div>` : ''}
  ${D.profile.objective ? `<div class="card"><h2>Why you started</h2><p>${esc(D.profile.objective)}</p></div>` : ''}`;
  $('#sos').onclick = () => urgeFlow(false); $('[data-go]',v).onclick = () => go('missions'); bindMissions(v);
}

function recovery(v){
  const t = now(), g = D.goals.porn, L = K.level(D,t);
  const hist = Object.entries(D.goals).flatMap(([k,goal]) => goal.cycles.map((c,i) => ({k,c,i}))).sort((a,b) => b.c.start-a.c.start);
  const recent = D.setbacks.slice().reverse().slice(0,10);
  v.innerHTML = `<h1>Recovery</h1>${timerCard('porn','Current period')}
  <button class="wide" id="log" style="margin-bottom:12px">Log a setback</button>
  <div class="grid">${stat('Longest period',K.human(K.longest(g,t)))}${stat('Total time without pornography',K.human(K.totalFree(g,t)))}${stat('Total time tracked',K.human(t-D.created))}${stat('Periods',g.cycles.length)}</div>
  <div class="card"><h2>History</h2><table><tr><th>Started</th><th>Ended</th><th>Length</th></tr>${hist.slice(0,30).map(({k,c}) => `<tr><td>${new Date(c.start).toLocaleDateString()}${D.goals.mast?` <span class="tag">${k==='porn'?'porn':'masturbation'}</span>`:''}</td><td>${c.end?new Date(c.end).toLocaleDateString():'<span class="tag done">now</span>'}</td><td>${K.human(K.cycleMs(c,t))}</td></tr>`).join('')}</table></div>
  ${recent.length ? `<div class="card"><h2>Your reviews and plans</h2>${recent.map(s => `<details><summary>${new Date(s.when).toLocaleString([], {dateStyle:'medium',timeStyle:'short'})} · ${s.triggers.map(esc).join(', ')||'no triggers noted'}</summary>${s.before?`<p class="small"><span class="mut">Before:</span> ${esc(s.before)}</p>`:''}<ul class="small">${s.plan.map(p => `<li>${esc(p)}</li>`).join('')}</ul></details>`).join('')}</div>` : ''}
  <div class="card"><h2>Levels</h2>${C.LEVELS.map((l,i) => `<div class="row" style="padding:8px 0;flex-wrap:nowrap">${badge(i+1,i+1>L.n)}<div class="grow"><b>${l.name}</b> <span class="small mut">${l.xp.toLocaleString()} XP</span><div class="small mut">${l.desc}<br>Challenge: ${l.task}</div></div></div>`).join('')}
  <p class="small mut">Levels reflect practice and learning. Recovery is not a straight line, and a setback never removes a level.</p></div>`;
  $('#log').onclick = () => setbackFlow();
}

function help(v){
  v.innerHTML = `<h1>Emergency help</h1><button class="sos" id="sos">Help me resist an urge</button>
  <div class="card"><h2>Practise on a calm day</h2><p class="small mut">Skills are easier to use when you have tried them first.</p><div class="grid">${TOOLS.map(([id,n]) => `<button data-tool="${id}">${n}</button>`).join('')}</div></div>
  <div class="card small"><h2>Need a person?</h2><p>If you feel unsafe or are thinking of harming yourself, contact local emergency services or someone you trust now.</p><p class="mut">For help with compulsive sexual behaviour, look for a licensed psychologist, psychiatrist or therapist with experience in it.</p></div>`;
  $('#sos').onclick = () => urgeFlow(false);
  $$('[data-tool]',v).forEach(b => b.onclick = () => urgeFlow(false, b.dataset.tool));
}

function missions(v){
  const t = now(), day = K.today(D,t), w = K.weeklyChallenge(D,t);
  v.innerHTML = `<h1>Missions</h1><div class="card"><h2>Today</h2>${day.missions.map(missionRow).join('')}</div>
  <div class="card"><h2>Healthy routines</h2>${C.ROUTINES.map(([id,n]) => `<label class="check"><input type="checkbox" data-routine="${id}" ${day.routines.includes(id)?'checked':''}><span class="grow">${n}</span><span class="tag ${day.routines.includes(id)?'done':''}">${K.LIMITS.routine[0]} XP</span></label>`).join('')}</div>
  <div class="card"><h2>Weekly challenge</h2><p>${w.text}</p><div class="bar"><i style="width:${w.val/w.goal*100}%"></i></div><span class="small mut">${w.val} of ${w.goal}${w.claimed?' · completed':''} · ${K.LIMITS.weekly[0]} XP</span></div>
  <div class="card small mut"><h2>How XP works</h2><p>1 XP per completed hour, plus milestone bonuses once per recovery period:</p><p>${K.MILESTONES.map(m => m.label+' '+m.xp).join(' · ')}</p><p>Daily limits: 3 missions (20 each), 3 urge exercises (15), 3 lessons (30, once per lesson), 4 routines (5), 1 setback review (10). Weekly challenge 150.</p></div>`;
  bindMissions(v);
  $$('[data-routine]',v).forEach(c => c.onchange = () => { const t = now(), d = K.today(D,t), id = c.dataset.routine, ref = K.dayKey(t)+':'+id;
    if (c.checked){ if (!d.routines.includes(id)) d.routines.push(id); gained(K.award(D,'routine',ref,t),'Routine ticked'); } else { d.routines = d.routines.filter(x => x !== id); K.revoke(D,'routine',ref); }
    claimWeekly(); save(); render(); });
}

function progress(v){
  const t = now(), s = K.stats(D,t), ser = K.series(D,t,range), g = D.goals.porn;
  const lab = d => String(+d.slice(8));
  const every = range > 7 ? 5 : 1;
  const hourName = h => String(h).padStart(2,'0')+':00';
  const peak = s.hours.indexOf(Math.max(...s.hours));
  const patterns = [];
  if (s.events >= 3){ patterns.push(`Most logged urges and setbacks start around ${hourName(peak)}.`); if (s.triggers[0]) patterns.push(`“${s.triggers[0][0]}” is your most frequent trigger (${s.triggers[0][1]} of ${s.events} entries).`); }
  if (s.drop != null) patterns.push(`Across your urge sessions, intensity ${s.drop>=0?'fell':'rose'} by ${Math.abs(s.drop).toFixed(1)} points on average (0–10).`);
  if (g.cycles.length > 2){ const done = g.cycles.slice(0,-1).map(c => c.end-c.start), a = done.slice(-3), b = done.slice(-6,-3); if (b.length){ const av = x => x.reduce((p,q)=>p+q,0)/x.length; patterns.push(`Your last ${a.length} completed periods average ${K.human(av(a))}, against ${K.human(av(b))} for the ${b.length} before.`); } }
  const max = Math.max(1,...s.triggers.map(x => x[1]));
  v.innerHTML = `<h1>Progress</h1>
  <div class="grid">${stat('Current period',K.human(K.cycleMs(K.current(g),t)))}${stat('Longest period',K.human(K.longest(g,t)))}${stat('Total time tracked',K.human(t-D.created))}${stat('Urges managed',s.managed)}${stat('Mission completion',s.missionRate==null?'–':Math.round(s.missionRate*100)+'%')}${stat('Setbacks logged',D.setbacks.length)}</div>
  <div class="row" style="margin-bottom:12px">${[[7,'Week'],[30,'Month']].map(([n,l]) => `<button data-range="${n}" class="${range===n?'primary':''}">${l}</button>`).join('')}</div>
  <div class="card"><h2>Activity XP by day</h2>${chart(ser.map(x=>lab(x.day)), ser.map(x=>x.xp), {every, tip:i => ser[i].day+': '+(ser[i].tracked?ser[i].xp+' XP':'not tracked yet')})}</div>
  <div class="card"><h2>Urge sessions and setbacks by day</h2>${chart(ser.map(x=>lab(x.day)), ser.map(x=>x.urges+x.setbacks), {every, color:'#7aa2ff', muted:ser.map(x=>x.setbacks>0), tip:i => `${ser[i].day}: ${ser[i].urges} urge session(s), ${ser[i].setbacks} setback(s)`})}<span class="small mut">Amber marks a day with a setback.</span></div>
  <div class="card"><h2>High-risk times of day</h2>${s.events ? chart(s.hours.map((_,h)=>h), s.hours, {every:3, color:'#a78bfa', tip:h => hourName(h)+': '+s.hours[h]+' event(s)'}) : '<p class="mut">Appears after you log an urge or a setback.</p>'}</div>
  <div class="card"><h2>Most common triggers</h2>${s.triggers.length ? s.triggers.slice(0,7).map(([n,c]) => `<div class="row between small"><span>${esc(n)}</span><span>${c}</span></div><div class="bar"><i style="width:${c/max*100}%"></i></div>`).join('') : '<p class="mut">No triggers logged yet.</p>'}</div>
  <div class="card"><h2>Patterns</h2>${patterns.length ? '<ul>'+patterns.map(p => `<li>${esc(p)}</li>`).join('')+'</ul><p class="small mut">Small numbers can mislead. Treat these as things to check.</p>' : '<p class="mut">Log a few urges or setbacks and patterns will appear here.</p>'}</div>`;
  $$('[data-range]',v).forEach(b => b.onclick = () => { range = +b.dataset.range; render(); });
}

function learn(v){
  if (lesson){
    const l = C.LESSONS.find(x => x.id === lesson), done = D.lessons[l.id];
    v.innerHTML = `<button class="link" id="back">← All lessons</button><h1>${l.title}</h1><div class="card">${l.body.map(p => `<p>${p}</p>`).join('')}</div>
    <form class="card" id="q"><h2>Check your understanding</h2><p>${l.q}</p>${l.opts.map((o,i) => `<label class="check"><input type="radio" name="a" value="${i}" required> ${o}</label>`).join('')}<button class="primary">${done?'Check again':'Complete lesson'}</button><p class="err" role="alert"></p></form>
    <div class="card small"><h2>Sources</h2><ul>${l.src.map(([n,u]) => `<li><a href="${u}" target="_blank" rel="noopener noreferrer">${n}</a></li>`).join('')}</ul></div>`;
    $('#back').onclick = () => { lesson = null; render(); };
    $('#q').onsubmit = e => { e.preventDefault(); if (+new FormData(e.target).get('a') !== l.a) return void ($('.err',v).textContent = 'Not quite. Read the lesson again and retry.');
      if (!D.lessons[l.id]){ const x = K.award(D,'lesson',l.id,now()); D.lessons[l.id] = now(); save(); gained(x,'Lesson complete'); } else toast('Correct');
      lesson = null; render(); };
    return;
  }
  const prof = D.profile, rec = (prof.triggers||[]).some(x => C.TRIGGERS.emotional.includes(x)) ? 'stress' : 'loops';
  const first = !D.lessons.compulsive ? 'compulsive' : !D.lessons[rec] ? rec : null;
  v.innerHTML = `<h1>Education</h1>${C.LESSONS.map(l => `<button class="card wide" style="text-align:left" data-lesson="${l.id}"><div class="row between" style="flex-wrap:nowrap"><span class="grow">${l.title}</span>${D.lessons[l.id]?'<span class="tag done">done</span>':l.id===first?'<span class="tag">suggested</span>':''}</div></button>`).join('')}`;
  $$('[data-lesson]',v).forEach(b => b.onclick = () => { lesson = b.dataset.lesson; render(); scrollTo(0,0); });
}

function settings(v){
  const s = D.settings, p = D.profile, c = D.cloud;
  v.innerHTML = `<h1>Settings</h1>
  <form class="card" id="prof"><h2>Goals and personalisation</h2><label class="check"><input type="checkbox" id="mast" ${D.goals.mast?'checked':''}> Track masturbation on its own timer</label>
  <label for="obj">Recovery objective</label><textarea id="obj" rows="2" maxlength="500">${esc(p.objective)}</textarea><label>Triggers</label>${chips('tr',allTriggers,p.triggers)}<label>Hardest times</label>${chips('tm',C.TIMES,p.times)}<label>Activities</label>${chips('ac',C.ACTIVITIES,p.activities)}<button>Save</button></form>
  <div class="card"><h2>Reminders</h2><label for="mt">Daily mission reminder</label><input type="time" id="mt" value="${s.missionTime}"><label for="rt">Daily check-in and weekly summary</label><input type="time" id="rt" value="${s.reminderTime}">
   <label class="check"><input type="checkbox" id="nt" ${s.notify?'checked':''}> Notifications while the app is open</label>
   <label class="check"><input type="checkbox" id="lt" ${s.lockText?'checked':''}> Allow explicit wording on the lock screen (off = discreet)</label>
   <button id="ics">Add reminders to my calendar</button><p class="small mut">A web app cannot notify you while it is closed. The calendar file gives you reminders that do; re-download it if you change the times.</p></div>
  <div class="card"><h2>App lock</h2><label for="al">Lock automatically after</label><select id="al">${[[1,'1 minute'],[5,'5 minutes'],[15,'15 minutes'],[60,'1 hour']].map(([n,l]) => `<option value="${n}" ${s.autoLockMin===n?'selected':''}>${l}</option>`).join('')}</select>
   <div class="row"><button id="lk">Lock now</button><button id="bio">${vault.bio?'Turn off biometrics':'Turn on biometrics'}</button></div>
   <form id="pc" style="margin-top:12px"><label for="np">New passcode</label><input id="np" type="password" minlength="6" required autocomplete="new-password"><button>Change passcode</button></form></div>
  <div class="card"><h2>Encrypted backup</h2>${c ? `<p class="small">On · ${esc(c.email)}${c.last?' · last saved '+new Date(c.last).toLocaleString():''}</p>${c.conflict?'<p class="err">The cloud backup differs from this device (changed elsewhere). Choose which to keep.</p>':''}<div class="row"><button id="bk">Upload this device</button><button id="rs">Download backup</button><button id="off">Turn off</button></div>`
   : `<p class="small mut">Optional. Stores only scrambled data in your Supabase project; it can be read only with your app passcode.</p><form id="cl"><label for="em">Account email</label><input id="em" type="email" required autocomplete="email"><label for="pw">Account password</label><input id="pw" type="password" required autocomplete="current-password"><button>Turn on backup</button></form>`}</div>
  <div class="card"><h2>Your data</h2><div class="row"><button id="exp">Export progress</button><button id="del">Delete everything</button></div><p class="small mut">The export is a readable file. Keep it somewhere private. No ads, no analytics, no public profile.</p></div>
  <div class="card small"><h2>About</h2><p>Reset is a self-help tool. It does not diagnose and is not a substitute for a qualified mental health professional.</p><p>Seek a licensed psychologist, psychiatrist or therapist experienced in compulsive sexual behaviour if you cannot control it despite trying, it is harming your life, or you also struggle with mood, anxiety or substance use. A setback is not a medical or moral failure.</p></div>`;
  $('#prof').onsubmit = e => { e.preventDefault(); const track = $('#mast').checked;
    if (track && !D.goals.mast) D.goals.mast = D.hiddenMast || {cycles:[{start:now(),end:null}]};
    if (!track && D.goals.mast){ D.hiddenMast = D.goals.mast; delete D.goals.mast; }
    Object.assign(p, {objective:$('#obj').value.trim(), triggers:picked('tr',v), times:picked('tm',v), activities:picked('ac',v), trackMasturbation:track}); save(); toast('Saved'); };
  $('#mt').onchange = e => { s.missionTime = e.target.value || '09:00'; save(); };
  $('#rt').onchange = e => { s.reminderTime = e.target.value || '20:00'; save(); };
  $('#lt').onchange = e => { s.lockText = e.target.checked; save(); };
  $('#nt').onchange = async e => { let on = e.target.checked;
    if (on && (!('Notification' in window) || await Notification.requestPermission() !== 'granted')){ on = e.target.checked = false; toast('Notifications are blocked or not supported here. Use the calendar file.'); }
    s.notify = on; save(); };
  $('#ics').onclick = () => download('reminders.ics', calendarFile(), 'text/calendar');
  $('#al').onchange = e => { s.autoLockMin = +e.target.value; save(); };
  $('#lk').onclick = async () => { await save(); lock(); };
  $('#bio').onclick = async () => { try { if (vault.bio){ delete vault.bio; await save(false); toast('Biometrics off'); } else { await enableBio(); toast('Biometrics on'); } render(); } catch { toast('This device or browser does not support it. Your passcode still works.'); } };
  $('#pc').onsubmit = async e => { e.preventDefault(); const salt = rand(16); vault.pass = await wrap(KEY, await passKey($('#np').value, salt)); vault.salt = b64(salt); await save(); e.target.reset(); toast('Passcode changed'); };
  if (c){
    $('#bk').onclick = async () => { if (c.conflict && !confirm('Replace the cloud backup with the data on this device?')) return; try { await push(true); toast('Backed up'); render(); } catch(e){ toast(e.message); } };
    $('#rs').onclick = async () => { if (!confirm('Replace the data on this device with the cloud backup?')) return;
      try { const row = await remoteRow(await token()); if (!row) return toast('No backup yet');
        let data; try { data = await open_(row.blob.data, KEY); } catch { return toast('That backup uses a different key. Erase this device and use Restore to open it.'); }
        data.cloud = Object.assign({}, D.cloud, {stamp:row.updated_at, conflict:false}); D = data; await save(false); toast('Restored'); render(); } catch(e){ toast(e.message); } };
    $('#off').onclick = async () => { const del = confirm('Also delete the cloud copy? OK = delete it, Cancel = keep it.'); try { if (del) await sb('/rest/v1/reset_vault?user_id=not.is.null', {method:'DELETE'}, await token()); } catch(e){ return toast(e.message); } delete D.cloud; clearTimeout(pushTimer); await save(false); render(); };
  } else $('#cl').onsubmit = async e => { e.preventDefault(); try { const email = $('#em').value, r = await signIn(email, $('#pw').value);
      D.cloud = {email, access:r.access_token, refresh:r.refresh_token, expires:now()+r.expires_in*1000, stamp:null};
      const row = await remoteRow(r.access_token);
      if (row) D.cloud.conflict = true; else await push(true);
      await save(false); render(); } catch(err){ delete D.cloud; toast(err.message); } };
  $('#exp').onclick = () => { const out = JSON.parse(JSON.stringify(D)); delete out.cloud; out.exported = new Date().toISOString(); out.totalXp = K.totalXp(D,now()); download('progress-export.json', JSON.stringify(out,null,2), 'application/json'); };
  $('#del').onclick = async () => { if (prompt('This permanently deletes your data on this device and your cloud backup. Type DELETE to confirm.') !== 'DELETE') return;
    if (D.cloud){ try { await sb('/rest/v1/reset_vault?user_id=not.is.null', {method:'DELETE'}, await token()); } catch { return toast('Could not delete the cloud copy. Connect to the internet and try again.'); } }
    clearTimeout(pushTimer); await chain; D = null; KEY = null; vault = null; clearInterval(tick); await dbDo('readwrite', x => x.delete('vault')); welcome(); };
}

/* ---------- full-screen flows ---------- */
function openOverlay(html){ clearInterval(otick); overlay.hidden = false; overlay.innerHTML = `<main>${html}</main>`; overlay.scrollTop = 0; document.body.style.overflow = 'hidden'; return overlay; }
function closeOverlay(){ clearInterval(otick); overlay.hidden = true; overlay.innerHTML = ''; document.body.style.overflow = ''; }
/* Countdown based on the clock, so it stays right if the phone sleeps. */
function countdown(seconds, onTick){ clearInterval(otick); const start = now(); const f = () => { const el = Math.min(seconds, (now()-start)/1000); onTick(el, seconds-el); if (el >= seconds) clearInterval(otick); }; f(); otick = setInterval(f, 250); }

const TOOLS = [['surf','Urge surfing'],['delay','10-minute delay'],['cbt','Thought record'],['env','Change surroundings'],['move','Move your body'],['emotion','Handle the feeling']];
let U = null;
/* guest = opened from the lock screen: nothing is recorded. */
function urgeFlow(guest, direct){
  U = {guest, practice:!!direct, t:now(), before:5, triggers:[], tools:[], thought:null};
  if (direct) return tool(direct);
  openOverlay(`<h1>You paused. That is the first step.</h1><p class="mut">Nothing needs to be decided in the next minute.</p>
  <div class="card"><label for="in">How strong is the urge right now? <b id="iv">5</b>/10</label><input type="range" id="in" min="0" max="10" value="5">
  <label>What is it connected to? (emotion)</label>${chips('ue',C.TRIGGERS.emotional)}<label>Surroundings</label>${chips('uv',C.TRIGGERS.environmental)}</div>
  <button class="primary wide" id="n">Continue</button><p style="text-align:center"><button class="link" id="x">Close</button></p>`);
  $('#in').oninput = e => $('#iv').textContent = e.target.value;
  $('#x').onclick = closeOverlay;
  $('#n').onclick = () => { U.before = +$('#in').value; U.emotions = picked('ue',overlay); U.triggers = [...U.emotions, ...picked('uv',overlay)]; menu(); };
}
function menu(){
  const hasEmotion = (U.emotions||[]).some(e => C.EMOTIONS[e]);
  const best = U.before >= 7 ? 'delay' : hasEmotion ? 'emotion' : (U.triggers.length ? 'env' : 'surf');
  openOverlay(`<h1>Choose one</h1>${TOOLS.map(([id,n]) => `<button class="wide ${id===best?'primary':''}" style="margin-bottom:10px" data-t="${id}">${n}${id===best?' · suggested':''}</button>`).join('')}<button class="wide" id="end">Finish and check in</button>`);
  $$('[data-t]',overlay).forEach(b => b.onclick = () => tool(b.dataset.t));
  $('#end').onclick = finish;
}
function tool(id){
  U.tools.push(id);
  const foot = `<button class="primary wide" id="end">Finish and check in</button><p style="text-align:center"><button class="link" id="other">Try another technique</button></p>`;
  const bind = () => { $('#end').onclick = () => { const f = $('#tr'); if (f) U.thought = readThought(); finish(); }; $('#other').onclick = () => { const f = $('#tr'); if (f) U.thought = readThought(); menu(); }; };
  if (id === 'surf'){
    openOverlay(`<h1>Urge surfing</h1><div class="row" id="len">${[5,7,10].map(m => `<button data-m="${m}">${m} min</button>`).join('')}</div><div class="breath" aria-hidden="true"></div><div class="big" id="c"></div><div class="card" id="s" aria-live="polite">Choose a length to begin.</div>${foot}`);
    $$('[data-m]',overlay).forEach(b => b.onclick = () => { $$('[data-m]',overlay).forEach(x => x.classList.toggle('primary', x===b)); let shown = ''; countdown(b.dataset.m*60, (el,left) => { $('#c').textContent = clock(Math.ceil(left)); const step = [...C.SURF].reverse().find(([at]) => el/(el+left) >= at)[1]; const text = left ? step : 'Session complete. Notice what the urge is like now.'; if (text !== shown) $('#s').textContent = shown = text; }); });
  } else if (id === 'delay'){
    openOverlay(`<h1>10-minute delay</h1><p class="mut">You are not deciding forever. Only that nothing happens for ten minutes.</p><div class="big" id="c"></div>
    <div class="card">${['Leave the room or place where it started','Put the phone down somewhere else','Start a different activity','Breathe slowly: in 4, out 6, ten times','At the end, rate the urge again'].map(x => `<label class="check"><input type="checkbox"> ${x}</label>`).join('')}</div>${foot}`);
    countdown(600, (el,left) => $('#c').textContent = left ? clock(Math.ceil(left)) : 'Done');
  } else if (id === 'cbt'){
    openOverlay(`<h1>Thought record</h1><form class="card" id="tr">
    <label for="c1">Situation: where were you, what was happening?</label><textarea id="c1" rows="2"></textarea>
    <label for="c2">Automatic thought</label><textarea id="c2" rows="2" placeholder="For example: just once will not matter"></textarea>
    <label for="c3">Emotions and how strong (0–10)</label><input id="c3">
    <label for="c4">What do you usually do next?</label><input id="c4">
    <label for="c5">Evidence for and against the thought</label><textarea id="c5" rows="2"></textarea>
    <label for="c6">A more balanced thought</label><textarea id="c6" rows="2"></textarea>
    <label for="c7">Alternative response I will try</label><input id="c7"></form>${U.guest?'<p class="small mut">Unlock the app to save worksheets. This one will not be kept.</p>':''}${foot}`);
    $('#tr').onsubmit = e => e.preventDefault();
  } else if (id === 'env'){
    openOverlay(`<h1>Change your surroundings</h1><div class="card">${C.ENV.map(x => `<label class="check"><input type="checkbox"> ${x}</label>`).join('')}</div>${foot}`);
  } else if (id === 'move'){
    openOverlay(`<h1>Move your body</h1><p class="mut">Movement can shift attention and mood. It is not a cure, and it is fine to choose something gentle.</p><div class="big" id="c"></div><div class="card" id="s">Pick one.</div><div class="grid">${C.ACTS.map(([n,s],i) => `<button data-a="${i}">${n} · ${Math.round(s/60*10)/10} min</button>`).join('')}</div>${foot}`);
    $$('[data-a]',overlay).forEach(b => b.onclick = () => { const [,sec,text] = C.ACTS[b.dataset.a]; $('#s').textContent = text; countdown(sec, (el,left) => $('#c').textContent = left ? clock(Math.ceil(left)) : 'Done'); });
  } else {
    const mine = (U.emotions||[]).filter(e => C.EMOTIONS[e]), order = [...mine, ...Object.keys(C.EMOTIONS).filter(e => !mine.includes(e))];
    openOverlay(`<h1>Handle the feeling</h1><p class="mut">Is this about a feeling, a place, or both? Start with the closest match.</p>${order.map((e,i) => `<details class="card" ${i===0?'open':''}><summary>${e}</summary><ul style="margin-top:10px">${C.EMOTIONS[e].map(x => `<li>${x}</li>`).join('')}</ul></details>`).join('')}${foot}`);
  }
  bind();
}
const readThought = () => { const o = {}; ['c1','c2','c3','c4','c5','c6','c7'].forEach(k => o[k] = $('#'+k).value.trim()); return Object.values(o).some(Boolean) ? o : null; };
function finish(){
  if (U.guest || !D){ closeOverlay(); return toast('Well done for pausing. Nothing was recorded.'); }
  openOverlay(`<h1>Check in</h1><div class="card"><label for="af">How strong is it now? <b id="iv">${U.before}</b>/10</label><input type="range" id="af" min="0" max="10" value="${U.before}"></div>
  <button class="primary wide" data-o="resisted">${U.practice?'Save this practice':'I did not act on it'}</button><br><br>
  <button class="wide" data-o="ongoing">The urge is still strong: keep going</button><br><br>
  ${U.practice?'':'<button class="wide" data-o="acted">I acted on it</button>'}<p style="text-align:center"><button class="link" id="x">Close without saving</button></p>`);
  $('#af').oninput = e => $('#iv').textContent = e.target.value;
  $('#x').onclick = () => { closeOverlay(); render(); };
  $$('[data-o]',overlay).forEach(b => b.onclick = () => {
    const outcome = b.dataset.o; if (outcome === 'ongoing') return menu();
    const t = now(), after = +$('#af').value;
    D.urges.push({t:U.t, before:U.before, after:U.practice?null:after, triggers:U.triggers, tools:U.tools, outcome, practice:U.practice, thought:U.thought});
    /* XP needs real effort: a minute spent, or a filled worksheet. */
    let x = 0; const effort = t-U.t >= 60000 || U.thought;
    if (effort) x = K.award(D,'urge',U.t,t);
    claimWeekly(); save(); closeOverlay(); render();
    if (outcome === 'acted') setbackFlow(U.triggers);
    else toast(effort ? (x ? 'Saved · +'+x+' XP' : 'Saved · daily XP limit reached') : 'Saved. XP is given after at least a minute of practice.');
  });
}

const PREVENT = {
 'Boredom':'When I notice boredom, I will start a 10-minute task I chose in advance.','Loneliness':'When I feel lonely, I will message or call someone before opening a browser.',
 'Anxiety':'When anxiety rises, I will do ten slow breaths and write the next step I control.','Stress':'After a stressful stretch, I will walk for five minutes before touching a screen.',
 'Frustration':'When frustrated, I will move for two minutes and delay any decision.','Procrastination':'When I am avoiding a task, I will do only its first two minutes.',
 'Low mood':'On low days, I will plan one activity with another person, and consider professional support if it lasts.','Tiredness':'When tired, I will go to bed instead of scrolling.',
 'Alone at home':'When home alone, I will keep devices in a common area and plan the time.','Phone in bed':'My phone will charge outside the bedroom.',
 'Late-night browsing':'Screens go off at a set time, with a blocker running overnight.','Social media':'I will mute trigger accounts and set a time limit on the apps.',
 'Sexual imagery seen':'When I see a trigger image, I will close the app and stand up.','After an argument':'After a conflict, I will cool down away from screens before anything else.',
 'Unstructured time':'I will plan free blocks the day before.','Alcohol or other substances':'On days I drink or use, I will set my safeguards first, and seek help if use is hard to control.'};
function setbackFlow(pre=[]){
  openOverlay(`<h1>Let's look at what happened</h1><p class="mut">A setback is information. Your history, lessons and levels stay.</p><form id="f">
  <div class="card">${D.goals.mast?`<label>What happened? Each has its own timer.</label><label class="check"><input type="checkbox" name="k" value="porn" checked> Pornography use</label><label class="check"><input type="checkbox" name="k" value="mast"> Masturbation</label>`:''}
  <label for="wh">When?</label><input id="wh" type="datetime-local">
  <label for="bf">1. What happened before?</label><textarea id="bf" rows="3"></textarea>
  <label>2. Which feelings were there?</label>${chips('e',C.TRIGGERS.emotional,pre)}
  <label>3. What in your surroundings played a part?</label>${chips('v',C.TRIGGERS.environmental,pre)}
  <label for="df">4. What could you do differently next time?</label><textarea id="df" rows="3"></textarea></div>
  <p class="err" id="e" role="alert"></p><button class="primary wide">Save and build my plan</button><p style="text-align:center"><button type="button" class="link" id="x">Cancel</button></p></form>`);
  const local = t => { const d = new Date(t - new Date(t).getTimezoneOffset()*60000); return d.toISOString().slice(0,16); };
  const opened = now(); $('#wh').value = local(opened); $('#wh').max = local(opened);
  $('#x').onclick = () => { closeOverlay(); render(); };
  $('#f').onsubmit = e => { e.preventDefault();
    const kinds = D.goals.mast ? picked('k',overlay) : ['porn'];
    if (!kinds.length) return void ($('#e').textContent = 'Choose what happened.');
    const t = now(); let when = $('#wh').value === local(opened) ? opened : new Date($('#wh').value).getTime();
    if (!when || when > t) when = t;
    if (kinds.some(k => when < K.current(D.goals[k]).start)) return void ($('#e').textContent = 'That time is before the current period began. Pick a later time.');
    const triggers = [...picked('e',overlay), ...picked('v',overlay)], diff = $('#df').value.trim();
    const plan = [...(diff?['My own plan: '+diff]:[]), ...triggers.slice(0,4).map(x => PREVENT[x]).filter(Boolean),
      'At around '+new Date(when).toTimeString().slice(0,5)+', I will have something specific planned.', 'When an urge starts, I will open Help and do the 10-minute delay.'];
    K.setback(D, {when, kinds, before:$('#bf').value.trim(), triggers, different:diff, plan}, t);
    K.award(D,'review',null,t); save();
    openOverlay(`<h1>Your prevention plan</h1><div class="card"><ul>${plan.map(p => `<li>${esc(p)}</li>`).join('')}</ul></div><p class="mut">Saved under Recovery. If this keeps happening despite real effort, a therapist can help; that is a sensible step, not a failure.</p><button class="primary wide" id="ok">Continue</button>`);
    $('#ok').onclick = () => { closeOverlay(); render(); };
  };
}

/* ---------- start ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
(async () => {
  if (!window.isSecureContext || !window.indexedDB || !crypto.subtle) return void (app.innerHTML = '<main><p>Open this page over HTTPS in a current browser.</p></main>');
  try { vault = await dbDo('readonly', s => s.get('vault')); } catch { return void (app.innerHTML = '<main><p>This browser is blocking storage (private mode?). Open the app in a normal window.</p></main>'); }
  vault ? lockScreen() : welcome();
})();
})();
