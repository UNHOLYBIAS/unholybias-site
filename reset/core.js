/* Pure rules: time, XP, levels, missions, statistics. No DOM, no storage. */
(function(root){
const C = root.CONTENT || require('./content.js');
const HOUR = 36e5, DAY = 864e5;
const MILESTONES = [[1,5,'1 hour'],[12,25,'12 hours'],[24,50,'24 hours'],[72,100,'3 days'],[168,250,'7 days'],[336,400,'14 days'],[720,750,'30 days'],[1440,1200,'60 days'],[2160,2000,'90 days']]
  .map(([h,xp,label]) => ({ms:h*HOUR,xp,label}));
/* [XP each, awards per day] */
const LIMITS = {mission:[20,3], urge:[15,3], lesson:[30,3], routine:[5,4], review:[10,1], weekly:[150,1]};
const pad = n => String(n).padStart(2,'0');
const dayKey = t => { const d = new Date(t); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); };
const weekKey = t => { const d = new Date(t); d.setHours(12,0,0,0); d.setDate(d.getDate()-((d.getDay()+6)%7)); return dayKey(d); };

function newData(profile, now){
  const g = () => ({cycles:[{start:now,end:null}]});
  const d = {v:1, created:now, profile, goals:{porn:g()}, ledger:[], urges:[], setbacks:[], days:{}, lessons:{}, peakLevel:1, seen:{},
    settings:{autoLockMin:5, notify:false, lockText:false, reminderTime:'20:00', missionTime:'09:00'}};
  if (profile.trackMasturbation) d.goals.mast = g();
  return d;
}
const current = goal => goal.cycles[goal.cycles.length-1];
const cycleMs = (c, now) => Math.max(0, (c.end == null ? now : c.end) - c.start);
function parts(ms){ const s = Math.floor(ms/1000); return {d:Math.floor(s/86400), h:Math.floor(s/3600)%24, m:Math.floor(s/60)%60, s:s%60}; }
function human(ms){ const p = parts(ms); return p.d ? p.d+'d '+p.h+'h' : p.h ? p.h+'h '+p.m+'m' : p.m+'m'; }
const longest = (goal, now) => Math.max(...goal.cycles.map(c => cycleMs(c, now)));
const totalFree = (goal, now) => goal.cycles.reduce((a,c) => a+cycleMs(c, now), 0);

/* Time XP is derived from the cycle list, so it can never be counted twice.
   1 XP per completed hour, plus each milestone once per cycle. Pornography goal only. */
function timeXp(goal, now){
  let hours = 0, milestones = 0;
  for (const c of goal.cycles){
    const ms = cycleMs(c, now);
    hours += Math.floor(ms/HOUR);
    for (const m of MILESTONES) if (ms >= m.ms) milestones += m.xp;
  }
  return {hours, milestones};
}
const activityXp = d => d.ledger.reduce((a,e) => a+e.xp, 0);
function totalXp(d, now){ const t = timeXp(d.goals.porn, now); return t.hours + t.milestones + activityXp(d); }

/* Returns the XP granted (0 if the daily limit or the one-time ref blocks it). */
function award(d, type, ref, now){
  const [xp, perDay] = LIMITS[type], day = dayKey(now);
  if (ref != null && d.ledger.some(e => e.type === type && e.ref === ref)) return 0;
  if (d.ledger.filter(e => e.type === type && e.day === day).length >= perDay) return 0;
  d.ledger.push({t:now, day, type, ref, xp});
  return xp;
}
function revoke(d, type, ref){ const i = d.ledger.findIndex(e => e.type === type && e.ref === ref); if (i >= 0) d.ledger.splice(i,1); }

function levelFor(xp){ let n = 1; C.LEVELS.forEach((l,i) => { if (xp >= l.xp) n = i+1; }); return n; }
/* The highest level ever reached is kept, whatever happens to the timer. */
function level(d, now){
  const xp = totalXp(d, now), reached = levelFor(xp);
  const n = Math.max(reached, d.peakLevel || 1);
  const next = C.LEVELS[n] || null, base = C.LEVELS[n-1].xp;
  const pct = next ? Math.max(0, Math.min(100, (xp-base)/(next.xp-base)*100)) : 100;
  return {n, xp, next, pct, info:C.LEVELS[n-1]};
}

/* Ends the running cycle at `when` and starts the next one there. History is kept. */
function setback(d, rec, now){
  for (const k of rec.kinds){
    const goal = d.goals[k]; if (!goal) continue;
    const cur = current(goal);
    const when = Math.min(now, Math.max(cur.start, rec.when));
    cur.end = when; goal.cycles.push({start:when, end:null});
  }
  d.setbacks.push(Object.assign({logged:now}, rec));
}

function hash(s){ let h = 2166136261; for (const ch of s){ h ^= ch.charCodeAt(0); h = Math.imul(h,16777619); } return h>>>0; }
/* Three missions a day from different categories; harder ones unlock with level. */
function pickMissions(d, now){
  const day = dayKey(now), lvl = level(d, now).n, tier = lvl >= 10 ? 3 : lvl >= 4 ? 2 : 1;
  const prefs = new Set([...(d.profile.activities||[]), ...(d.profile.triggers||[])]);
  const yesterday = new Set(((d.days[dayKey(now-DAY)]||{}).missions||[]));
  const ranked = C.MISSIONS.filter(m => m.tier <= tier).map(m => ({m, score:
      (hash(day+m.id)%1000)/1000 + (m.tags.some(t => prefs.has(t)) ? .45 : 0) - (yesterday.has(m.id) ? 1 : 0) + (m.tier === tier ? .2 : 0)}))
    .sort((a,b) => b.score-a.score);
  const out = [], cats = new Set();
  for (const {m} of ranked){ if (!cats.has(m.cat)){ out.push(m.id); cats.add(m.cat); } if (out.length === 3) break; }
  return out;
}
function today(d, now){
  const k = dayKey(now);
  if (!d.days[k]) d.days[k] = {missions:pickMissions(d, now), done:[], routines:[]};
  return d.days[k];
}

function weeklyChallenge(d, now){
  const w = weekKey(now);
  const inWeek = t => weekKey(t) === w;
  const days = Object.entries(d.days).filter(([k]) => inWeek(new Date(k+'T12:00:00')));
  const list = [
    {id:'missions', text:'Complete 10 daily missions this week', goal:10, val:days.reduce((a,[,v]) => a+v.done.length,0)},
    {id:'urge', text:'Practise 3 urge exercises this week (a calm-day rehearsal counts)', goal:3, val:d.urges.filter(u => inWeek(u.t)).length},
    {id:'routine', text:'Tick 14 healthy routines this week', goal:14, val:days.reduce((a,[,v]) => a+v.routines.length,0)},
    {id:'active', text:'Do something for your recovery on 5 different days', goal:5, val:new Set(d.ledger.filter(e => inWeek(e.t) && e.type !== 'weekly').map(e => e.day)).size}
  ];
  const c = list[Math.floor(new Date(w+'T12:00:00').getTime()/(7*DAY)) % list.length];
  return Object.assign(c, {week:w, val:Math.min(c.val, c.goal), done:c.val >= c.goal, claimed:d.ledger.some(e => e.type === 'weekly' && e.ref === w)});
}

function tally(list){ const m = {}; list.forEach(x => m[x] = (m[x]||0)+1); return Object.entries(m).sort((a,b) => b[1]-a[1]); }
function stats(d, now){
  const events = [...d.urges.filter(u => !u.practice), ...d.setbacks.map(s => ({t:s.when, triggers:s.triggers, setback:true}))];
  const hours = Array(24).fill(0); events.forEach(e => hours[new Date(e.t).getHours()]++);
  const triggers = tally(events.flatMap(e => e.triggers || []));
  const real = d.urges.filter(u => !u.practice);
  const rated = real.filter(u => u.after != null);
  const dayList = Object.values(d.days);
  const assigned = dayList.reduce((a,v) => a+v.missions.length,0), done = dayList.reduce((a,v) => a+v.done.length,0);
  return {hours, triggers, managed:real.filter(u => u.outcome === 'resisted').length, sessions:d.urges.length,
    drop: rated.length ? rated.reduce((a,u) => a+(u.before-u.after),0)/rated.length : null,
    missionRate: assigned ? done/assigned : null, events:events.length};
}
/* Share of each calendar day (since tracking began) spent after no logged setback. */
function series(d, now, days){
  const out = [];
  for (let i = days-1; i >= 0; i--){
    const x = new Date(now); x.setHours(12,0,0,0); x.setDate(x.getDate()-i);
    const k = dayKey(x), tracked = k >= dayKey(d.created);
    out.push({day:k, tracked,
      xp:d.ledger.filter(e => e.day === k).reduce((a,e) => a+e.xp,0),
      urges:d.urges.filter(u => dayKey(u.t) === k).length,
      setbacks:d.setbacks.filter(s => dayKey(s.when) === k).length});
  }
  return out;
}

const api = {HOUR, DAY, MILESTONES, LIMITS, dayKey, weekKey, newData, current, cycleMs, parts, human, longest, totalFree, timeXp, activityXp,
  totalXp, award, revoke, levelFor, level, setback, pickMissions, today, weeklyChallenge, stats, series, tally};
if (typeof module !== 'undefined') module.exports = api; else root.Core = api;
})(this);
