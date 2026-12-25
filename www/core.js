'use strict';
/* SafeMine core: storage, sign-in, risk rules, reporting duties, rates. Every record is JSON, encrypted by the Android side before it is written.
   Records are never deleted; a wrong one is withdrawn with a reason. */
const pad = n => String(n).padStart(2, '0');
const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dstr(new Date());
const now = () => { const d = new Date(); return `${dstr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const addDays = (s, n) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return dstr(new Date(y, m - 1, d + n)); };
const addMonths = (s, n) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number), last = new Date(y, m - 1 + n + 1, 0).getDate(); return dstr(new Date(y, m - 1 + n, Math.min(d, last))); };
const daysBetween = (a, b) => Math.round((new Date(b.slice(0, 10) + 'T12:00') - new Date(a.slice(0, 10) + 'T12:00')) / 864e5);
const fail = m => { throw new Error(m); };
const uidOf = () => [...crypto.getRandomValues(new Uint8Array(9))].map(b => (b % 36).toString(36)).join('') + Date.now().toString(36);

const SHARED = ['inc', 'nm', 'obs', 'ins', 'ra', 'act', 'hrs'];
const Store = {
  TYPES: ['setting', 'user', 'chk', 'draft', 'pix', ...SHARED],
  all: {}, u: new Map(),
  chk(s) { const r = JSON.parse(s); if (r.error) fail(r.error); return r; },
  init() {
    Store.all = {}; Store.u = new Map();
    for (const t of Store.TYPES) {
      const a = Store.all[t] = []; let after = 0;
      for (;;) { const { rows } = Store.chk(window.Native.load(t, after, 4000, false)); for (const [id, d] of rows) { d.id = id; a.push(d); after = id; Store.index(t, d); } if (rows.length < 4000) break; }
    }
  },
  index(t, r) { if (r.uid) Store.u.set(r.uid, { t, r }); },
  // ops: [type, record, changes]. All of them, and the audit line, are written together or not at all.
  write(ops, action, detail) {
    const stamp = new Date().toISOString();
    ops = ops.map(([t, r, ch = {}]) => { if (SHARED.includes(t)) { ch = { upd: stamp, ...ch }; if (!r.uid && !ch.uid) ch.uid = uidOf(); } return [t, r, ch]; });
    const blank = v => v === null || v === undefined || v === '';
    const out = ops.map(([t, r, ch]) => { const o = { ...r, ...ch }; delete o.id; for (const k in o) if (blank(o[k])) delete o[k]; return [t, r.id || null, JSON.stringify(o)]; });
    if (action) out.push(['audit', null, JSON.stringify({ at: stamp, u: Auth.name(), action, detail: detail || '' })]);
    const { ids } = Store.chk(window.Native.put(JSON.stringify(out)));
    ops.forEach(([t, r, ch], i) => { Object.assign(r, ch); for (const k of Object.keys(r)) if (blank(r[k])) delete r[k]; if (!r.id) { r.id = ids[i]; Store.all[t].push(r); } Store.index(t, r); });
    return ops[0]?.[1];
  },
  remove(t, recs) { if (!recs.length) return; Store.chk(window.Native.remove(JSON.stringify(recs.map(r => [t, r.id])))); const s = new Set(recs); Store.all[t] = Store.all[t].filter(r => !s.has(r)); recs.forEach(r => r.uid && Store.u.delete(r.uid)); },
  get: uid => Store.u.get(uid)?.r, typeOf: uid => Store.u.get(uid)?.t,
  live: t => Store.all[t].filter(r => !r.void),
  audit: () => Store.chk(window.Native.load('audit', 0, 400, true)).rows.map(x => x[1]),
  // ---- photos: the picture is a separate record that is only read when it is shown ----
  addPhoto(img, demo) { const { ids } = Store.chk(window.Native.put(JSON.stringify([['photo', null, JSON.stringify({ img })]]))); const uid = uidOf(); Store.write([['pix', { uid, pid: ids[0], kb: Math.round(img.length / 1024), at: now(), demo }]]); return uid; },
  dropPhotos(L) { const P = L.map(u => Store.get(u)).filter(x => x && x.pid); if (P.length) { Store.chk(window.Native.remove(JSON.stringify(P.map(x => ['photo', x.pid])))); Store.remove('pix', P); } },
  photo(uid) { const x = Store.get(uid); if (!x) return null; const { rows } = Store.chk(window.Native.load('photo', x.pid - 1, 1, false)); return rows[0]?.[0] === x.pid ? rows[0][1].img : null; },
  dump(photosFrom) { // photosFrom: null for none, or the earliest date to include
    const rows = []; for (const t of Store.TYPES) for (const { id, ...d } of Store.all[t]) rows.push([t, id, JSON.stringify(d)]);
    let after = 0; for (;;) { const { rows: R } = Store.chk(window.Native.load('audit', after, 4000, false)); for (const [id, d] of R) { rows.push(['audit', id, JSON.stringify(d)]); after = id; } if (R.length < 4000) break; }
    if (photosFrom !== null && photosFrom !== undefined) for (const x of Store.all.pix) if (x.at >= photosFrom) { const img = Store.photo(x.uid); if (img) rows.push(['photo', x.pid, JSON.stringify({ img })]); }
    return JSON.stringify({ app: 'SafeMine', v: 1, made: new Date().toISOString(), rows });
  },
  restore(text, keepPhotos) {
    let o; try { o = JSON.parse(text); } catch (e) { fail('This is not a SafeMine backup.'); }
    if (o.app === 'SafeMine' && o.share) fail('This file holds shared records, not a backup. Use Receive records instead.');
    if (o.app !== 'SafeMine' || !Array.isArray(o.rows) || !o.rows.some(r => r[0] === 'user')) fail('This is not a SafeMine backup.');
    if (o.v > 1) fail('This backup was made by a newer version of SafeMine. Update the app first.');
    Store.chk(window.Native.replaceRecords(JSON.stringify(o.rows), !!keepPhotos)); Store.init(); Brain.reset();
  }
};

// ---- site settings ----
const RULES = { low: 4, med: 9, high: 16, crit: 1, hi: 7, me: 30, lo: 60, trifr: 3.0, ltifr: 0.8, ratio: 10, quiet: 90 };
const AREAS = [['Nkran Open Pit', 'Mining'], ['Esaase Open Pit', 'Mining'], ['Drill & Blast', 'Mining'], ['Haul Roads', 'Mining'], ['Explosives Magazine', 'Mining'], ['Crushing Circuit', 'Processing'], ['Processing Plant (CIL)', 'Processing'], ['Elution & Gold Room', 'Processing'], ['Tailings Storage Facility', 'Environment'], ['Water Treatment', 'Environment'], ['Assay Laboratory', 'Laboratory'], ['HME Workshop', 'Engineering'], ['Fuel Farm', 'Engineering'], ['Power Station', 'Engineering'], ['Warehouse & Stores', 'Logistics'], ['Administration', 'Administration'], ['Accommodation Camp', 'Administration'], ['Security Gatehouse', 'Security']];
const COMPANIES = ['Owner', 'Mining contractor', 'Blasting contractor', 'Laboratory contractor', 'Power contractor', 'Camp contractor', 'Security contractor'];
const Cfg = {
  get rec() { return Store.all.setting[0] || {}; },
  get: k => Cfg.rec[k] ?? { lock: 5, secure: false, code: 'A1', locs: AREAS, cos: COMPANIES, guest: true }[k],
  rule: k => Cfg.rec.rules?.[k] ?? RULES[k],
  get locs() { return Cfg.get('locs').map(x => x[0]); }, dept: l => Cfg.get('locs').find(x => x[0] === l)?.[1] || '',
  get depts() { return [...new Set(Cfg.get('locs').map(x => x[1]).filter(Boolean))].sort(); },
  set(ch, action, detail) { Store.write([['setting', Store.all.setting[0] || {}, ch]], action, detail); }
};

// ---- people and permissions ----
const ROLES = {
  worker: { name: 'Worker', can: ['report'] },
  supervisor: { name: 'Supervisor', can: ['report', 'inspect', 'assess', 'act', 'see', 'export'] },
  hse: { name: 'HSE officer', can: ['report', 'inspect', 'assess', 'act', 'see', 'export', 'people', 'investigate', 'verify', 'approve', 'void', 'hours', 'share', 'lists'] },
  manager: { name: 'Manager', can: ['report', 'inspect', 'assess', 'act', 'see', 'export', 'people', 'investigate', 'verify', 'approve', 'approveHigh', 'hours'] },
  admin: { name: 'Administrator', can: ['*'] }
};
const GUEST = { name: 'Not signed in', role: 'worker', guest: true };
const Auth = {
  user: null,
  name: () => Auth.anon ? 'Name withheld' : Auth.user?.name || 'System',
  can: k => !!Auth.user && (ROLES[Auth.user.role].can.includes('*') || ROLES[Auth.user.role].can.includes(k)),
  need(k) { if (!Auth.can(k)) fail(`${ROLES[Auth.user?.role]?.name || 'This'} accounts cannot do this. Ask an administrator.`); },
  hex: b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''),
  salt: () => Auth.hex(crypto.getRandomValues(new Uint8Array(16))),
  async hash(pin, salt) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    return Auth.hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 150000 }, k, 256));
  },
  checkPin(p, p2) { if (!/^\d{4,6}$/.test(p)) fail('Choose a PIN of 4 to 6 digits.'); if (/^(\d)\1+$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p)) fail('That PIN is too easy to guess. Avoid repeats and runs such as 1234.'); if (p !== p2) fail('The two PINs are different.'); },
  code: () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', b = crypto.getRandomValues(new Uint8Array(12)); return [...b].map((x, i) => A[x % A.length] + (i % 4 === 3 && i < 11 ? '-' : '')).join(''); },
  norm: s => s.toUpperCase().replace(/[^A-Z0-9]/g, ''),
  async setup(o) {
    if (!o.site) fail('Enter the mine or site name.'); if (!o.name) fail('Enter your name.'); if (o.lti && o.lti > today()) fail('The date of the last lost time injury cannot be in the future.'); Auth.checkPin(o.pin, o.pin2);
    const salt = Auth.salt(), hash = await Auth.hash(o.pin, salt), code = Auth.code(), cs = Auth.salt(), ch = await Auth.hash(Auth.norm(code), cs);
    const u = { name: o.name, role: 'admin', title: o.title, salt, hash, active: true }, A = 'ABCDEFGHJKMNPQRSTUVWXYZ', b = crypto.getRandomValues(new Uint8Array(2));
    Store.write([['setting', {}, { site: o.site, start: today(), lti: o.lti, code: A[b[0] % 23] + (2 + b[1] % 8), recSalt: cs, recHash: ch, nos: {} }], ['user', u]], 'Site set up', o.site);
    Auth.user = u; return code;
  },
  async signIn(u, pin) {
    const L = Cfg.rec.locks?.[u.id] || { n: 0, until: 0 };
    if (L.until > Date.now()) fail(`Too many wrong PINs. Try again in ${Math.ceil((L.until - Date.now()) / 60000)} min.`);
    if (await Auth.hash(pin, u.salt) !== u.hash) {
      const n = L.n + 1, locks = { ...Cfg.rec.locks, [u.id]: { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 5 * 60000 : 0 } };
      Store.write([['setting', Store.all.setting[0], { locks }]], n >= 5 ? 'Sign-in blocked for 5 minutes' : null, u.name);
      fail(n >= 5 ? 'Too many wrong PINs. Try again in 5 min.' : 'Wrong PIN.');
    }
    if (L.n) { const locks = { ...Cfg.rec.locks }; delete locks[u.id]; Store.write([['setting', Store.all.setting[0], { locks }]]); }
    Auth.user = u; Store.write([], 'Signed in', u.name);
  },
  async recover(code, pin, pin2) {
    if (await Auth.hash(Auth.norm(code), Cfg.rec.recSalt) !== Cfg.rec.recHash) fail('That recovery code is not right.');
    Auth.checkPin(pin, pin2); const u = Store.all.user.find(x => x.role === 'admin' && x.active), salt = Auth.salt(), locks = { ...Cfg.rec.locks }; delete locks[u.id];
    Store.write([['user', u, { salt, hash: await Auth.hash(pin, salt) }], ['setting', Store.all.setting[0], { locks }]], 'PIN reset with recovery code', u.name); return u;
  },
  async saveUser(u, o) {
    Auth.need('users'); if (!o.name) fail('Enter a name.');
    if (Store.all.user.some(x => x !== u && x.name.toLowerCase() === o.name.toLowerCase())) fail('Someone already has that name.');
    if (u.role === 'admin' && u.active && (o.role !== 'admin' || o.active === false) && Store.all.user.filter(x => x.role === 'admin' && x.active).length < 2) fail('The site needs at least one active administrator.');
    const ch = { name: o.name, title: o.title, role: o.role, active: o.active };
    if (!u.id || o.pin) { Auth.checkPin(o.pin || '', o.pin2 || ''); ch.salt = Auth.salt(); ch.hash = await Auth.hash(o.pin, ch.salt); }
    Store.write([['user', u, ch]], u.id ? 'Staff account changed' : 'Staff account added', `${o.name}, ${ROLES[o.role].name}`);
  }
};

// ---- risk ----
const LIK = ['', 'Rare', 'Unlikely', 'Possible', 'Likely', 'Almost certain'], CON = ['', 'First aid or less', 'Medical treatment', 'Lost time injury', 'Fatality or permanent disability', 'Several fatalities'];
const Risk = {
  score: x => x ? x.l * x.c : 0,
  band: n => n > Cfg.rule('high') ? 'x' : n > Cfg.rule('med') ? 'h' : n > Cfg.rule('low') ? 'm' : 'l',
  of: x => x ? Risk.band(Risk.score(x)) : '', name: b => ({ l: 'Low', m: 'Medium', h: 'High', x: 'Extreme' }[b] || 'Not rated'),
  // could kill, however unlikely
  hipo: x => !!x && x.c >= 4
};

// ---- incidents ----
const OUT = [['fat', 'Fatality'], ['lti', 'Lost time injury'], ['rwc', 'Restricted work'], ['mtc', 'Medical treatment'], ['fac', 'First aid']], NOINJ = [['prop', 'Property damage only'], ['env', 'Environmental only'], ['none', 'Other, no injury']];
const RECORDABLE = ['fat', 'lti', 'rwc', 'mtc'], outName = k => [...OUT, ...NOINJ].find(x => x[0] === k)?.[1] || '';
const worst = (a, b) => { const L = [...OUT, ...NOINJ].map(x => x[0]); return L.indexOf(a) < L.indexOf(b) ? a : b; };
const Inc = {
  // One entry for each injured person. When nobody has been listed yet, an injury incident counts as one.
  injuries: r => r.people?.length ? r.people.map(p => p.out) : OUT.some(x => x[0] === r.out) ? [r.out] : [],
  /* Reporting duties under L.I. 2182. Clocks start at the time of the incident, which is the strictest reading.
     The regulation covers "more than 14 days" and "less than 14 days"; exactly 14 is treated as the stricter case. */
  duties(r) {
    if (r.void) return []; const o = [], f = r.flags || {}, P = r.people || [], at = r.at, plus = n => addDays(at, n) + at.slice(10), inj = Inc.injuries(r), dead = inj.includes('fat');
    const imm = [dead && 'death', f.frac && 'fracture of the skull, a limb or the spine', f.loss && 'loss of a limb', f.shock && 'electric shock or burns', inj.length > 2 && 'more than two people injured'].filter(Boolean);
    const off = Math.max(0, ...P.map(p => p.days || 0)), add = (k, t, who, by, why) => o.push({ k, t, who, by, why, done: r.told?.[k] });
    if (imm.length) add('phone', 'Phone the Inspectorate now', 'Chief Inspector of Mines and the nearest inspector', at, imm.join(', '));
    if (dead) add('police', 'Tell the police now', 'By the quickest means', at, 'death');
    if (dead || inj.filter(x => x === 'lti' || x === 'fat').length > 2) add('scene', 'Leave the scene undisturbed', 'Until an inspector has seen it, except to rescue people or prevent more danger. Take photographs and measurements before anything is moved', at, dead ? 'death' : 'more than two people severely injured');
    if (!imm.length && off >= 14) add('three', 'Report within 3 days', 'The nearest inspector', plus(3), 'unfit for normal work for more than 14 days');
    else if (!imm.length && off > 3) add('seven', 'Report within 7 days', 'The nearest inspector', plus(7), 'unfit for normal work for more than 3 working days');
    if (imm.length || off > 3) add('f14', 'Send Form Fourteen within 7 days', 'Chief Inspector, with a copy to the nearest inspector', plus(7), imm.join(', ') || (off >= 14 ? 'unfit for normal work for more than 14 days' : 'unfit for normal work for more than 3 working days'));
    else if (inj.length) add('f13', 'Report on Form Thirteen', 'Chief Inspector', null, 'any other bodily injury');
    if (r.danger) { add('dphone', 'Phone the Inspectorate now', 'Inspectorate Division', at, 'dangerous occurrence'); add('f15', 'Send Form Fifteen within 3 days', 'Chief Inspector, with a copy to the nearest inspector', plus(3), 'dangerous occurrence'); }
    return o;
  },
  needsInv: r => Inc.injuries(r).some(x => RECORDABLE.includes(x)) || Risk.hipo(r.pot) || !!r.danger,
  invDone: r => !!(r.inv && r.inv.done)
};
const FACTORS = [['def', 'Missing or failed defences'], ['per', 'What people did or did not do'], ['task', 'Task and workplace conditions'], ['org', 'Organisation and management']];

// ---- records ----
const KIND = { inc: { p: 'INC', n: 'Incident', s: 'Incidents' }, nm: { p: 'NM', n: 'Near miss', s: 'Near misses' }, obs: { p: 'OBS', n: 'Observation', s: 'Observations' }, ins: { p: 'INS', n: 'Inspection', s: 'Inspections' }, ra: { p: 'RA', n: 'Risk assessment', s: 'Risk assessments' }, act: { p: 'ACT', n: 'Corrective action', s: 'Actions' } };
const OBSK = [['cond', 'Unsafe condition'], ['actn', 'Unsafe act'], ['good', 'Safe behaviour']], obsName = k => OBSK.find(x => x[0] === k)?.[1] || 'Observation';
const PRI = [['crit', 'Critical'], ['hi', 'High'], ['me', 'Medium'], ['lo', 'Low']], priName = k => PRI.find(x => x[0] === k)?.[1] || '';
const Rec = {
  when(at) { if (!at) fail('Enter the date and time.'); if (at.slice(0, 10) > today() || at > now()) fail('The date and time cannot be in the future.'); if (at < '2000') fail('Check the date.'); return at; },
  next(t) { const nos = { ...Cfg.rec.nos }, n = nos[t] = (nos[t] || 0) + 1; return { ref: `${KIND[t].p}-${Cfg.get('code')}-${String(n).padStart(4, '0')}`, op: ['setting', Store.all.setting[0], { nos }] }; },
  by: () => ({ by: Auth.name(), saved: now() }),
  add(t, o, extra = []) { const { ref, op } = Rec.next(t), r = {}; Store.write([[t, r, { ref, at: now(), ...Rec.by(), ...o }], op, ...extra], `${KIND[t].n} recorded`, `${ref}${o.loc ? ', ' + o.loc : ''}`); if (o.haz && t !== 'act') Brain.learn(t, r); return r; },
  set(t, r, ch, what, detail = '') { Store.write([[t, r, ch]], what, `${r.ref}${detail ? ': ' + detail : ''}`); if (ch.haz || ch.desc) Brain.reset(); return r; },
  need(o, L) { for (const [k, m] of L) if (!o[k]) fail(m); },
  incident(o) { Auth.need('report'); o.at = Rec.when(o.at); Rec.need(o, [['desc', 'Describe what happened.'], ['loc', 'Choose the location.'], ['out', 'Choose the worst outcome.'], ['haz', 'Choose the type of hazard.'], ['pot', 'Rate the risk: tap a square on the grid.']]); return Rec.add('inc', { ...o, dept: Cfg.dept(o.loc), status: 'open' }); },
  nearMiss(o) { Auth.need('report'); o.at = Rec.when(o.at); Rec.need(o, [['desc', 'Describe what happened.'], ['loc', 'Choose the location.'], ['haz', 'Choose the type of hazard.'], ['pot', 'Rate how bad it could have been: tap a square on the grid.']]); return Rec.withName(o, 'nm'); },
  observation(o) { Auth.need('report'); o.at = Rec.when(o.at); Rec.need(o, [['kind', 'Choose what you saw.'], ['desc', 'Describe what you saw.'], ['loc', 'Choose the location.'], ['haz', 'Choose the type of hazard.']]); if (o.kind !== 'good' && !o.pot) fail('Rate the risk: tap a square on the grid.'); if (o.kind === 'good') delete o.pot; return Rec.withName(o, 'obs', o.kind === 'good' || o.fixed ? 'closed' : 'open'); },
  withName(o, t, status = 'open') { const { hide, ...r } = o; Auth.anon = !!hide; try { return Rec.add(t, { ...r, dept: Cfg.dept(o.loc), status }); } finally { Auth.anon = false; } },
  person(r, i, o) { Auth.need('people'); Rec.need(o, [['name', 'Enter the person’s name.'], ['out', 'Choose the outcome.']]); const P = [...(r.people || [])]; if (i === null) P.push(o); else P[i] = o; Rec.set('inc', r, { people: P, out: P.reduce((a, p) => worst(a, p.out), r.out) }, 'Injured person recorded'); },
  told(r, k, o) { Auth.need('investigate'); Rec.need(o, [['who', 'Enter who was told.']]); const D = Inc.duties(r).find(d => d.k === k); Rec.set('inc', r, { told: { ...r.told, [k]: { at: o.at, who: o.who, by: Auth.user.name } } }, 'Reporting duty done', D?.t || k); },
  investigate(r, o) { Auth.need('investigate'); if (o.done) Rec.need(o, [['lead', 'Enter who led the investigation.'], ['cause', 'Enter the immediate cause.'], ['root', 'Enter the root cause.']]); Rec.set('inc', r, { inv: { ...o, at: r.inv?.at || now(), done: o.done ? { by: Auth.user.name, at: now() } : null }, status: r.status === 'closed' ? 'closed' : o.done ? 'acting' : 'inv' }, o.done ? 'Investigation completed' : 'Investigation saved'); },
  openActs: uid => Store.live('act').filter(a => a.src === uid && a.status !== 'closed'),
  canClose(t, r) { const n = Rec.openActs(r.uid).length; if (n) return `${n === 1 ? 'One action is' : `${n} actions are`} still open.`; if (t === 'inc') { if (Inc.needsInv(r) && !Inc.invDone(r)) return 'The investigation is not complete.'; const d = Inc.duties(r).filter(x => !x.done && x.k !== 'f13'); if (d.length) return `Not yet marked done: ${d[0].t.toLowerCase()}.`; } return ''; },
  close(t, r, note) { Auth.need('verify'); const w = Rec.canClose(t, r); if (w) fail(w); Rec.set(t, r, { status: 'closed', closed: { by: Auth.user.name, at: now(), note } }, `${KIND[t].n} closed`); },
  reopen(t, r) { Auth.need('verify'); Rec.set(t, r, { status: 'open', closed: null }, `${KIND[t].n} reopened`); },
  void(t, r, why) { Auth.need('void'); if (!why) fail('Give the reason.'); const L = Store.live('act').filter(a => a.src === r.uid && a.status !== 'closed'); Store.write([[t, r, { void: { by: Auth.user.name, at: now(), why } }], ...L.map(a => ['act', a, { void: { by: Auth.user.name, at: now(), why: `${r.ref} withdrawn` } }])], 'Record withdrawn', `${r.ref}: ${why}`); Brain.reset(); },
  // ---- actions ----
  due: p => addDays(today(), Cfg.rule(p)),
  action(o, a) {
    Auth.need('act'); Rec.need(o, [['title', 'Say what needs to be done.'], ['owner', 'Enter who will do it.'], ['pri', 'Choose the priority.'], ['due', 'Choose the due date.']]);
    if (!a) { if (o.due < today()) fail('The due date has passed.'); const s = o.src && Store.get(o.src); return Rec.add('act', { ...o, loc: o.loc || s?.loc, dept: Cfg.dept(o.loc || s?.loc), haz: o.haz || s?.haz, status: 'open', log: [] }); }
    const L = []; if (o.due !== a.due) { if (o.due > a.due && !o.why) fail('Give the reason for moving the due date.'); L.push(`Due date moved from ${a.due} to ${o.due}${o.why ? ': ' + o.why : ''}`); } if (o.owner !== a.owner) L.push(`Passed from ${a.owner} to ${o.owner}`); if (o.pri !== a.pri) L.push(`Priority changed from ${priName(a.pri).toLowerCase()} to ${priName(o.pri).toLowerCase()}`);
    const { why, ...ch } = o; Rec.set('act', a, { ...ch, first: a.first || (o.due !== a.due ? a.due : undefined), log: L.length ? [...(a.log || []), { at: now(), by: Auth.user.name, t: L.join('. ') }] : a.log }, 'Action changed', L.join('. ')); return a;
  },
  mine: a => !!Auth.user && !Auth.user.guest && (a.owner || '').toLowerCase() === Auth.user.name.toLowerCase(),
  step(a, to, note, photos) {
    const mayWork = Auth.can('act') || Rec.mine(a), log = t => [...(a.log || []), { at: now(), by: Auth.user.name, t, photos: photos?.length ? photos : undefined }];
    if (to === 'note') { if (!mayWork) Auth.need('act'); if (!note) fail('Write the update.'); return Rec.set('act', a, { status: a.status === 'open' ? 'doing' : a.status, log: log(note) }, 'Action updated'); }
    if (to === 'done') { if (!mayWork) Auth.need('act'); if (!note) fail('Say what was done.'); return Rec.set('act', a, { status: 'done', doneAt: now(), doneBy: Auth.user.name, log: log('Done: ' + note) }, 'Action marked done'); }
    Auth.need('verify');
    if (to === 'closed') { if (a.doneBy === Auth.user.name && Store.all.user.filter(u => u.active && ['hse', 'manager', 'admin'].includes(u.role)).length > 1) fail('Someone other than the person who did the work must check it.'); return Rec.set('act', a, { status: 'closed', closed: { by: Auth.user.name, at: now(), note }, log: log('Checked and closed' + (note ? ': ' + note : '')) }, 'Action checked and closed'); }
    if (to === 'back') { if (!note) fail('Say what is still needed.'); return Rec.set('act', a, { status: 'doing', doneAt: null, doneBy: null, closed: null, log: log('Sent back: ' + note) }, 'Action sent back'); }
  },
  late: a => a.status !== 'closed' && a.status !== 'done' && a.due < today(),
  // ---- risk assessments ----
  assess(o, r) { Auth.need('assess'); Rec.need(o, [['title', 'Enter the task or activity.'], ['loc', 'Choose the location.'], ['review', 'Choose the review date.']]); if (!r) return Rec.add('ra', { ...o, dept: Cfg.dept(o.loc), at: now(), status: 'draft', rows: [] }); Rec.set('ra', r, { ...o, dept: Cfg.dept(o.loc), ...Rec.unapprove(r) }, 'Risk assessment changed'); return r; },
  unapprove: r => r.status === 'draft' ? {} : { status: 'draft', appr: null, rev: (r.rev || 1) + 1 },
  row(r, i, o) { Auth.need('assess'); Rec.need(o, [['step', 'Enter the step or activity.'], ['hazard', 'Describe the hazard.'], ['haz', 'Choose the type of hazard.'], ['r0', 'Rate the risk before controls.'], ['ctl', 'List the controls.'], ['r1', 'Rate the risk with the controls in place.']]); if (Risk.score(o.r1) > Risk.score(o.r0)) fail('The risk with controls cannot be higher than without them.'); const L = [...(r.rows || [])]; if (i === null) L.push(o); else L[i] = o; Rec.set('ra', r, { rows: L, ...Rec.unapprove(r) }, 'Risk assessment changed'); },
  rowDel(r, i) { Auth.need('assess'); Rec.set('ra', r, { rows: r.rows.filter((_, j) => j !== i), ...Rec.unapprove(r) }, 'Risk assessment changed'); },
  raTop: r => (r.rows || []).reduce((a, x) => Math.max(a, Risk.score(x.r1)), 0),
  submit(r) { if (!r.rows?.length) fail('Add at least one hazard first.'); if (Risk.band(Rec.raTop(r)) === 'x') fail('A hazard still has an extreme risk with its controls. The work must not go ahead. Add stronger controls first.'); Rec.set('ra', r, { status: 'wait' }, 'Risk assessment sent for approval'); },
  approve(r) { Auth.need('approve'); const b = Risk.band(Rec.raTop(r)); if (b === 'x') fail('An extreme risk remains, so this cannot be approved.'); if (b === 'h' && !Auth.can('approveHigh')) fail('A high risk remains. Only a manager can approve this.'); Rec.set('ra', r, { status: 'ok', appr: { by: Auth.user.name, title: Auth.user.title, at: now() } }, 'Risk assessment approved'); },
  // ---- inspections: the same rules as SafeCheck ----
  checks: () => [...CHECKS, ...Store.all.chk.filter(c => !c.void)].map(c => ({ kind: 'area', ...c })), check: k => Rec.checks().find(c => c.k === k),
  judge(kind, qs, ans) { const no = qs.map((q, i) => [q, i]).filter(([, i]) => ans[i]?.a === 'n'), crit = no.filter(([q]) => q[0] === '*').length; const res = kind === 'visitor' ? (crit ? 'deny' : 'allow') : crit ? 'nogo' : no.length ? 'attn' : 'fit'; return { res, no: no.map(x => x[1]), crit }; },
  inspect(o) {
    Auth.need('inspect'); const c = Rec.check(o.chk); if (!c) fail('Choose a checklist.'); o.at = Rec.when(o.at); if (!o.loc) fail('Choose the location.'); if (c.kind !== 'area' && !o.asset) fail(c.kind === 'visitor' ? 'Enter the vehicle registration.' : 'Enter the machine or vehicle number.');
    const miss = c.q.findIndex((_, i) => !o.ans[i]?.a); if (miss >= 0) fail(`Item ${miss + 1} has no answer: ${c.q[miss].replace('*', '')}`); const nc = c.q.findIndex((q, i) => o.ans[i].a === 'n' && !o.ans[i].c); if (nc >= 0) fail(`Item ${nc + 1} failed. Say what is wrong: ${c.q[nc].replace('*', '')}`);
    const j = Rec.judge(c.kind, c.q, o.ans); return Rec.add('ins', { ...o, name: c.n, kind: c.kind, qs: c.q, res: j.res, bad: j.no.length, crit: j.crit, dept: Cfg.dept(o.loc), status: 'closed' });
  },
  RES: { fit: ['ok', 'Fit for use'], attn: ['warn', 'Needs attention'], nogo: ['urgent', 'No Go'], allow: ['ok', 'Entry approved'], deny: ['urgent', 'Entry denied'] },
  resName: r => r.kind === 'area' ? { fit: 'Satisfactory', attn: 'Needs attention', nogo: 'Stop and fix' }[r.res] : Rec.RES[r.res][1],
  hours(o) { Auth.need('hours'); Rec.need(o, [['m', 'Choose the month.'], ['co', 'Choose the company.']]); if (o.h === null || o.h === undefined) fail('Enter the hours worked.'); if (o.m > today().slice(0, 7)) fail('That month has not started.'); if (o.h > 5000000) fail('Check the hours. That is more than 5 million.'); const uid = `H-${o.m}-${o.co}`, r = Store.get(uid) || {}; Store.write([['hrs', r, { uid, m: o.m, co: o.co, h: o.h, ppl: o.ppl, ...Rec.by() }]], 'Hours recorded', `${o.m}, ${o.co}: ${o.h}`); }
};

// ---- questions across the site ----
const Q = {
  all: (from, to, f = {}, T = ['inc', 'nm', 'obs']) => T.flatMap(t => Store.live(t).filter(r => r.at.slice(0, 10) >= from && r.at.slice(0, 10) <= to && (!f.loc || r.loc === f.loc) && (!f.co || r.co === f.co)).map(r => ({ t, r }))),
  sorted: a => a.sort((x, y) => x.r.at < y.r.at ? 1 : x.r.at > y.r.at ? -1 : y.r.id - x.r.id),
  ltis: () => Store.live('inc').filter(r => Inc.injuries(r).some(x => x === 'lti' || x === 'fat')),
  board() { const L = Q.ltis().map(r => r.at.slice(0, 10)); if (Cfg.rec.lti) L.push(Cfg.rec.lti); const last = L.sort().pop(); return last ? { n: Math.max(0, daysBetween(last, today())), from: last, lti: true } : { n: Math.max(0, daysBetween(Cfg.rec.start || today(), today())), from: Cfg.rec.start || today(), lti: false }; },
  // Frequency rates for the 12 months ending with month m. Months without hours are left out of both sides, and counted so the reader is told.
  rate(m, kinds, co) {
    const M = Array.from({ length: 12 }, (_, i) => addMonths(m + '-01', i - 11).slice(0, 7)); let h = 0, n = 0, gaps = 0;
    for (const x of M) { const H = Store.live('hrs').filter(r => r.m === x && (!co || r.co === co)).reduce((s, r) => s + r.h, 0); if (!H) { gaps++; continue; } h += H; n += Store.live('inc').filter(r => r.at.slice(0, 7) === x && (!co || r.co === co)).flatMap(Inc.injuries).filter(k => kinds.includes(k)).length; }
    return { v: h ? n / h * 1e6 : null, h, n, gaps };
  },
  trifr: (m, co) => Q.rate(m, RECORDABLE, co), ltifr: (m, co) => Q.rate(m, ['fat', 'lti'], co),
  months: n => Array.from({ length: n }, (_, i) => addMonths(today().slice(0, 7) + '-01', i - n + 1).slice(0, 7)),
  duties: () => Store.live('inc').filter(r => r.status !== 'closed').flatMap(r => Inc.duties(r).filter(d => !d.done && d.by).map(d => ({ r, d }))).sort((a, b) => a.d.by < b.d.by ? -1 : 1),
  // latest inspection of a machine was a No Go
  grounded() { const m = new Map(); for (const r of Store.live('ins')) if (r.kind === 'machine' && r.asset) { const k = r.asset.toLowerCase().replace(/[^a-z0-9]/g, ''), x = m.get(k); if (!x || r.at > x.at || (r.at === x.at && r.id > x.id)) m.set(k, r); } return [...m.values()].filter(r => r.res === 'nogo').sort((a, b) => a.at < b.at ? 1 : -1); },
  raDue: () => Store.live('ra').filter(r => r.status === 'ok' && r.review <= addDays(today(), 14)).sort((a, b) => a.review < b.review ? -1 : 1),
  acts: f => Store.live('act').filter(f).sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.id - b.id)
};
