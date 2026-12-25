// Stand-in for the Android side: same calls and same text formats, kept in localStorage-free memory so a "restart" can be simulated.
window.mkNative = () => { const D = window.__D = window.__D || { rows: new Map(), next: 1, copies: {} }, O = window.__out = { files: [], sms: [], dial: [], secure: [] }; const w = f => { try { return f(); } catch (e) { return JSON.stringify({ error: e.message }); } };
  const put = a => { const ids = []; for (const [t, id, d] of a) { JSON.parse(d); const i = id || D.next++; D.next = Math.max(D.next, i + 1); D.rows.set(i, [t, d]); ids.push(i); } return ids; };
  return { open: () => '{}', reset: () => { D.rows.clear(); return '{}'; },
    load: (t, after, lim, desc) => w(() => { let k = [...D.rows.entries()].filter(([i, r]) => r[0] === t && i > after).sort((a, b) => desc ? b[0] - a[0] : a[0] - b[0]).slice(0, lim); return `{"rows":[${k.map(([i, r]) => `[${i},${r[1]}]`).join(',')}]}`; }),
    put: s => w(() => JSON.stringify({ ids: put(JSON.parse(s)) })), replaceRecords: (s, keep) => w(() => { const a = JSON.parse(s); for (const [k, r] of [...D.rows]) if (!keep || r[0] !== 'photo') D.rows.delete(k); put(a); return '{}'; }), remove: s => w(() => { for (const [, id] of JSON.parse(s)) D.rows.delete(id); return '{}'; }),
    copies: () => JSON.stringify(Object.keys(D.copies).sort().reverse()), copyWrite: (n, t) => { D.copies[n] = t; return '{}'; }, copyRead: n => JSON.stringify({ text: D.copies[n] }),
    secure: b => O.secure.push(b), saveFile: (n, b) => { O.files.push([n, b]); setTimeout(() => App.onSaved(true), 10); }, shareFile: (n, b) => { O.files.push([n, b]); return '{}'; }, shareText: t => { O.sms.push(t); return '{}'; } }; };
window.Native = mkNative();
