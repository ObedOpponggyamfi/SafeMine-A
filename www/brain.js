'use strict';
/* The assistant. It runs on the phone with no internet: a small text classifier (naive Bayes) that starts from the phrases in lib.js
   and keeps learning from the hazard types people confirm, a similarity search over past records, and plain rules for patterns and risk assessments.
   It only suggests. People choose the hazard type, the rating and the controls. */
const STOP = new Set('a an the of on in at to for from with without was were is are be been being and or but not no that this it its he she they his her their him who which while when then there had has have did do does by as so up out off into onto over under near after before during very too also got get one two three some any all we our i my me you your could would should almost nearly just'.split(' '));
const stem = w => { if (w.length > 4) w = w.replace(/(ings?|edly|ied|ed|ies|es|s|ly)$/, m => m === 'ies' || m === 'ied' ? 'y' : ''); return w.replace(/([^aeiouls])\1$/, '$1').replace(/e$/, '').replace(/y$/, 'i'); };
const words = s => [...new Set((s || '').toLowerCase().replace(/['’]/g, '').split(/[^a-z]+/).filter(w => w.length > 1 && !STOP.has(w)).map(stem).filter(w => w.length > 1))];
const Brain = {
  m: null, vec: new Map(),
  reset() { Brain.m = null; Brain.vec.clear(); },
  put(k, W, w) { const c = Brain.m.c[k]; W.forEach(t => { c.t[t] = (c.t[t] || 0) + w; c.n += w; Brain.m.v.add(t); }); },
  model() {
    if (Brain.m) return Brain.m; Brain.m = { c: Object.fromEntries(HAZ.map(x => [x.k, { t: {}, n: 0 }])), v: new Set(), own: 0 };
    for (const x of HAZ) { x.say.split('|').forEach(s => Brain.put(x.k, words(s), 1)); Brain.put(x.k, words(x.kw), 1.5); Brain.put(x.k, words(x.n), 2); if (x.k !== 'other') x.ctl.forEach(s => Brain.put(x.k, words(s.slice(2)), .25)); }
    for (const t of ['inc', 'nm', 'obs']) for (const r of Store.live(t).slice(-1500)) if (!r.demo && HK[r.haz]) { Brain.put(r.haz, words(r.desc), 1); Brain.m.own++; }
    return Brain.m;
  },
  learn(t, r) { if (Brain.m && !r.demo && r.desc && HK[r.haz]) { Brain.put(r.haz, words(r.desc), 1); Brain.m.own++; } },
  // Ranked hazard types for a description, with a share out of 1. Empty when it does not know enough of the words.
  guess(text) {
    const M = Brain.model(), W = words(text).filter(w => M.v.has(w)); if (!W.length) return [];
    const V = M.v.size, a = .15, S = HAZ.filter(x => x.k !== 'other' || W.some(w => M.c.other.t[w])).map(x => { const c = M.c[x.k]; return [x.k, W.reduce((s, w) => s + Math.log(((c.t[w] || 0) + a) / (c.n + a * V)), 0)]; }).sort((p, q) => q[1] - p[1]), top = S[0][1], z = S.reduce((s, x) => s + Math.exp(x[1] - top), 0);
    return S.map(([k, v]) => ({ k, p: Math.exp(v - top) / z }));
  },
  suggest(text) { if (words(text).length < 2) return []; const G = Brain.guess(text); return !G.length || G[0].p < .3 ? [] : G.filter((g, i) => i < 3 && (i === 0 || g.p > .12)); },
  // Words that match a dangerous occurrence listed in regulation 27
  DANGER: [['fire', /\b(on fire|caught fire|fire (broke|started|outbreak|in)|burnt down|flames)\b/], ['gas', /\b(explosion|exploded|detonated (early|unexpectedly)|premature)\b/], ['pit', /\b(slope|highwall|wall|bench|crest)\b.*\b(fail|collaps|slid|fell)|\brock ?fall\b|pit (was )?flooded/], ['tsf', /\b(tailings|slurry|cyanide|reagent)\b.*\b(spill|burst|leak|overflow|overtopp|released)/], ['faint', /\b(unconscious|passed out|fainted)\b|\b(he|she|man|woman|men|worker|operator|fitter|driver|person|people|employee|technician) (\w+ )?collapsed\b/], ['theft', /\b(explosives?|detonators?|cyanide)\b.*\b(stolen|theft|missing)\b|\b(stole|theft of|stolen)\b.*\b(explosives?|detonators?|cyanide)\b/]],
  danger: text => { const s = (text || '').toLowerCase(); return Brain.DANGER.filter(x => x[1].test(s)).map(x => x[0]); },

  // ---- past records like this one ----
  idf() { const M = Brain.vec; if (M.size && M.n === Store.all.inc.length + Store.all.nm.length + Store.all.obs.length) return M; M.clear(); const df = {}; for (const t of ['inc', 'nm', 'obs']) for (const r of Store.live(t)) { const W = words(r.desc); M.set(r.uid, { t, r, W }); W.forEach(w => df[w] = (df[w] || 0) + 1); } M.df = df; M.n = Store.all.inc.length + Store.all.nm.length + Store.all.obs.length; return M; },
  similar(text, loc, not) {
    const W = words(text); if (W.length < 2) return []; const M = Brain.idf(), N = M.size + 1, w = t => Math.log(1 + N / ((M.df[t] || 0) + 1)), len = A => Math.sqrt(A.reduce((s, t) => s + w(t) ** 2, 0)) || 1, S = new Set(W), L = len(W);
    return [...M.values()].filter(x => x.r.uid !== not && !(x.t === 'obs' && x.r.kind === 'good')).map(x => ({ ...x, s: x.W.filter(t => S.has(t)).reduce((s, t) => s + w(t) ** 2, 0) / (L * len(x.W)) + (loc && x.r.loc === loc ? .05 : 0) })).filter(x => x.s > .3).sort((a, b) => b.s - a.s).slice(0, 3);
  },

  // ---- controls ----
  P: /glove|helmet|hard hat|boots?\b|goggles|glasses|respirator|\bmasks?\b|harness|\bvest|ear ?(plug|muff)|hearing protection|face shield|\bppe\b|\bsuit\b|protective (cloth|equip)|lanyard|life jacket/i,
  E: /\b(eliminate|do (the|it|this).*(at ground|outside)|remove the (need|hazard|source|people)|avoid the need|no longer (needed|required)|keep people .*out)\b/i, S: /\b(substitut|less hazardous|replace .* with (a )?(safer|water|lighter|smaller))/i,
  G: /\b(guard(s|ed|ing|rail)?|barriers?|hand ?rails?|toe boards?|interlock|isolat\w*|lock(ed)? ?out|lock|ventilat\w*|extraction|bund\w*|scaffold\w*|detectors?|alarms?|sensors?|sprays?|enclos\w*|berms?|windrows?|props?|stands?|shor(e|ed|ing)|batter\w*|suppress\w*|camera|proximity|platforms?|covers?|crane|hoist|trolley|earthing|breaker|whip check|arrestor|drainage|lighting)\b/i,
  tier(line) { const L = Brain.lib = Brain.lib || new Map(HAZ.flatMap(x => x.ctl.map(c => [c.slice(2).toLowerCase(), c[0]]))), s = line.trim(), k = L.get(s.toLowerCase()); if (k) return k; return Brain.E.test(s) ? 'E' : Brain.S.test(s) ? 'S' : Brain.P.test(s) && !/scaffold|guard ?rail/i.test(s) ? 'P' : Brain.G.test(s) && !/\b(sign|train|check|inspect|procedure|permit|toolbox)/i.test(s) ? 'G' : 'A'; },
  lines: s => (s || '').split('\n').map(x => x.trim()).filter(Boolean),
  options: (k, have) => { const H = new Set(Brain.lines(have).map(x => x.toLowerCase())); return (HK[k]?.ctl || []).map(c => [c[0], c.slice(2)]).filter(c => !H.has(c[1].toLowerCase())); },

  // ---- risk assessment check ----
  WORK: [[/\bweld|cutting torch|hot work|gouging|\bgrind/i, ['fire', 'health'], 'hot work'], [/\btank|vessel|silo|sump|manhole|inside the (mill|chute|bin)/i, ['confined'], 'work in or near a tank or enclosed space'], [/\blift(ing)?\b|crane|hoist|rigging|chain block/i, ['lift'], 'lifting'], [/roof|ladder|scaffold|at height|platform|structure/i, ['height'], 'work at height'], [/repair|replac|maintenance|change ?out|reline|servic(e|ing)|unblock|dismantl/i, ['energy'], 'maintenance'], [/excavat|trench|dig/i, ['ground'], 'digging'], [/haul|truck|loader|dozer|grader|reversing|traffic|road/i, ['veh'], 'mobile equipment'], [/cyanide|reagent|acid|caustic|chemical|lime|elution/i, ['chem'], 'chemicals'], [/conveyor|crusher|mill\b|pulley|belt/i, ['machine'], 'moving machinery'], [/cable|electric|switch|panel|motor|transformer|substation/i, ['elec'], 'electrical work'], [/blast|charg(e|ing) holes|explosive/i, ['blast'], 'blasting'], [/diesel|fuel|refuel|oil|slurry|tailings/i, ['env'], 'fuel, oil or slurry'], [/highwall|pit face|bench|crest/i, ['ground'], 'work near a face']],
  checkRA(r) {
    const o = [], R = r.rows || [], add = (lv, t, s, i) => o.push({ lv, t, s, i });
    R.forEach((x, i) => {
      const C = Brain.lines(x.ctl), T = C.map(Brain.tier), strong = T.some(k => 'ESG'.includes(k)), b0 = Risk.of(x.r0), b1 = Risk.of(x.r1), n = `Hazard ${i + 1}`;
      if (b1 === 'x') add('urgent', `${n}: the risk is still extreme`, 'The work must not go ahead like this. Add controls that remove or separate the hazard.', i);
      else if (b1 === 'h') add('warn', `${n}: the risk is still high`, 'A manager has to approve this. Look for a stronger control first.', i);
      if ('hx'.includes(b0) && !strong) add('warn', `${n}: only rules and protective equipment`, `${C.length === 1 ? 'The control depends' : 'All the controls depend'} on people getting it right every time. Add one that eliminates, substitutes or engineers the risk.`, i);
      if (x.r1.c < x.r0.c && !strong) add('warn', `${n}: the harm was rated lower without a reason`, 'Training, signs and protective equipment mostly make harm less likely, not less serious. Check the consequence rating.', i);
      if (x.r0.l - x.r1.l >= 3 && C.length < 3) add('warn', `${n}: a big drop in likelihood`, `It fell from ${LIK[x.r0.l].toLowerCase()} to ${LIK[x.r1.l].toLowerCase()} with ${C.length === 1 ? 'one control' : `${C.length} controls`}. Check that this is realistic.`, i);
      if (Risk.hipo(x.r0) && HK[x.haz]) { const have = new Set(words(x.ctl)), miss = HK[x.haz].ctl.filter(c => c[0] === 'G').map(c => c.slice(2)).filter(c => words(c).filter(w => have.has(w)).length < 2); if (miss.length && T.filter(k => k === 'G').length < 2) add('note', `${n}: consider for ${HK[x.haz].n.toLowerCase()}`, miss.slice(0, 2).join('. ') + '.', i); }
    });
    if (R.length) { const have = new Set(R.map(x => x.haz)), text = [r.title, ...R.map(x => x.step)].join('. '), seen = new Set(); for (const [re, K, what] of Brain.WORK) if (re.test(text)) for (const k of K) if (!have.has(k) && !seen.has(k)) { seen.add(k); add('note', `Nothing yet on ${HK[k].n.toLowerCase()}`, `The task mentions ${what}. Add this hazard, or be sure it does not apply.`); } }
    return o;
  },

  // ---- patterns across the site ----
  patterns() {
    const T = today(), a30 = addDays(T, -29), b30 = addDays(T, -119), bad = x => !(x.t === 'obs' && x.r.kind === 'good'), N = Q.all(a30, T).filter(bad), P = Q.all(b30, addDays(T, -30)).filter(bad), o = [], pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, grp = (L, f) => { const m = new Map(); L.forEach(x => { const k = f(x); if (k) m.set(k, [...(m.get(k) || []), x]); }); return m; };
    const add = (w, lv, t, s, act, uids) => o.push({ w, lv, t, s, act, uids });
    const hot = [...grp(N, x => x.r.haz && x.r.loc && `${x.r.haz}|${x.r.loc}`)].filter(([, L]) => L.length >= 3).sort((p, q) => q[1].length - p[1].length).slice(0, 3);
    for (const [k, L] of hot) { const [hz, loc] = k.split('|'), hp = L.filter(x => Risk.hipo(x.r.pot)).length; add(60 + L.length * 2 + hp * 6, hp ? 'urgent' : 'warn', `${loc}: the same hazard keeps coming up`, `${hazName(hz)}, ${pl(L.length, 'report')} in 30 days${hp ? `, ${hp} of which could have killed someone` : ''}.`, HK[hz]?.ctl.find(c => 'EG'.includes(c[0]))?.slice(2), L.map(x => x.r.uid)); }
    const back = []; for (const a of Store.live('act')) if (a.status === 'closed' && a.closed && a.haz && a.loc) { const L = Q.all(addDays(a.closed.at, 1), addDays(a.closed.at, 60)).filter(x => x.t !== 'obs' && x.r.haz === a.haz && x.r.loc === a.loc && x.r.at >= a30); if (L.length) back.push([a, L]); }
    if (back.length) { const [a, L] = back.sort((p, q) => q[1].length - p[1].length)[0]; add(75, 'warn', 'A fixed problem has come back', `${a.ref} at ${a.loc} was closed on ${D(a.closed.at)}. Since then: ${pl(L.length, 'similar event')}.`, 'Check whether the action dealt with the cause.', [a.uid, ...L.map(x => x.r.uid)]); }
    const nh = grp(N, x => x.r.haz), ph = grp(P, x => x.r.haz), months = P.length ? 3 : 0;
    if (months) for (const [k, L] of nh) { const was = (ph.get(k)?.length || 0) / 3; if (L.length >= 5 && L.length >= 2 * was && !hot.some(x => x[0].startsWith(k + '|'))) add(50 + L.length, 'warn', `Rising: ${lc1(hazName(k))}`, `${pl(L.length, 'report')} in the last 30 days. The average was ${was.toFixed(1)} a month over the three months before.`, 'Use it for the next toolbox talk.', L.map(x => x.r.uid)); }
    const cnt = L => L.filter(x => x.t !== 'inc').length, was = cnt(Q.all(b30, addDays(T, -30))) / 3, nowN = cnt(Q.all(a30, T)); if (was >= 6 && nowN < was / 2) add(65, 'warn', 'People are reporting less', `${pl(nowN, 'near miss or observation').replace('observations', 'observation')} in 30 days, against ${was.toFixed(0)} a month before. Fewer reports rarely means fewer hazards.`, 'Ask crews why, and thank people who report.');
    const own = [...grp(Store.live('act').filter(Rec.late).map(r => ({ r })), x => x.r.owner)].filter(x => x[1].length >= 3).sort((p, q) => q[1].length - p[1].length)[0]; if (own) add(55, 'warn', `${own[0]} has ${own[1].length} late actions`, 'The load may be too heavy for one person.', 'Move some of the work or agree new dates.', own[1].map(x => x.r.uid));
    const mach = new Map(); for (const r of Store.live('ins')) if (r.kind === 'machine' && r.at >= addDays(T, -90)) r.qs.forEach((q, i) => { if (r.ans[i]?.a === 'n') { const k = `${r.asset.toUpperCase()}|${q.replace('*', '')}`; mach.set(k, [...(mach.get(k) || []), r]); } });
    const rep = [...mach].filter(x => x[1].length >= 2).sort((p, q) => q[1].length - p[1].length)[0]; if (rep) { const [as, q] = rep[0].split('|'); add(58, 'warn', `${as} keeps failing the same check`, `“${q}” failed ${rep[1].length} times in 90 days.`, 'Have the workshop look for the cause before it goes back to work.', rep[1].map(r => r.uid)); }
    const cl = Store.live('act').filter(a => a.hier && a.at >= addDays(T, -90)), soft = cl.filter(a => 'AP'.includes(a.hier)); if (cl.length >= 8 && soft.length / cl.length > .7) add(40, 'warn', 'Most fixes depend on people', `${soft.length} of ${cl.length} recent actions are rules or protective equipment.`, 'Look for changes that remove or separate the hazard.');
    return o.sort((p, q) => q.w - p.w);
  },

  // ---- toolbox talk ----
  topic() { const W = k => { const x = {}; Q.all(addDays(today(), -k), today()).filter(x => !(x.t === 'obs' && x.r.kind === 'good') && x.r.haz !== 'other').forEach(({ t, r }) => x[r.haz] = (x[r.haz] || 0) + (t === 'inc' ? 3 : 1) + (Risk.hipo(r.pot) ? 2 : 0)); return Object.entries(x).filter(y => HK[y[0]]).sort((p, q) => q[1] - p[1])[0]?.[0]; }; return W(14) || W(30) || HAZ[Math.floor(Date.now() / 6048e5) % 16].k; },
  talk(k) { const L = Q.sorted(Q.all(addDays(today(), -60), today()).filter(x => x.r.haz === k && !(x.t === 'obs' && x.r.kind === 'good'))), A = Q.acts(a => a.haz === k && a.status !== 'closed'); return { k, n: hazName(k), points: HK[k].talk, ctl: HK[k].ctl.map(c => c.slice(2)), events: L.slice(0, 3), count: L.length, acts: A.slice(0, 4), ask: ['Where could this happen in the work we are doing today?', 'What would stop it here, and is that in place right now?', 'Who will stop the job if it is not?'] }; }
};
