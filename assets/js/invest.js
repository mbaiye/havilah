/**
 * Havilah — Surulere mixed-use building: drawn elevation + lease calculator.
 * Everything is derived from _data/investment.json (editable in the admin).
 * investment.json "prices": one string per lease term (16 / 18 / 20 yrs),
 * each "outright / 6-payment / 12-payment" as on the official flyers.
 */
const HavilahInvest = (() => {
  const esc = (v) => window.esc ? window.esc(v) : String(v ?? '');
  const parseM = (s) => { const n = parseFloat(String(s).replace(/[^\d.]/g, '')); return isNaN(n) ? 0 : n * 1e6; };
  const range = (s) => { const p = String(s || '').split(/[–-]/).map(parseM).filter(Boolean); return p.length ? [p[0], p[p.length - 1]] : [0, 0]; };
  const fmtM = (n) => { if (!n) return '—'; const m = n / 1e6; return '₦' + (m >= 100 ? Math.round(m) : +m.toFixed(m % 1 ? 1 : 0)) + 'm'; };
  const short = (name) => String(name || '').replace(/\s*\(.*?\)\s*/g, '').trim();
  const isCommercial = (name) => /warehouse|shop|store|office/i.test(name);
  const terms = (data) => {
    const t = (data.tiers || []).map(x => ({ years: parseInt(x.label, 10), roi: x.roi })).filter(x => x.years);
    return t.length ? t : [{ years: 16, roi: 100 }, { years: 18, roi: 120 }, { years: 20, roi: 150 }];
  };
  const plans = [
    { key: 'outright', label: 'Outright', note: '1–3 months' },
    { key: 'six', label: '6 payments', note: '1–6 months' },
    { key: 'twelve', label: '12 payments', note: '1–12 months' }
  ];
  const price = (space, termIdx, planIdx) => {
    const row = (space.prices || [])[termIdx] || '';
    return parseM(row.split('/')[planIdx] || row.split('/')[0]);
  };

  // Stack units into floors: commercial on the ground, flats above (max 4 a floor, spread evenly).
  function layout(spaces) {
    const com = [], res = [];
    spaces.forEach((s, i) => { for (let u = 0; u < (s.units || 1); u++) (isCommercial(s.name) ? com : res).push(i); });
    const chunk = (arr, max) => {
      if (!arr.length) return [];
      const n = Math.ceil(arr.length / max), out = [];
      let k = 0;
      for (let f = 0; f < n; f++) { const size = Math.floor(arr.length / n) + (f < arr.length % n ? 1 : 0); out.push(arr.slice(k, k + size)); k += size; }
      return out;
    };
    const ground = chunk(com, 4).map(f => ({ ground: true, units: f }));
    const upper = chunk(res, 4).map(f => ({ ground: false, units: f }));
    return [...upper.reverse(), ...ground.reverse()];
  }

  function mountBuilding(el, spaces, opts = {}) {
    const floors = layout(spaces);
    const total = floors.reduce((a, f) => a + f.units.length, 0);
    el.innerHTML = `
      <div class="elev-wrap">
        <div class="elev-dim" aria-hidden="true"><span>${floors.length} floors · ${total} units</span></div>
        <div class="elev" role="group" aria-label="Building elevation: choose a unit type">
          ${floors.map(f => `<div class="elev-floor${f.ground ? ' ground' : ''}" style="--c:${f.units.length}">
            ${f.units.map(i => `<button type="button" class="elev-unit" data-i="${i}" aria-label="${esc(spaces[i].name)}">${esc(short(spaces[i].name))}</button>`).join('')}
          </div>`).join('')}
        </div>
        <div class="elev-ground" aria-hidden="true"></div>
      </div>
      <p class="elev-cap"><span>Ijesha Road, Surulere, Lagos</span><span>Indicative stacking, not to scale</span></p>`;
    const btns = [...el.querySelectorAll('.elev-unit')];
    const select = (i) => { btns.forEach(b => { const on = +b.dataset.i === i; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); };
    btns.forEach(b => b.addEventListener('click', () => { const i = +b.dataset.i; select(i); opts.onSelect?.(i); }));
    select(opts.selected ?? 0);
    return { select };
  }

  function seg(el, items, cur, onPick) {
    el.style.setProperty('--n', items.length);
    el.innerHTML = items.map((it, i) => `<button type="button" role="radio" aria-checked="${i === cur}" data-i="${i}">${esc(it.label)}${it.note ? `<small>${esc(it.note)}</small>` : ''}</button>`).join('');
    const set = (i) => el.querySelectorAll('button').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.i === i)));
    el.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { set(+b.dataset.i); onPick(+b.dataset.i); }));
    return { set };
  }

  function mountCalculator(root, data, buildingEl) {
    const spaces = data.spaces || [];
    if (!spaces.length) return;
    const T = terms(data);
    const st = { s: 0, t: Math.min(1, T.length - 1), p: 0, u: 1 };
    const $ = (id) => root.querySelector('#' + id);
    const building = mountBuilding(buildingEl, spaces, { onSelect: (i) => { st.s = i; spaceSeg.set(i); st.u = 1; calc(); } });
    const spaceSeg = seg($('calc-space'), spaces.map(s => ({ label: short(s.name) })), st.s, (i) => { st.s = i; building.select(i); st.u = 1; calc(); });
    $('calc-space').style.setProperty('--n', Math.min(spaces.length, 4));
    seg($('calc-term'), T.map(t => ({ label: `${t.years} years`, note: t.roi ? `over ${t.roi}% return` : '' })), st.t, (i) => { st.t = i; calc(); });
    seg($('calc-plan'), plans, st.p, (i) => { st.p = i; calc(); });
    $('calc-minus').addEventListener('click', () => { st.u = Math.max(1, st.u - 1); calc(); });
    $('calc-plus').addEventListener('click', () => { st.u = Math.min(spaces[st.s].units || 1, st.u + 1); calc(); });

    function calc() {
      const sp = spaces[st.s], yrs = T[st.t].years, max = sp.units || 1;
      st.u = Math.min(st.u, max);
      const pr = price(sp, st.t, st.p) * st.u;
      const [lo, hi] = range(sp.rent);
      const mid = (lo + hi) / 2 * st.u;
      const totalRent = mid * yrs;
      $('calc-units').textContent = st.u;
      $('calc-avail').textContent = `${max} available`;
      $('out-price').textContent = fmtM(pr);
      $('out-price-sub').textContent = `${plans[st.p].label}, ${yrs}-year lease`;
      $('out-rent').textContent = lo === hi ? fmtM(lo * st.u) : `${fmtM(lo * st.u)}–${fmtM(hi * st.u).replace('₦', '')}`;
      $('out-total').textContent = fmtM(totalRent);
      $('out-total-sub').textContent = `Midpoint rent × ${yrs} years`;
      $('out-multiple').textContent = pr ? Math.round(totalRent / pr * 100) + '%' : '—';
      root.dataset.space = sp.name;
      root.dataset.term = `${yrs} Years`;
    }
    calc();
  }

  return { parseM, range, fmtM, short, price, terms, plans, mountBuilding, mountCalculator };
})();
window.HavilahInvest = HavilahInvest;
