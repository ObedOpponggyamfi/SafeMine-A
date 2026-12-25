'use strict';
/* Charts drawn as SVG. Tap or drag on a chart to read any month. */
const Chart = {
  defs: {}, n: 0, W: 340,
  wrap(svg, H, pts, label) { const id = 'c' + ++Chart.n; Chart.defs[id] = pts; return `<div class="chart" data-c="${id}"><svg class="ch" viewBox="0 0 340 ${H}" role="img" aria-label="${label}">${svg}<line class="hair" y1="6" y2="${H - 24}" stroke="#14212E" stroke-width="1" stroke-dasharray="3 3" visibility="hidden"/></svg><div class="cap" style="font-size:15px;min-height:22px;color:var(--soft)">${pts[pts.length - 1].tip}</div></div>`; },
  grid(top, y, L, fmt) { const raw = top / 4, mag = 10 ** Math.floor(Math.log10(raw || 1)), st = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || 1; let g = ''; for (let v = 0; v <= top + 1e-9; v += st) if (fmt(v) !== null) g += `<line x1="${L}" x2="340" y1="${y(v)}" y2="${y(v)}" stroke="${v ? '#E3E8EF' : '#8E9CAC'}"/><text x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`; return g; },
  legend: S => `<div class="leg">${S.map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('')}</div>`,
  // pts: { k: label, v: [one value for each series], tip }
  stack({ pts, series, label }) {
    const H = 184, L = 26, tot = p => p.v.reduce((a, b) => a + b, 0), top = Math.max(4, ...pts.map(tot)), y = v => 10 + (1 - v / top) * (H - 34), bw = (340 - L) / pts.length, w = Math.min(24, bw - 5);
    return (series.length > 1 ? Chart.legend(series) : '') + Chart.wrap(Chart.grid(top, y, L, v => Number.isInteger(v) ? v : null) + pts.map((p, i) => { p.px = L + bw * (i + .5); let b = 0, s = ''; const last = p.v.reduce((a, v, j) => v ? j : a, -1); p.v.forEach((v, j) => { if (!v) return; const y0 = y(b), y1 = y(b + v), gap = b ? 2 : 0, h = Math.max(1, y0 - y1 - gap), r = j === last ? Math.min(4, h) : 0, x = p.px - w / 2; s += `<path d="M${x} ${y0 - gap}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}z" fill="${series[j][1]}"/>`; b += v; }); return s + (pts.length <= 7 || i % 2 === (pts.length - 1) % 2 ? `<text x="${p.px}" y="${H - 7}" text-anchor="middle">${p.k}</text>` : ''); }).join(''), H, pts, label);
  },
  // pts: { k, v: [one value or null for each series], tip }
  lines({ pts, series, label }) {
    const H = 184, L = 30, top = Math.max(1, ...pts.flatMap(p => p.v.filter(x => x !== null))) * 1.08, y = v => 10 + (1 - v / top) * (H - 34), step = (340 - L - 16) / Math.max(1, pts.length - 1); pts.forEach((p, i) => p.px = L + 8 + step * i);
    return Chart.legend(series) + Chart.wrap(Chart.grid(top, y, L, v => top < 4 ? v.toFixed(1) : String(Math.round(v * 10) / 10)) + series.map(([, c], j) => { const P = pts.filter(p => p.v[j] !== null); return `<polyline points="${P.map(p => `${p.px.toFixed(1)},${y(p.v[j]).toFixed(1)}`).join(' ')}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>` + P.map(p => `<circle cx="${p.px}" cy="${y(p.v[j])}" r="4" fill="${c}" stroke="#fff" stroke-width="2"/>`).join(''); }).join('') + pts.map((p, i) => i % 2 === (pts.length - 1) % 2 ? `<text x="${p.px}" y="${H - 7}" text-anchor="middle">${p.k}</text>` : '').join(''), H, pts, label);
  }
};
const chartPoint = e => {
  const c = e.target.closest?.('.chart'); if (!c || (e.type === 'pointermove' && !e.buttons && e.pointerType !== 'mouse')) return; const pts = Chart.defs[c.dataset.c]; if (!pts) return; const s = c.querySelector('svg'), b = s.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 340;
  const p = pts.reduce((a, q) => Math.abs(q.px - x) < Math.abs(a.px - x) ? q : a), l = c.querySelector('.hair'); l.setAttribute('x1', p.px); l.setAttribute('x2', p.px); l.setAttribute('visibility', 'visible'); c.querySelector('.cap').innerHTML = p.tip;
};
document.addEventListener('pointerdown', chartPoint); document.addEventListener('pointermove', chartPoint);
