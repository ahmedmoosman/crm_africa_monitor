/* Africa Critical Minerals Policy Monitor
   Renders every view from window.DATA (written by scripts/04_build_site.py).
   Each page holds only some of the containers; a view runs only when its container exists. */
(function () {
  "use strict";
  const DATA = window.DATA;
  if (!DATA) return;

  /* ---------- data and vocabulary ---------- */
  const M = DATA.measures;
  const V = DATA.vocab;
  let leversDraw = null, leversW = 0, leversPlayed = false, leversIO = null;           // the lever ribbons are drawn at their card's width, so they are redrawn when that changes
  if (window.ResizeObserver && document.getElementById("levers")) new ResizeObserver(en => { const w = Math.round(en[0].contentRect.width);
    if (leversDraw && leversW && Math.abs(w - leversW) > 8) { leversW = w; leversDraw(); } else if (!leversW) leversW = w; }).observe(document.getElementById("levers"));
  const NAMES = DATA.countries;                 // countries with at least one measure
  const ALL_NAMES = DATA.all_countries;         // every monitored country
  const CODES = Object.keys(NAMES);
  const SECTORS = V.sectors;
  const MIN = V.minerals;
  const AREAS = V.areas.map(a => a.name);
  const STAGES = V.stages.map(s => s.name);
  const STEP = Object.fromEntries(V.stages.map(s => [s.name, s.step]));
  const COOP = (V.cooperation || []).map(c => c.name);
  const CHAINS = (V.chains || []).map(c => c.name);
  const WEIGHTS = (V.weights || []).map(w => w.name);
  const DESC = {};
  [...V.areas, ...V.instruments, ...V.stages, ...(V.cooperation || []), ...(V.chains || []), ...(V.weights || [])].forEach(x => { DESC[x.name] = x.desc; });

  /* ---------- helpers ---------- */
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pct = (n, d) => (d ? Math.round(n / d * 100) : 0);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const fmtDate = iso => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const fmtShare = s => s.toFixed(1) + "%";
  const sym = x => (MIN[x] || { sym: "" }).sym;

  /** A native select is as wide as its longest option: size an inline one to the chosen option. */
  /** Map labels, in degrees [longitude, latitude]. "in": name and count sit on the country. Otherwise the label sits
   *  in the sea at "at", with a line to "to" on the country; "a" is how the text is anchored. */
  const MAPLAB = {
    ML: { in: [-3, 18.6] }, NE: { in: [9.5, 17.8] }, NG: { in: [8, 10.2] }, CD: { in: [23.2, -1.6] }, AO: { in: [17.6, -11.6] },
    ZM: { in: [26.2, -14.6] }, NA: { in: [16.3, -20.0] }, BW: { in: [24.5, -22.5] }, ZA: { in: [22.4, -28.9], strong: 1 }, TZ: { in: [34.6, -5.6] },
    MA: { at: [-11.5, 33.4], to: [-7.6, 31.8], a: "end" }, GN: { at: [-18.2, 9.2], to: [-12.2, 10.4], a: "end" },
    CI: { at: [-5.2, 1.2], to: [-5.6, 6.2], a: "end" }, GH: { at: [-3.4, -3], to: [-1.2, 6], a: "start" },
    GA: { at: [7.4, -6.6], to: [10.6, -1.6], a: "end" }, RW: { at: [43, -1.4], to: [30.2, -2], a: "start" },
    MW: { at: [43, -6.4], to: [34.4, -11.6], a: "start" }, MG: { at: [51.5, -12.4], to: [48.6, -15.4], a: "end", up: 1 },
    MZ: { at: [37.2, -27.2], to: [34.4, -23.2], a: "start" }, ZW: { at: [35.4, -31.6], to: [30.6, -20.4], a: "start" } };
  /** Colour steps for the map: three upper limits, chosen so the largest count lands in the top step. */
  const mapSteps = max => [[10, 30, 75], [5, 15, 40], [3, 8, 20], [2, 5, 10], [1, 2, 4]].find(s => s[2] < max) || [1, 2, 4];
  const SHORT = { "Côte d'Ivoire": "Côte d’Ivoire" };

  function fitSelect(el) {
    const probe = document.createElement("span");
    probe.className = "probe"; probe.textContent = el.selectedOptions[0].textContent;
    el.parentNode.appendChild(probe); el.style.width = probe.offsetWidth + 48 + "px"; probe.remove();
  }

  /** Count rows by key; f may return one key or a list. Returns [[key, n], ...] sorted by n. */
  function count(rows, f) {
    const c = {};
    rows.forEach(m => [].concat(f(m)).forEach(k => { if (k) c[k] = (c[k] || 0) + 1; }));
    return Object.entries(c).sort((a, b) => b[1] - a[1]);
  }
  const sourcesOf = rows => new Set(rows.flatMap(m => m.articles.map(a => a.id))).size;
  const partnersOf = m => (m.partner ? m.partner.split(/\s*[;,]\s*/).map(p => (/democratic republic of (the )?congo/i.test(p) ? "DRC" : p)) : []);
  const feeds = (m, sector) => m.minerals.some(x => (MIN[x] || { uses: [] }).uses.includes(sector));
  const ofCountry = c => M.filter(m => m.country === c);
  const byMeasures = [...CODES].sort((a, b) => ofCountry(b).length - ofCountry(a).length);
  const minerals = count(M, m => m.minerals).map(r => r[0]);
  const sourceType = m => (!m.official ? "Press only" : m.articles.every(a => a.kind === "official") ? "Official source only" : "Press and official source");

  /** Link to the measures page with the given filters. */
  function link(filters) {
    const p = Object.entries({ year: state.year, mineral: $("hMineral") ? state.mineral : "", ...filters }).filter(([, v]) => v !== "" && v != null && v !== -1);
    return "measures.html" + (p.length ? "?" + new URLSearchParams(Object.fromEntries(p)) : "");
  }

  /* ---------- state ---------- */
  const qs = new URLSearchParams(location.search);
  const store = (key, v) => { try { v ? sessionStorage.setItem(key, v) : sessionStorage.removeItem(key); } catch (e) { /* private mode */ } };
  const stored = key => { try { return sessionStorage.getItem(key) || ""; } catch (e) { return ""; } };
  const remember = c => store("acm-country", c);
  const remembered = stored("acm-country");
  const YEARS = DATA.stats.years.map(String);
  const state = {
    // a country chosen on one page carries to the next, unless the link already names its own filters
    country: qs.get("country") || (qs.toString() ? "" : remembered),
    year: qs.get("year") || (qs.toString() ? "" : stored("acm-year")),
    mineral: qs.get("mineral") || "",
    sector: qs.has("industry") ? +qs.get("industry") : -1,
    area: qs.get("area") || "",
    instrument: qs.get("instrument") || "",
    stage: qs.get("stage") || "",
    cooperation: qs.get("cooperation") || "",
    chain: qs.get("chain") || "",
    weight: qs.get("weight") || "",
    source: qs.get("source") || "",
    q: qs.get("q") || "",
    sort: "articles",
    shown: 30,
  };
  if (!NAMES[state.country]) state.country = "";
  if (!YEARS.includes(state.year)) state.year = "";
  /** A measure belongs to every year in which a source reported it. */
  const inYear = m => !state.year || m.years.includes(+state.year);
  const yearOptions = () => [["", YEARS.length > 1 ? `${YEARS[0]}–${YEARS[YEARS.length - 1]}` : "All"], ...YEARS.map(y => [y, y])]
    .map(([v, l]) => `<option value="${v}"${state.year === v ? " selected" : ""}>${l}</option>`).join("");

  /* ---------- shared pieces ---------- */
  /** Horizontal bars. items: [[label, n], ...]; hrefOf(label) makes a row a link to its measures. */
  function bars(items, total, hrefOf, max) {
    const top = max || Math.max(1, ...items.map(i => i[1]));
    return items.map(([k, n]) => {
      const tag = hrefOf ? "a" : "div";
      const tip = `${k}: ${plural(n, "measure")} (${pct(n, total)}%)${DESC[k] ? ". " + DESC[k] : ""}`;
      return `<${tag} class="bar"${hrefOf ? ` href="${esc(hrefOf(k))}"` : ""} data-tip="${esc(tip)}">
        <span class="bar-l">${esc(k)}</span><span class="bar-t"><i style="width:${n / top * 100}%"></i></span><em>${n}</em></${tag}>`;
    }).join("") || '<p class="meta">None reported.</p>';
  }

  /** Stage marker: three pips for the policy cycle, or a plain label for ended and unclear measures. */
  function stageMark(name) {
    const step = STEP[name];
    const pips = step ? `<span class="pips" aria-hidden="true">${[1, 2, 3].map(i => `<i${i <= step ? ' class="on"' : ""}></i>`).join("")}</span>` : "";
    const cls = step ? "" : step === 0 ? " ended" : " unknown";
    return `<span class="stage${cls}" data-tip="${esc(name + ": " + DESC[name])}">${pips}${esc(name)}</span>`;
  }

  /** Market weight of an export control: the band, and the country's share of world mine production. */
  function weightText(w) {
    if (!w) return "";
    if (w.band === "Not rated") return w.band;
    return w.share > 0 ? `${w.band} · ${w.share}% of world ${String(w.mineral).toLowerCase()} mined` : `${w.band} · not listed separately by the USGS`;
  }

  function card(m) {
    const w = m.weight;
    const facts = [["Level", m.level], ["Bodies", m.bodies], ["Cooperation", m.cooperation], ["Value chain", CHAINS.includes(m.chain) ? m.chain : ""], ["Market weight", weightText(w)], ["Foreign partner", partnersOf(m).join(", ")], ["Value as reported", m.value], ["Goals", (m.goals || []).join(", ")]]
      .filter(f => f[1]).map(f => `<div><dt>${f[0]}</dt><dd>${esc(f[1])}</dd></div>`).join("");
    // a much-reported measure cites dozens of sources: the first five and any official one show, the rest fold away
    const fold = m.articles.length > 6, hide = (a, i) => fold && i >= 5 && a.kind !== "official", folded = m.articles.filter(hide).length;
    const srcs = m.articles.map((a, i) => `<li${hide(a, i) ? ' class="xs"' : ""}><a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.title)}</a>
        <span class="meta">${a.kind === "official" ? '<b class="offtag">Official</b> ' : ""}${esc(a.outlet)} · ${fmtDate(a.date)}</span>
        ${a.quote ? `<blockquote>${esc(a.quote)}</blockquote>` : ""}</li>`).join("");
    return `<article class="m" id="${m.id}" tabindex="0" role="button" aria-expanded="false">
      <div class="m-top"><span class="m-ctry">${esc(NAMES[m.country])}</span><span class="m-area">${esc(m.area)} · ${esc(m.instrument)}</span>
        ${m.official ? '<span class="official" data-tip="At least one source is a government or state-company publication">✓ Official source</span>' : ""}</div>
      <h3>${esc(m.title)}</h3>
      <div class="m-tags">${stageMark(m.status)}${w && (w.band === "Dominant supplier" || w.band === "Large supplier") ? `<span class="tag weight w${WEIGHTS.indexOf(w.band)}" data-tip="${esc(`${w.share}% of world ${w.mineral.toLowerCase()} mined. ${DESC[w.band] || ""}`)}">${esc(w.band)}</span>` : ""}${m.minerals.map(x => `<span class="tag"><b>${sym(x)}</b>${esc(x)}</span>`).join("")}</div>
      <div class="m-foot">${plural(m.articles.length, "source")} · first reported ${fmtDate(m.first_reported)}</div>
      <div class="detail"><p>${esc(m.summary)}</p><dl class="facts">${facts}</dl><h4>Sources</h4><ul class="srcs">${srcs}</ul>${folded ? `<button type="button" class="textbtn allsrc" aria-expanded="false" data-label="Show all ${m.articles.length} sources">Show all ${m.articles.length} sources</button>` : ""}
        <p class="m-link"><span>Measure ${m.id}</span><button type="button" class="textbtn copylink">Copy link to this measure</button></p></div>
    </article>`;
  }

  // every measure has its own address, measures.html#M152; the number stays the same between updates
  const measureUrl = id => { const u = new URL("measures.html", location.href); u.search = ""; u.hash = id; return u.href; };
  function copyText(text) {
    const old = () => new Promise((ok, fail) => {
      const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select();
      let done = false; try { done = document.execCommand("copy"); } catch (e) { done = false; }
      t.remove(); done ? ok() : fail();
    });
    return navigator.clipboard && window.isSecureContext ? navigator.clipboard.writeText(text).catch(old) : old();
  }
  function wireCards(root, onToggle) {
    root.querySelectorAll(".m").forEach(c => {
      const toggle = () => { const open = c.classList.toggle("open"); c.setAttribute("aria-expanded", String(open)); if (onToggle) onToggle(c.id, open); };
      const b = c.querySelector(".copylink");
      if (b) b.onclick = e => { e.stopPropagation();
        copyText(measureUrl(c.id)).then(() => { b.textContent = "Link copied"; setTimeout(() => { b.textContent = "Copy link to this measure"; }, 2000); },
          () => { b.textContent = measureUrl(c.id); }); };
      const s = c.querySelector(".allsrc");
      if (s) s.onclick = e => { e.stopPropagation(); const all = c.querySelector(".srcs").classList.toggle("all");
        s.textContent = all ? "Show fewer sources" : s.dataset.label; s.setAttribute("aria-expanded", String(all)); };
      c.onclick = e => { if (!e.target.closest("a") && (!c.classList.contains("open") || e.target.closest("h3,.m-top"))) toggle(); };
      c.onkeydown = e => { if ((e.key === "Enter" || e.key === " ") && e.target === c) { e.preventDefault(); toggle(); } };
    });
  }

  function countrySelect() {
    document.querySelectorAll("[data-country-select]").forEach(box => {
      const options = [["", `All ${CODES.length} countries`], ...CODES.map(c => [c, NAMES[c]])]
        .map(([v, l]) => `<option value="${v}"${state.country === v ? " selected" : ""}>${esc(l)}</option>`).join("");
      box.innerHTML = `<label class="ctl"><span>Country</span><select data-k="country">${options}</select></label>
        <label class="ctl"><span>Reported in</span><select data-k="year">${yearOptions()}</select></label>`;
      box.querySelectorAll("select").forEach(sel => { sel.onchange = e => {
        state[sel.dataset.k] = e.target.value; remember(state.country); store("acm-year", state.year); render(); }; });
    });
  }

  /* ---------- overview and minerals pages ---------- */
  function render() {
    const P = M.filter(inYear);                                   // measures in the chosen period
    const onOverview = !!$("hMineral");
    const rows = P.filter(m => (!state.country || m.country === state.country) && (!onOverview || !state.mineral || m.minerals.includes(state.mineral)));
    const c = state.country;
    const inP = k => P.filter(m => m.country === k);
    countrySelect();

    if ($("kicker")) $("kicker").textContent = `${Object.keys(ALL_NAMES).length} African countries · ${YEARS.length > 1 ? YEARS[0] + "–" + YEARS[YEARS.length - 1] : YEARS[0]} · press and official sources`;

    if (onOverview) {
      // headline filters: selects that read as part of the sentence
      const fillSel = (id, opts, value) => { $(id).innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(l)}</option>`).join(""); };
      fillSel("hCountry", [["", "all countries"], ...CODES.map(k => [k, NAMES[k]])], c);
      fillSel("hMineral", [["", "all minerals"], ...minerals.map(x => [x, x === "Sector-wide" ? "the whole sector" : x.toLowerCase()])], state.mineral);
      $("hYear").innerHTML = yearOptions();
      [["hCountry", "country"], ["hMineral", "mineral"], ["hYear", "year"]].forEach(([id, k]) => {
        const el = $(id);
        if (id !== "hYear") fitSelect(el);
        el.onchange = () => { state[k] = el.value; remember(state.country); store("acm-year", state.year); render(); };
      });
      $("dataset").innerHTML = [[rows.length, "measures"], [sourcesOf(rows), "sources cited"],
        [new Set(rows.map(m => m.country)).size, c ? "country" : `of ${Object.keys(ALL_NAMES).length} countries`],
        [count(rows, m => m.minerals.filter(x => x !== "Sector-wide")).length, state.mineral ? "mineral" : `of ${Object.keys(MIN).filter(x => x !== "Sector-wide").length} minerals`]]
        .map(([n, l]) => `<div><b>${n.toLocaleString()}</b> ${l}</div>`).join("");
      if ($("datanote")) {
        const list = a => (a.length > 1 ? a.slice(0, -1).join(", ") + " or " + a[a.length - 1] : a[0]);
        const none = [...Object.keys(ALL_NAMES).filter(k => !M.some(m => m.country === k)).map(k => ALL_NAMES[k]),
          ...Object.keys(MIN).filter(x => x !== "Sector-wide" && !M.some(m => m.minerals.includes(x))).map(x => x.toLowerCase())];
        const top = Object.entries(rows.reduce((o, m) => { o[m.country] = (o[m.country] || 0) + 1; return o; }, {})).sort((x, y) => y[1] - x[1]).slice(0, 2);
        const single = rows.filter(m => m.articles.length === 1).length;
        $("datanote").innerHTML = !rows.length ? "" : `<b>Read with care.</b> ${!c && top.length === 2 ? `${pct(top[0][1] + top[1][1], rows.length)}% of these measures come from ${[0, 1].map(i => (top[i][0] === "CD" ? "the " : "") + esc(NAMES[top[i][0]])).join(" and ")}, the two countries read most closely. ` : ""}${pct(single, rows.length)}% rest on a single source. An AI model read the sources and classified each measure; every one links to the passages it rests on.${none.length ? ` No measure was found for ${esc(list(none))}.` : ""} <a href="methodology.html">How to read the numbers</a>${DATA.stats.built ? ` · Updated ${fmtDate(DATA.stats.built)}` : ""}`;
      }
      $("hSearch").onsubmit = e => { e.preventDefault(); location.href = link({ q: $("hq").value.trim(), country: c }); };
    }

    const view = $("heatView") ? (stored("acm-view") || "grid") : "grid";
    if ($("heatView")) $("heatView").querySelectorAll("button").forEach(b => {
      b.classList.toggle("on", b.dataset.v === view); b.setAttribute("aria-pressed", String(b.dataset.v === view));
      b.onclick = () => { store("acm-view", b.dataset.v); render(); };
    });
    if ($("heat") && view === "map") {
      // real map: followed countries shaded in four steps by number of measures, the rest of Africa pale
      const n = {}; let max = 1;
      P.filter(m => !onOverview || !state.mineral || m.minerals.includes(state.mineral))
        .forEach(m => { n[m.country] = (n[m.country] || 0) + 1; max = Math.max(max, n[m.country]); });
      const A = window.AFRICA, steps = mapSteps(max), bin = v => 1 + steps.filter(s => v > s).length, f1 = x => x.toFixed(1);
      const xy = ([lon, lat]) => [(lon - A.x0) * A.k, (A.y0 - lat) * A.k];
      const ours = Object.keys(MAPLAB).filter(k => ALL_NAMES[k] && A.paths[k]);
      const rest = Object.entries(A.paths).filter(([k]) => !ours.includes(k)).map(([, d]) => d).join("");
      const shapes = ours.map(k => { const v = n[k] || 0;
        return `<path class="mc ${v ? "b" + bin(v) : "none"}${c === k ? " on" : ""}" d="${A.paths[k]}" data-k="${k}" tabindex="0" role="button" aria-pressed="${c === k}"
          aria-label="${esc(ALL_NAMES[k])}: ${v ? plural(v, "measure") : "no measures found"}" data-tip="${esc(ALL_NAMES[k])}: ${v ? plural(v, "measure") : "no measures found"}"/>`; }).join("");
      const labels = ours.map(k => { const L = MAPLAB[k], v = n[k] || 0, nm = esc(SHORT[ALL_NAMES[k]] || ALL_NAMES[k]), num = v || "–";
        if (L.in) { const [x, y] = xy(L.in);
          return `<text class="ml in${v && bin(v) >= 3 ? " dark" : ""}${L.strong && v ? " strong" : ""}" data-k="${k}" x="${f1(x)}" y="${f1(y)}" text-anchor="middle"><tspan class="mn">${nm}</tspan><tspan class="mv" x="${f1(x)}" dy="11.5">${num}</tspan></text>`; }
        const [x, y] = xy(L.at), [tx, ty] = xy(L.to), sx = x + (L.a === "end" ? 3 : -3), sy = y + (L.up ? 3 : ty < y ? -9 : 3);
        return `<line class="mlead" x1="${f1(L.up || Math.abs(ty - y) > Math.abs(tx - x) ? x + (L.a === "end" ? -14 : 14) : sx)}" y1="${f1(L.up || Math.abs(ty - y) > Math.abs(tx - x) ? sy : y - 3.5)}" x2="${f1(tx)}" y2="${f1(ty)}"/><circle class="mdot" cx="${f1(tx)}" cy="${f1(ty)}" r="1.6"/>
          <text class="ml out" data-k="${k}" x="${f1(x)}" y="${f1(y)}" text-anchor="${L.a}"><tspan class="mn">${nm}</tspan> <tspan class="mv">${num}</tspan></text>`; }).join("");
      const what = onOverview && state.mineral ? (state.mineral === "Sector-wide" ? "sector-wide measures" : state.mineral.toLowerCase() + " measures") : "measures";
      // legend: the four shades as one joined strip, with the break numbers under the joins
      const ticks = [steps[0] === 1 ? "" : 1, ...steps, max > steps[2] ? max : steps[2] + "+"];
      const strip = `<span class="mstrip" role="img" aria-label="Four shades: 1 to ${steps[0]}, ${steps[0] + 1} to ${steps[1]}, ${steps[1] + 1} to ${steps[2]}, and more than ${steps[2]}">${[1, 2, 3, 4].map(i => `<i class="mb${i}"></i>`).join("")}${ticks.map((v, i) => `<b style="left:${i * 25}%">${v}</b>`).join("")}</span>`;
      $("heat").innerHTML = `<svg class="afmap" viewBox="0 0 ${A.w} ${A.h}" role="group" aria-label="Map of Africa: number of ${esc(what)} in each country followed">
          <defs><pattern id="mhatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" class="mh0"/><line x1="0" y1="0" x2="0" y2="5" class="mh1"/></pattern></defs>
          <path class="mrest" d="${rest}"/>${shapes}${labels}</svg>
        <div class="hlegend maplegend"><span class="mlt">${esc(what[0].toUpperCase() + what.slice(1))}</span>${strip}${ours.some(k => !n[k]) ? `<span><i class="lg none"></i>None found</span>` : ""}<span><i class="lg mrest"></i>Not followed</span></div>
        <p class="meta">${c ? `Showing ${esc(NAMES[c])}. Select it again to see all countries.` : "Select a country to see only its measures."}</p>`;
      $("heat").querySelectorAll("svg [data-k]").forEach(el => { const go = () => { state.country = c === el.dataset.k ? "" : el.dataset.k; remember(state.country); render(); };
        el.onclick = go; el.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }; });
    } else if ($("heat")) {
      // country by mineral; each country's leading mineral is picked out with a dark ring and keeps its strength colour
      const cols = [...minerals.filter(x => x !== "Sector-wide").slice(0, 8), "Sector-wide"], cell = {};
      let max = 1;
      P.forEach(m => m.minerals.forEach(x => { const k = m.country + "|" + x; cell[k] = (cell[k] || 0) + 1; max = Math.max(max, cell[k]); }));
      const head = cols.map(x => `<th class="${state.mineral === x && onOverview ? "on" : ""}" data-tip="${esc(x)}"><span class="hsym">${sym(x)}</span><span class="hname">${esc(x.replace(/ \(.*| &.*| group.*/, ""))}</span></th>`).join("");
      const body = byMeasures.map(k => {
        const best = Math.max(0, ...cols.slice(0, -1).map(x => cell[k + "|" + x] || 0));
        // pick out a leader only when one mineral, or two at most, is clearly ahead
        const lead = best >= 2 && cols.slice(0, -1).filter(x => (cell[k + "|" + x] || 0) === best).length <= 2;
        const tds = cols.map(x => {
          const v = cell[k + "|" + x] || 0;
          if (!v) return `<td><span class="hc none" data-tip="${esc(NAMES[k])} · ${esc(x)}: none"></span></td>`;
          const top = lead && v === best && x !== "Sector-wide";
          const strength = Math.round(22 + 78 * Math.sqrt(v / max));
          return `<td><a class="hc${top ? " top" : ""}" href="${link({ country: k, mineral: x })}" aria-label="${esc(NAMES[k])}, ${esc(x)}: ${plural(v, "measure")}"
            data-tip="${esc(NAMES[k])} · ${esc(x)}: ${plural(v, "measure")}${top ? " (its most targeted mineral)" : ""}"
            ${top ? "" : `style="background:color-mix(in srgb,var(--data) ${strength}%,var(--surface))"`}></a></td>`;
        }).join("");
        return `<tr class="${c === k ? "on" : c ? "dim" : ""}"><th class="r"><a href="${link({ country: k, mineral: "" })}">${esc(NAMES[k])}</a></th>${tds}</tr>`;
      }).join("");
      $("heat").innerHTML = `<table class="heat"><tr><th></th>${head}</tr>${body}</table>
        <div class="hlegend"><span><i class="lg top"></i>Each country's most targeted mineral</span><span><i class="lg none"></i>None</span>
          <span><i class="lg ramp"></i>fewer → more</span></div>
        <p class="meta">Counted from measures reported ${state.year ? "in " + state.year : YEARS.length > 1 ? "from " + YEARS[0] + " to " + YEARS[YEARS.length - 1] : "in " + YEARS[0]}. "Sector-wide" holds measures that apply to all mining. Point at a cell for its number; select it to read the measures.</p>`;
    }

    if ($("levers")) { const drawLevers = fit => {
      // a stacked area: one band per policy area, by the month each measure was first reported, the largest area on top
      // and the names at the right edge; pointing at a band lifts it out of the rest. One year alone is drawn as a split bar.
      const total = rows.length, yearOf = m => m.first_reported.slice(0, 4), THIN = 10;
      const totals = AREAS.map(a => rows.filter(m => m.area === a).length);
      const rank = AREAS.map((_, i) => i).sort((x, y) => totals[y] - totals[x]);          // overall order: the list underneath, and ties
      const allYears = state.year ? [] : [...new Set(DATA.stats.months.map(mo => mo.slice(0, 4)))];
      const per = Object.fromEntries(allYears.map(y => [y, rows.filter(m => yearOf(m) === y)]));
      const years = allYears.filter(y => per[y].length), n = years.length;
      const cnt = (i, y) => per[y].filter(m => m.area === AREAS[i]).length;
      const go = i => link({ area: AREAS[i], country: c });
      let chart = "", area = null, dropped = false, small = false, headIn = false;
      if (n > 1) {
        // drawn at the card's own width, so text keeps its size on a phone instead of shrinking with the picture
        const W = Math.max(280, ($("levers").clientWidth || 1000) - 42); small = W < 600;
        const pkey = mo => mo.slice(0, 7), MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], plab = p => `${MN[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}`;
        let periods = [...new Set(DATA.stats.months.map(pkey))];
        // an unfinished month would end every band in a cliff, so the month in progress is left out
        const built = DATA.stats.built || "";
        if (built && periods.length > 2 && pkey(built.slice(0, 7)) === periods[periods.length - 1] && +built.slice(8, 10) / 31 < .95) { periods = periods.slice(0, -1); dropped = true; }
        const N = periods.length, e = N - 1, at = Object.fromEntries(periods.map((p, q) => [p, q]));
        const series = rank.filter(i => totals[i]).map(i => ({ i, name: AREAS[i], v: new Array(N).fill(0) })), S = series.length, band = {};
        series.forEach((s, j) => { band[s.name] = j; });
        rows.forEach(m => { const q = at[pkey(m.first_reported.slice(0, 7))]; if (q !== undefined && band[m.area] !== undefined) series[band[m.area]].v[q]++; });
        // the bands follow a three-month average (a month counted twice, with the one before and the one after), so that
        // one busy month does not break the picture into spikes; the tooltips keep each month's own count
        const SM = 3, half = (SM - 1) / 2;
        series.forEach(s => { s.sv = s.v.map((_, q) => { let t = 0, k = 0; for (let d = -half; d <= half; d++) if (s.v[q + d] !== undefined) { const w = half + 1 - Math.abs(d); t += s.v[q + d] * w; k += w; } return t / k; }); });
        const tot = periods.map((_, q) => series.reduce((t, s) => t + s.v[q], 0)), stot = periods.map((_, q) => series.reduce((t, s) => t + s.sv[q], 0)), max = Math.max(1, ...stot);
        const lo = series.map(() => []), hi = series.map(() => []);
        for (let q = 0; q < N; q++) { let acc = 0; for (let j = S - 1; j >= 0; j--) { lo[j][q] = acc; acc += series[j].sv[q]; hi[j][q] = acc; } }
        const fs = 13, LD = small ? 16 : 28, L = 28, T = 12, B = 28, PH = small ? 230 : Math.round(Math.min(340, Math.max(280, W * .34)));
        const est = (t, size, bold) => t.length * size * (bold ? .6 : .54), share = s => pct(totals[s.i], total) + "%";
        // on a phone the names would leave no room for the plot: each band ends in its share alone, and the list underneath is the key
        const LW = fit || Math.ceil(Math.max(...series.map(s => (small ? 0 : est(s.name, fs, true) + 7) + est(share(s), fs, small)))) + 4;
        const PW = W - L - LD - LW, xe = L + PW, H = T + PH + B, f = v => v.toFixed(1), X = q => L + q * PW / e, Y = v => T + PH - v / (max * 1.02) * PH;
        const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(s => max / s <= 4.5) || 1000, ticks = [];
        for (let v = step; v <= max; v += step) ticks.push(v);
        // each edge is a smooth curve through its points that never overshoots them (a monotone cubic, written as Bezier segments)
        const curve = pts => { const n = pts.length, d = [], m = []; let out = "";
          for (let k = 0; k < n - 1; k++) d[k] = (pts[k + 1][1] - pts[k][1]) / (pts[k + 1][0] - pts[k][0]);
          for (let k = 0; k < n; k++) m[k] = !k ? d[0] : k === n - 1 ? d[n - 2] : d[k - 1] * d[k] <= 0 ? 0 : 2 * d[k - 1] * d[k] / (d[k - 1] + d[k]);
          for (let k = 0; k < n - 1; k++) { const dx = (pts[k + 1][0] - pts[k][0]) / 3;
            out += `C${f(pts[k][0] + dx)} ${f(pts[k][1] + m[k] * dx)} ${f(pts[k + 1][0] - dx)} ${f(pts[k + 1][1] - m[k + 1] * dx)} ${f(pts[k + 1][0])} ${f(pts[k + 1][1])}`; }
          return out; };
        const path = j => { const up = periods.map((_, q) => [X(q), Y(hi[j][q])]), down = periods.map((_, q) => [X(q), Y(lo[j][q])]).reverse();
          return `M${f(up[0][0])} ${f(up[0][1])}${curve(up)}L${f(down[0][0])} ${f(down[0][1])}${curve(down)}Z`; };
        // names at the right edge, each level with the middle of its band where there is room, pushed apart where there is not
        const gap = fs + 5, mid = series.map((_, j) => (Y(hi[j][e]) + Y(lo[j][e])) / 2), ys = [...mid];
        for (let j = 1; j < S; j++) ys[j] = Math.max(ys[j], ys[j - 1] + gap);
        const sink = ys[S - 1] - (T + PH - 3);
        if (sink > 0) { ys[S - 1] -= sink; for (let j = S - 2; j >= 0; j--) ys[j] = Math.min(ys[j], ys[j + 1] - gap); }
        // a name's tooltip keeps what the old ribbons showed: the area's share in the first and in the last year with enough measures
        const sh = (i, y) => pct(cnt(i, y), per[y].length), solid = years.filter(y => per[y].length >= THIN), yA = solid[0], yB = solid[solid.length - 1];
        const whole = s => `${s.name}: ${pct(totals[s.i], total)}% of all measures [${totals[s.i]}]`;
        const span = s => (solid.length > 1 ? `${s.name}: ${sh(s.i, yA)}% of the measures first reported in ${yA}, ${sh(s.i, yB)}% in ${yB}` : whole(s));
        const ink = s => `color-mix(in srgb,var(--a${s.i}) 62%,var(--ink))`, tx = xe + LD - 3, bend = small ? 2 : 7;
        // the headline is written in the plot's empty top-left corner, as long as no band reaches into it; otherwise it stays above the chart
        const hfs = 19, hlh = 26, hx = L + 14, hy = T + 28, hmax = Math.min(400, PW * .5), hl = [[]]; let hw = 0;
        [...AREAS[rank[0]].split(" ").map(w => [w, 1]), ...`is the lever pulled most: ${pct(totals[rank[0]], total)}% of measures.`.split(" ").map(w => [w, 0])].forEach(([w, b]) => {
          const ww = est(w + " ", hfs, b); if (hw + ww > hmax && hl[hl.length - 1].length) { hl.push([]); hw = 0; } hl[hl.length - 1].push([w, b]); hw += ww; });
        const hbot = hy + (hl.length - 1) * hlh + 10;
        headIn = !small && periods.every((_, q) => X(q) - PW / e > hx + hmax + 12 || Y(stot[q]) > hbot + 10);
        const head = !headIn ? "" : `<text class="sah" x="${hx}" y="${hy}">${hl.map((ln, k) => `<tspan x="${hx}" dy="${k ? hlh : 0}">${ln.map(([w, b]) => (b ? `<tspan class="b">${esc(w)}</tspan>` : esc(w))).join(" ")}</tspan>`).join("")}</text>`;
        area = { series, tot, periods, plab, X, W, L, PW, e, LW };
        chart = `<svg class="sa" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(`Measures first reported per month, three-month average, by policy area. ${series.map(s => `${s.name} ${totals[s.i]}`).join(", ")}.`)}">
          ${ticks.map(v => `<line class="sag" x1="${L}" x2="${f(xe)}" y1="${f(Y(v))}" y2="${f(Y(v))}"/><text class="sat" x="${L - 7}" y="${f(Y(v))}" dy=".35em" text-anchor="end">${v}</text>`).join("")}
          <g class="lays">${series.map((s, j) => `<path class="lay" data-i="${s.i}" data-j="${j}" data-go="${go(s.i)}" d="${path(j)}" style="fill:var(--a${s.i})" data-tip="${esc(whole(s))}"/>`).join("")}</g>
          <line class="sab" x1="${L}" x2="${f(xe)}" y1="${f(Y(0))}" y2="${f(Y(0))}"/>
          ${periods.map((p, q) => (p.endsWith("-01") || !q ? `<line class="sab" x1="${f(X(q))}" x2="${f(X(q))}" y1="${f(Y(0))}" y2="${f(Y(0) + 5)}"/><text class="sayr" x="${f(X(q))}" y="${f(Y(0) + 21)}" text-anchor="middle">${p.slice(0, 4)}</text>` : "")).join("")}
          ${head}
          <line class="sax" y1="${T}" y2="${f(Y(0))}" style="display:none"/>
          <g class="labs">${series.map((s, j) => `<path class="sald" data-i="${s.i}" style="stroke:${ink(s)}" d="M${f(xe + 3)} ${f(mid[j])}H${f(xe + 3 + bend)}L${f(tx - 6)} ${f(ys[j])}H${f(tx)}M${f(tx - 4)} ${f(ys[j] - 3)}L${f(tx)} ${f(ys[j])}L${f(tx - 4)} ${f(ys[j] + 3)}"/>
            <text class="sal" data-i="${s.i}" x="${f(xe + LD)}" y="${f(ys[j])}" dy=".35em" data-go="${go(s.i)}" data-tip="${esc(span(s))}">${small ? `<tspan class="sn" style="fill:${ink(s)}">${share(s)}</tspan>`
              : `<tspan class="sn" style="fill:${ink(s)}">${esc(s.name)}</tspan><tspan class="sc" dx="7">${share(s)}</tspan>`}</text>`).join("")}</g></svg>`;
      } else if (total) {
        chart = `<div class="abar" role="img" aria-label="Share of measures in each policy area">${rank.filter(i => totals[i]).map(i => `<a class="abs" data-i="${i}" style="flex:${totals[i]} 1 0;background:var(--a${i});color:var(--a${i}t)" href="${go(i)}"
          data-tip="${esc(AREAS[i])}: ${pct(totals[i], total)}% [${plural(totals[i], "measure")}]">${totals[i] / total > .08 ? pct(totals[i], total) + "%" : ""}</a>`).join("")}</div>`;
      }
      $("levers").innerHTML = !total ? '<p class="meta">No measures in this selection.</p>' : `
        ${headIn ? "" : `<p class="cooplead"><b>${esc(AREAS[rank[0]])}</b> is the lever pulled most: ${pct(totals[rank[0]], total)}% of measures.</p>`}
        ${chart}
        <div class="alist">${rank.map(i => `<div class="arow" data-i="${i}"><a class="aname" href="${go(i)}" data-tip="${esc(DESC[AREAS[i]] || "")}"><i style="background:var(--a${i})"></i>${esc(AREAS[i])}</a>
          <span class="anum">${pct(totals[i], total)}% <small>[${totals[i]}]</small></span>
          <span class="achips">${V.instruments.filter(x => x.area === AREAS[i]).map(x => { const q = rows.filter(m => m.instrument === x.name).length;
            return `<a class="tag" href="${link({ instrument: x.name, country: c })}" data-tip="${esc(x.desc)}">${esc(x.name)} <small>[${q}]</small></a>`; }).join("")}</span></div>`).join("")}</div>
        <p class="meta anote">${n > 1 ? `Each band is a policy area; its height is the measures first reported per month, as a three-month average (point at a band for a month's own count). Later years are covered by far more sources, so part of the rise is coverage, not policy.${dropped ? " The month in progress is left out." : ""} Select` : "Each colour is a policy area. Select"} a band or a name to read the measures.</p>`;
      if (area && !fit) {                                            // the room kept for the names is an estimate: measure them once drawn, and draw again if it was off
        const need = Math.ceil(Math.max(...[...$("levers").querySelectorAll("svg.sa .sal")].map(t => t.getBBox().width))) + 4;
        if (need > 12 && Math.abs(need - area.LW) > 6) { drawLevers(need); return; } }
      const box = $("levers"), pic = box.querySelector("svg.sa, .abar");
      if (pic) {
        // plain click handlers: Quarto's navigation script cannot handle links inside an SVG
        pic.querySelectorAll("[data-go]").forEach(el => { el.onclick = () => { location.href = el.dataset.go; }; });
        const pick = i => { pic.classList.add("hl"); pic.querySelectorAll(`[data-i="${i}"]`).forEach(x => x.classList.add("on")); };
        const drop = () => { pic.classList.remove("hl"); pic.querySelectorAll(".on").forEach(x => x.classList.remove("on")); };
        box.querySelectorAll(".arow, .lay, .sal, .abs").forEach(r => { r.onmouseenter = () => pick(r.dataset.i); r.onmouseleave = drop; });
        if (area) {                                                  // while the pointer crosses a band, its tooltip gives the month under the pointer and a faint rule marks it
          const rule = pic.querySelector(".sax"), a = area;
          pic.querySelectorAll(".lay").forEach(p => { p.onmousemove = ev => { const r = pic.getBoundingClientRect(), x = (ev.clientX - r.left) * a.W / r.width;
            const q = Math.max(0, Math.min(a.e, Math.round((x - a.L) / a.PW * a.e))), s = a.series[+p.dataset.j];
            p.dataset.tip = `${s.name} · ${a.plab(a.periods[q])}: ${s.v[q]} of ${plural(a.tot[q], "measure")}`;
            rule.setAttribute("x1", a.X(q).toFixed(1)); rule.setAttribute("x2", a.X(q).toFixed(1)); rule.style.display = ""; }; });
          pic.onmouseleave = () => { rule.style.display = "none"; };
        }
        // the bands unroll from left to right the first time they come into view
        if (leversIO) { leversIO.disconnect(); leversIO = null; }
        if (!leversPlayed && window.IntersectionObserver && pic.matches("svg.sa")) {
          leversIO = new IntersectionObserver(en => { if (en.some(e => e.isIntersecting)) { leversPlayed = true; pic.classList.add("play"); leversIO.disconnect(); leversIO = null; } }, { threshold: .3 });
          leversIO.observe(pic);
        }
      }
    };
    drawLevers(); leversDraw = drawLevers; }
    if ($("stages")) {
      const n = s => rows.filter(m => m.status === s).length;
      const steps = V.stages.filter(s => s.step);
      const rest = V.stages.filter(s => !s.step && n(s.name)).map(s => `<a href="${link({ stage: s.name, country: c })}" data-tip="${esc(s.desc)}">${esc(s.name)} ${n(s.name)}</a>`);
      // one bar split by stage, in the same teal shades as the ticks below, then a key per stage
      const done = n("In effect"), order = [...steps].reverse(), out = rows.length - steps.reduce((t, s) => t + n(s.name), 0);
      const done1 = rows.filter(m => m.status === "In effect" && m.articles.length === 1).length;          // in effect first, as in the ticks
      $("stages").innerHTML = `<p class="cooplead"><b>${pct(done, rows.length)}%</b> of measures are in effect. ${pct(n("Decided") + n("Proposed"), rows.length)}% are decided or proposed but not yet applied${out ? `, and ${out} ${out > 1 ? "are" : "is"} reversed, lapsed or unclear` : ""}.</p>
        <p class="meta stnote">Stage is the latest one a source reported, not checked against an official gazette. ${pct(done1, done)}% of the measures in effect rest on a single source [${done1} of ${done}].</p>
        <div class="coopbar">${order.map(s => `<a class="cs st${s.step}" style="flex:${n(s.name)} 1 0" href="${link({ stage: s.name, country: c })}"
          data-tip="${esc(s.name)}: ${pct(n(s.name), rows.length)}% [${plural(n(s.name), "measure")}]">${n(s.name) / rows.length > .07 ? pct(n(s.name), rows.length) + "%" : ""}</a>`).join("")}</div>
        <div class="coopkeys">${order.map(s => `<a class="coopkey" href="${link({ stage: s.name, country: c })}">
          <span class="ck-name"><i class="tk s${s.step}"></i>${esc(s.name)}</span><span class="ck-num">${pct(n(s.name), rows.length)}% <small>[${n(s.name)}]</small></span><span class="meta">${esc(s.desc)}</span></a>`).join("")}</div>
        ${rest.length ? `<p class="meta">Outside the cycle: ${rest.join(" · ")}</p>` : ""}`;
      // one tick per measure, one panel per country (or per policy area when a country is chosen): dark ticks are in effect
      const keyOf = m => (c ? m.area : m.country), groups = {}; rows.forEach(m => (groups[keyOf(m)] = groups[keyOf(m)] || []).push(m));
      const live = l => l.filter(m => STEP[m.status] === 3).length;
      const G = Object.keys(groups).sort((a, b) => groups[b].length - groups[a].length), paper = G.filter(k => live(groups[k]) * 2 < groups[k].length);
      const what = c ? ["policy area", "policy areas"] : ["country", "countries"];
      if (G.length > 1) $("stages").innerHTML += `<div class="ticks">
        <h3 class="tkhead">${!paper.length ? `In every ${what[0]}, at least half of the measures are in effect` : `In <b>${paper.length} of ${G.length}</b> ${what[1]}, fewer than half of the measures are in effect`}</h3>
        <p class="meta tkkey">One tick per measure <span><i class="tk s3"></i>In effect</span><span><i class="tk s2"></i>Decided</span><span><i class="tk s1"></i>Proposed</span><span><i class="tk s0"></i>Outside the cycle</span>
</p>
        <div class="tkgrid">${G.map(k => { const l = [...groups[k]].sort((a, b) => (STEP[b.status] || 0) - (STEP[a.status] || 0)), n = live(l);
          return `<div class="tkp${paper.includes(k) ? " low" : ""}"><a class="tkname" href="${link(c ? { area: k, country: c } : { country: k })}">${esc(c ? k : NAMES[k])}</a>
            <span class="meta">${pct(n, l.length)}% in effect [${n} of ${l.length}]${paper.includes(k) ? ' <b class="tkflag">under half</b>' : ""}</span>
            <div class="tkrow">${l.map(m => `<a class="tk s${STEP[m.status] || 0}" href="${link({ q: m.title, country: m.country, year: "", mineral: "" })}" data-tip="${esc(m.title)} · ${esc(m.status)}" aria-label="${esc(m.title)}"></a>`).join("")}</div></div>`; }).join("")}</div></div>`;
    }

    if ($("bCoop") && COOP.length) {
      // one bar split three ways for the selection, the same split as a key, then one thin bar per country
      const share = (n, t) => (t ? Math.round(n / t * 100) : 0) + "%";
      const split = list => COOP.map(k => list.filter(m => m.cooperation === k).length);
      const strip = (list, country, thin) => { const t = list.length; return split(list).map((n, i) => !n ? "" :
        `<a class="cs c${i}" style="flex:${n} 1 0" href="${link({ cooperation: COOP[i], country })}"
          data-tip="${esc((country ? NAMES[country] + " · " : "") + COOP[i])}: ${share(n, t)} [${plural(n, "measure")}]">${!thin && n / t > .08 ? share(n, t) : ""}</a>`).join(""); };
      const all = P.filter(m => !onOverview || !state.mineral || m.minerals.includes(state.mineral));   // every country, same period and mineral
      // a unit grid: one dot per measure, each country's dots sorted into three columns, no numbers on the page
      const n = split(rows), t = rows.length;
      const say = { [COOP[0]]: "alone", [COOP[1]]: "with African partners", [COOP[2]]: "with partners outside Africa" };
      const rank = COOP.map((k, i) => [k, n[i]]).sort((x, y) => y[1] - x[1]).map(x => say[x[0]]);
      const shareAf = k => { const l = all.filter(m => m.country === k); return l.length >= 8 ? split(l)[1] / l.length : -1; };
      const best = [...byMeasures].sort((x, y) => shareAf(y) - shareAf(x))[0];
      const lead = !t ? "No measures in this selection." : `Most often a government acts <b>${rank[0]}</b>, then ${rank[1]}; acting ${rank[2]} is the rarest.`
        + (!c && best && shareAf(best) > 0 ? ` <b>${esc(NAMES[best])}</b> works with African neighbours more than any other country.` : "");
      // waffles: squares split by largest remainder, so each square is a fixed share of the measures
      const waffle = (list, cells, cls, country) => { const v = split(list), T = list.length || 1, raw = v.map(x => x / T * cells), out = raw.map(Math.floor);
        raw.map((x, i) => [x - out[i], i]).sort((p, q) => q[0] - p[0]).slice(0, cells - out.reduce((x, y) => x + y, 0)).forEach(([, i]) => out[i]++);
        return `<div class="waf ${cls}">${out.map((k, i) => Array.from({ length: k }, () => `<a class="wq c${i}" href="${link({ cooperation: COOP[i], country })}"
          data-tip="${esc((country ? NAMES[country] + " · " : "") + COOP[i])}: ${share(v[i], T)}"></a>`).join("")).join("")}</div>`; };
      const afShare = l => (l.length ? split(l)[1] / l.length : 0), outShare = l => (l.length ? split(l)[2] / l.length : 0);
      const cards = byMeasures.map(k => [k, all.filter(m => m.country === k)]).filter(([, l]) => l.length)
        .sort((x, y) => afShare(y[1]) - afShare(x[1]) || outShare(y[1]) - outShare(x[1]));
      $("bCoop").innerHTML = `<div class="whero">${waffle(rows, 100, "big", c)}
          <div><p class="cooplead">${lead}</p>
            <div class="wkey">${COOP.map((k, i) => `<a href="${link({ cooperation: k, country: c })}" data-tip="${esc(DESC[k] || "")}"><i class="c${i}"></i>${esc(k)}</a>`).join("")}</div>
            <p class="meta">Each square is one hundredth of the measures. Point at a square for the share; select it to read the measures.</p></div></div>
        <h3 class="coopsub">Country by country <span class="meta">· each square is about one twentieth of a country's measures</span></h3>
        <div class="wcards">${cards.map(([k, l]) => `<div class="wcard${c === k ? " on" : c ? " dim" : ""}"><a class="wname" href="${link({ country: k })}">${esc(NAMES[k])}</a>${waffle(l, 20, "small", k)}</div>`).join("")}</div>`;
    }
    if ($("leverage") && WEIGHTS.length) {
      // every export control with a market weight, whatever the country and year filters say
      const W = M.filter(m => m.weight);
      const t = W.length, n = WEIGHTS.map(k => W.filter(m => m.weight.band === k).length);
      const href = k => link({ weight: k, country: "", year: "", mineral: "" });
      const lead = !t ? "No export controls are rated." : `<b>${n[0] + n[1]} of ${t}</b> export controls come from a country that mines 10% or more of the world's supply of the mineral it restricts.`;
      const shareText = w => (w.band === "Not rated" ? "" : w.share > 0 ? `${w.share}% of world ${String(w.mineral).toLowerCase()}` : "not listed by the USGS");
      // a strip: every rated export control is a square placed at its country's share of world production, stacked where
      // several share a spot, over three shaded zones; the 10% line is where the Large supplier band begins
      const rated = W.filter(m => m.weight.band !== "Not rated"), groups = {}, sh = m => m.weight.share || 0;   // no USGS figure: drawn at zero
      rated.forEach(m => { const key = m.country + "|" + m.weight.mineral; (groups[key] = groups[key] || []).push(m); });
      const G = Object.values(groups).sort((x, y) => sh(x[0]) - sh(y[0]));
      const avail = ((document.querySelector(".tab-content") || document.body).clientWidth || 960) - 78;
      const SW = Math.max(280, Math.min(900, avail)), small = SW < 600, sq = small ? 13 : 17, gap = 2, L = 8, R = SW - 8;
      const maxS = Math.max(80, ...rated.map(sh)), X = v => L + Math.sqrt(v / maxS) * (R - L);   // stretched at the low end
      const placed = []; G.forEach(g => { const x = Math.max(X(sh(g[0])), L + sq / 2 + 2); let base = 0;
        placed.forEach(o => { if (Math.abs(o.x - x) < sq + gap) base = Math.max(base, o.base + o.n); }); placed.push({ g, x, base, n: g.length }); });
      const levels = Math.max(1, ...placed.map(o => o.base + o.n)), T = 58, plotH = levels * (sq + gap) + 46, base = T + plotH, SH = base + 30;
      const yOf = lv => base - (lv + 1) * (sq + gap);
      const boxes = placed.map(o => ({ x: o.x - sq / 2, y: yOf(o.base + o.n - 1), w: sq, h: o.n * (sq + gap) }));
      const tags = [...placed].sort((p, q) => sh(q.g[0]) - sh(p.g[0])).map(o => {
        const text = (NAMES[o.g[0].country] + " · " + sym(o.g[0].weight.mineral)).toUpperCase(), w = text.length * 6.5 + 12, h = 17;
        const x = Math.min(Math.max(o.x - w / 2, L), R - w), y = yOf(o.base + o.n - 1) - h - 5;
        if (y < T - 2 || boxes.some(q => x < q.x + q.w + 3 && q.x < x + w + 3 && y < q.y + q.h + 2 && q.y < y + h + 2)) return "";
        boxes.push({ x, y, w, h }); return `<g class="lvtag"><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="3"/><text x="${(x + 6).toFixed(1)}" y="${(y + 12.2).toFixed(1)}">${esc(text)}</text></g>`; }).join("");
      const zones = [[0, 10, 2, "Small"], [10, 30, 1, "Large"], [30, maxS, 0, "Dominant"]];
      const unrated = W.filter(m => m.weight.band === "Not rated"), noFig = rated.filter(m => !sh(m)).length;
      // the 10% line is a round number: say what sits just under it and what the headline would be with those counted
      const near = rated.filter(m => sh(m) >= 9 && sh(m) < 10), nearWho = [...new Set(near.map(m => `${NAMES[m.country]}'s ${String(m.weight.mineral).toLowerCase()} at ${sh(m)}%`))];
      const nearNote = !near.length ? "" : ` The line is a round number: ${plural(near.length, "more control")} ${near.length > 1 ? "sit" : "sits"} just under it (${esc(nearWho.join(" and "))}). Counting ${near.length > 1 ? "them" : "it"}, the share would be ${pct(n[0] + n[1] + near.length, t)}%.`;
      $("leverage").innerHTML = !t ? `<p class="cooplead">${lead}</p>` : `<div class="scpanel lvpanel">
        <p class="schead"><b>${pct(n[0] + n[1], t)}%</b> of export controls come from a country that mines 10% or more of the world's supply of the mineral it restricts.</p>
        <p class="scsub">Each square is one export control, placed at the country's share of world mine production. The dashed line marks 10% of world production, where the monitor's Large supplier band begins.${nearNote}</p>
        <svg class="lvstrip" width="${SW}" height="${SH}" viewBox="0 0 ${SW} ${SH}" role="img" aria-label="Export controls by the country's share of world mine production">
          ${zones.map(([a, b2, i, name]) => `<rect class="lvzone z${i}" x="${X(a).toFixed(1)}" y="${T - 26}" width="${(X(b2) - X(a)).toFixed(1)}" height="${base - T + 26}"/>
            <text class="axname z${i}" x="${(X(a) + 8).toFixed(1)}" y="${T - 10}">${small ? name : name + " supplier"}</text>`).join("")}
          <line class="lvline" x1="${X(10)}" x2="${X(10)}" y1="${T - 26}" y2="${base}"/>
          <line class="axis" x1="${L}" x2="${R}" y1="${base}" y2="${base}"/>
          ${[0, 2, 10, 30, 50, 80].filter(v => v <= maxS).map(v => `<line class="axis" x1="${X(v)}" x2="${X(v)}" y1="${base}" y2="${base + 5}"/><text class="tick" x="${X(v)}" y="${base + 19}" text-anchor="${v ? (X(v) > R - 14 ? "end" : "middle") : "start"}">${v}%</text>`).join("")}
          ${placed.map(o => o.g.map((m, j) => `<rect class="lvsq w${WEIGHTS.indexOf(m.weight.band)}" x="${(o.x - sq / 2).toFixed(1)}" y="${yOf(o.base + j).toFixed(1)}" width="${sq}" height="${sq}" rx="3" tabindex="0"
            data-go="${link({ q: m.title, country: m.country, year: "", mineral: "" })}" data-tip="${esc(NAMES[m.country])} · ${esc(shareText(m.weight))} · ${esc(m.title)} (${esc(m.status)})"/>`).join("")).join("")}
          ${tags}</svg>
        <p class="meta anote">The scale is stretched at the low end so small suppliers can be told apart. Select a square to read the measure.${noFig ? ` ${noFig} ${noFig > 1 ? "sit" : "sits"} at 0% because the USGS lists no production for that country: ${noFig > 1 ? "they are" : "it is"} assumed small, not measured.` : ""}${unrated.length ? ` ${plural(unrated.length, "export control")} could not be rated and ${unrated.length > 1 ? "are" : "is"} only listed below.` : ""}</p></div>
        <div class="lvcols">${WEIGHTS.map((k, i) => { const list = W.filter(m => m.weight.band === k).sort((x, y) => (y.weight.share || 0) - (x.weight.share || 0)); return !list.length ? "" :
          `<div class="lvcol"><a class="lvch" href="${href(k)}" data-tip="${esc(DESC[k] || "")}"><i class="w${i}"></i>${esc(k)} <span>${pct(list.length, t)}% <small>[${list.length}]</small></span></a>
            ${list.map((m, j) => `${m.weight.band !== "Not rated" && !m.weight.share && (!j || list[j - 1].weight.share) ? `<p class="lvsub">Not listed by the USGS: assumed small, not measured <small>[${list.filter(x => !x.weight.share).length}]</small></p>` : ""}<a class="lvitem" href="${link({ q: m.title, country: m.country, year: "", mineral: "" })}"><b>${esc(NAMES[m.country])}</b><span class="lv-share">${esc(shareText(m.weight))}</span>
              <span class="lv-title">${esc(m.title)}</span>${stageMark(m.status)}</a>`).join("")}</div>`; }).join("")}</div>`;
      $("leverage").querySelectorAll("svg [data-go]").forEach(el => { el.onclick = () => { location.href = el.dataset.go; }; el.onkeydown = e => { if (e.key === "Enter") location.href = el.dataset.go; }; });
    }
    if ($("bPartner")) {
      // a flow: the countries on the left (or, for one country, the policy areas), and on the right the foreign partners they deal with.
      // In the code below L* and l are the partners and R* and r the countries, whichever side they are drawn on: PX and CX place them.
      const tally = {}; rows.forEach(m => partnersOf(m).forEach(p => { tally[p] = (tally[p] || 0) + 1; }));
      const P = Object.keys(tally).sort((x, y) => tally[y] - tally[x]).slice(0, 8);
      const rightOf = m => (c ? m.area : m.country), rt = {}, cell = {};
      rows.forEach(m => partnersOf(m).forEach(p => { if (!P.includes(p)) return; const r = rightOf(m); rt[r] = (rt[r] || 0) + 1; cell[p + "|" + r] = (cell[p + "|" + r] || 0) + 1; }));
      // listed by the number of measures, which is the figure printed beside each; ribbons count a measure once per partner
      const rAll = {}; rows.forEach(m => { if (partnersOf(m).some(p => P.includes(p))) { const r = rightOf(m); rAll[r] = (rAll[r] || 0) + 1; } });
      let R = Object.keys(rt).sort((x, y) => rAll[y] - rAll[x] || rt[y] - rt[x]);
      if (R.length > 8) { const rest = R.slice(7); R = R.slice(0, 7).concat("Other"); rt.Other = 0;
        rest.forEach(r => { rt.Other += rt[r]; P.forEach(p => { if (cell[p + "|" + r]) cell[p + "|Other"] = (cell[p + "|Other"] || 0) + cell[p + "|" + r]; }); }); }
      const tot = P.reduce((t, p) => t + tally[p], 0), np = rows.filter(m => partnersOf(m).length).length, rm = {};   // np: measures that name a partner
      rows.forEach(m => { if (partnersOf(m).some(p => P.includes(p))) { const r0 = rightOf(m), r = R.includes(r0) ? r0 : "Other"; rm[r] = (rm[r] || 0) + 1; } });
      const rName = r => (c || r === "Other" ? (r === "Other" ? "Other countries" : r) : NAMES[r]);
      const W = 1000, H = 60 + Math.max(P.length, R.length) * 44, T = 34, G = 10, CX = 250, PX = 750, BW = 12;
      const k = (H - T - 14 - G * (Math.max(P.length, R.length) - 1)) / (tot || 1);
      const place = (keys, size) => { const span = keys.reduce((t, x) => t + size(x) * k, 0) + G * (keys.length - 1); let y = T + (H - T - 14 - span) / 2; return keys.map(x => { const o = { key: x, y, h: size(x) * k, at: y }; y += o.h + G; return o; }); };
      const Ln = place(P, p => tally[p]), Rn = place(R, r => rt[r]), rIdx = Object.fromEntries(Rn.map(n => [n.key, n]));
      const ribbons = Ln.map(l => `<g class="fg">${Rn.map(rn => { const n = cell[l.key + "|" + rn.key]; if (!n) return ""; const h = n * k, y0 = l.at, y1 = rIdx[rn.key].at; l.at += h; rIdx[rn.key].at += h;
        const x0 = PX, x1 = CX + BW, mx = (x0 + x1) / 2, f = v => v.toFixed(1);
        return `<path class="fl" d="M${x0} ${f(y0)}C${mx} ${f(y0)} ${mx} ${f(y1)} ${x1} ${f(y1)}V${f(y1 + h)}C${mx} ${f(y1 + h)} ${mx} ${f(y0 + h)} ${x0} ${f(y0 + h)}Z"
          data-go="${link(rn.key === "Other" ? { q: l.key } : c ? { q: l.key, country: c, area: rn.key } : { q: l.key, country: rn.key })}" data-tip="${esc(l.key)} and ${esc(rName(rn.key))}: ${pct(n, np)}% [${plural(n, "measure")}]"/>`; }).join("")}
        <rect class="fnode" x="${PX}" y="${l.y.toFixed(1)}" width="${BW}" height="${Math.max(l.h, 1.5).toFixed(1)}" rx="3"/>
        <text class="flab" x="${PX + BW + 12}" y="${(l.y + l.h / 2 + 5).toFixed(1)}" data-go="${link({ q: l.key, country: c })}"><tspan class="atb">${esc(l.key)}</tspan> · ${pct(tally[l.key], np)}% [${tally[l.key]}]</text></g>`).join("");
      $("bPartner").innerHTML = !P.length ? '<p class="meta">No foreign partner is named in this selection.</p>' : `
        <p class="cooplead">${P[1] && tally[P[1]] === tally[P[0]] ? `<b>${esc(P[0])}</b> and <b>${esc(P[1])}</b> are named most often: each in ${pct(tally[P[0]], np)}% of the ${plural(np, "measure")} that name a foreign partner.` : `<b>${esc(P[0])}</b> is named most often: in ${pct(tally[P[0]], np)}% of the ${plural(np, "measure")} that name a foreign partner.`}</p>
        <div class="scroll"><svg class="flow" viewBox="0 0 ${W} ${H}" role="img" aria-label="${c ? "Policy areas" : "Countries"} and the foreign partners named in their measures">
          <text class="fhead" x="${CX + BW}" y="16" text-anchor="end">${c ? "Policy area" : "Country"}</text><text class="fhead" x="${PX}" y="16">Foreign partner</text>
          ${ribbons}
          ${Rn.map(n => `<rect class="fnode r" x="${CX}" y="${n.y.toFixed(1)}" width="${BW}" height="${Math.max(n.h, 1.5).toFixed(1)}" rx="3"/>
            <text class="flab" x="${CX - 12}" y="${(n.y + n.h / 2 + 5).toFixed(1)}" text-anchor="end" ${n.key === "Other" ? "" : `data-go="${link(c ? { area: n.key, country: c } : { country: n.key })}"`}><tspan class="atb">${esc(rName(n.key))}</tspan> · ${pct(rm[n.key] || 0, np)}% [${rm[n.key] || 0}]</text>`).join("")}
        </svg></div>
        <p class="meta anote">A thicker ribbon means more measures. Percentages are shares of the ${plural(np, "measure")} that name a foreign partner; a measure can name several partners, so they can add to more than 100%. Only the top ${Math.min(8, P.length)} partners are drawn. Select a ribbon to read its measures.</p>`;
    }
    if ($("bGoal")) {
      // circles on a shelf: the outer circle is every measure with the goal, the inner one those already in effect (in the stage colour)
      const g = {}, e = {}; rows.forEach(m => (m.goals || []).forEach(x => { g[x] = (g[x] || 0) + 1; if (m.status === "In effect") e[x] = (e[x] || 0) + 1; }));
      const K = Object.keys(g).sort((x, y) => g[y] - g[x]), W = 1000, SLOT = 84, GAP = 14, what = Object.fromEntries((V.goals || []).map(x => [x.name, x.desc]));
      const need = s => K.reduce((t, x) => t + Math.max(2 * Math.sqrt(g[x]) * s, SLOT), 0) + GAP * (K.length - 1);
      let s = 6.2; while (s > 1 && need(s) > W - 40) s -= .1;
      const rmax = K.length ? Math.sqrt(g[K[0]]) * s : 0, base = 2 * rmax + 20, H = base + 96; let x = (W - need(s)) / 2;
      const two = t => { const w = t.split(" "); if (w.length < 2) return [t]; let best = 1, d = 1e9; for (let i = 1; i < w.length; i++) { const dd = Math.abs(w.slice(0, i).join(" ").length - w.slice(i).join(" ").length); if (dd < d) { d = dd; best = i; } } return [w.slice(0, best).join(" "), w.slice(best).join(" ")]; };
      $("bGoal").innerHTML = !K.length ? '<p class="meta">No goals are reported in this selection.</p>' : `
        <p class="cooplead"><b>${esc(K[0])}</b> is the most common goal: ${pct(g[K[0]], rows.length)}% of measures.</p>
        <div class="scroll"><svg class="goals" viewBox="0 0 ${W} ${H}" role="img" aria-label="Policy goals by number of measures, and how many of them are in effect">
          <line class="gshelf" x1="20" x2="${W - 20}" y1="${base}" y2="${base}"/>
          ${K.map(key => { const r = Math.sqrt(g[key]) * s, on = e[key] || 0, ri = Math.sqrt(on) * s, w = Math.max(2 * r, SLOT), cx = x + w / 2, lines = two(key); x += w + GAP;
            return `<g class="gb" data-go="${link({ q: key, country: c })}" data-tip="${esc(key)}: ${pct(g[key], rows.length)}% [${plural(g[key], "measure")}], of which ${on} in effect.${what[key] ? " " + esc(what[key]) + "." : ""}">
              <circle class="go" cx="${cx.toFixed(1)}" cy="${(base - r).toFixed(1)}" r="${r.toFixed(1)}"/>${on ? `<circle class="gi" cx="${cx.toFixed(1)}" cy="${(base - ri).toFixed(1)}" r="${ri.toFixed(1)}"/>` : ""}
              <text class="gnum" x="${cx.toFixed(1)}" y="${base + 26}" text-anchor="middle">${pct(g[key], rows.length)}% <tspan class="gn2">[${g[key]}]</tspan></text>
              ${lines.map((t, i) => `<text class="glab" x="${cx.toFixed(1)}" y="${base + 44 + i * 15}" text-anchor="middle">${esc(t)}</text>`).join("")}
              <text class="geff" x="${cx.toFixed(1)}" y="${base + 80}" text-anchor="middle">${pct(on, g[key])}% in effect</text></g>`; }).join("")}
        </svg></div>
        <p class="meta swipe">Swipe sideways to see every goal.</p>
        <p class="meta anote"><span class="gkey"><i class="go"></i>Measures with the goal</span><span class="gkey"><i class="gi"></i>Of which in effect</span> A bigger circle means more measures; areas, not widths, are in proportion. A measure can have several goals. Select a circle to read the measures.</p>`;
      $("bGoal").querySelectorAll("svg [data-go]").forEach(el => { el.onclick = () => { location.href = el.dataset.go; }; });
    }

    if ($("time")) {
      // a calendar: one square per month, a row per year, shaded by the number of measures; arrows point at what matters
      const months = DATA.stats.months.filter(mo => !state.year || mo.startsWith(state.year));
      const perMonth = months.map(mo => rows.filter(m => m.first_reported.slice(0, 7) === mo).length);
      const max = Math.max(1, ...perMonth), peak = perMonth.indexOf(max), total = perMonth.reduce((x, y) => x + y, 0);
      const name = (mo, f) => new Date(mo + "-15").toLocaleString("en", { month: f });
      const years = [...new Set(months.map(mo => mo.slice(0, 4)))], many = years.length > 1;
      const perYear = years.map(y => perMonth.reduce((t, n, i) => t + (months[i].startsWith(y) ? n : 0), 0));
      const top = perYear.indexOf(Math.max(...perYear));
      const building = (DATA.stats.built || "").slice(0, 7);          // the month the data was built in is incomplete
      const pressOnly = DATA.stats.press_only || [];                  // years with no official publications collected
      // drawn at the width it is shown at, so the text keeps its size on a phone
      const W = Math.max(340, Math.min(1000, ($("time").clientWidth || 1040) - 40)), L = 58;
      const c = Math.min(70, (W - L - 4) / 12), g = Math.max(3, c * .09), s = c - g, f = v => v.toFixed(1);
      const ch = c, sh = s;
      const col = mo => +mo.slice(5, 7) - 1, row = mo => years.indexOf(mo.slice(0, 4));
      const thin = many && total && row(months[peak]) >= years.length / 2;    // the early years look quiet partly because fewer sources reach back
      const T = thin ? 82 : 30, bottom = T + years.length * ch, H = bottom + (total ? 58 : 10);
      const X = mo => L + col(mo) * c, Y = mo => T + row(mo) * ch;
      // one hue, light to dark: pale for quiet months, the data colour mid-way, near-ink for the busiest
      const tone = v => { if (!v) return "color-mix(in srgb,var(--data) 9%,var(--surface))"; const t = v / max; return t < .5 ? `color-mix(in srgb,var(--data) ${Math.round(30 + 140 * t)}%,var(--surface))` : `color-mix(in srgb,var(--ink) ${Math.round((t - .5) * 90)}%,var(--data))`; };
      const arrow = (x1, y1, x2, y2, bend) => { const mx = (x1 + x2) / 2 + bend * (y2 - y1) * .35, my = (y1 + y2) / 2 - bend * (x2 - x1) * .35;
        return `<path class="tarrow" d="M${f(x1)} ${f(y1)} Q${f(mx)} ${f(my)} ${f(x2)} ${f(y2)}" marker-end="url(#tarr)"/>`; };
      const lead = !total ? "No measures were first reported in this period."
        : many ? `<b>${perYear[top]} of ${total}</b> measures were first reported in ${years[top]}. Earlier years are covered more thinly, so part of the rise is coverage, not policy.`
        : `<b>${name(months[peak], "long")}</b> was the busiest month of ${years[0]}, with ${plural(max, "measure")} first reported.`;
      // notes: the busiest month under the grid, and (over several years) the thin early coverage above it
      const pm = months[peak], pcx = X(pm) + s / 2, left = pcx > W * .5, nx = left ? pcx - 34 : pcx + 34, ny = bottom + 30;
      const peakNote = !total ? "" : `<text class="tnote" x="${f(nx)}" y="${ny}" text-anchor="${left ? "end" : "start"}"><tspan class="tnb">${name(pm, "long")}${many ? " " + pm.slice(0, 4) : ""}</tspan>
          <tspan x="${f(nx)}" dy="15">${plural(max, "measure")}, the busiest month</tspan></text>${arrow(nx + (left ? 7 : -7), ny + 2, pcx, Y(pm) + sh + 5, left ? 1 : -1)}`;
      const po = years.filter(y => pressOnly.includes(y));            // the years shown that rest on the press alone
      const tx = L + Math.min(c * 1.55, 70), thinNote = !thin ? "" : `<text class="tnote" x="${f(tx)}" y="18"><tspan class="tnb">${po.length ? "Coverage thins going back" : `Thinner coverage before ${years[years.length - 1]}`}</tspan>
          <tspan x="${f(tx)}" dy="15">${po.length ? `${po[0]}${po.length > 1 ? "–" + po[po.length - 1] : ""} press only, so ${po.length > 1 ? "they undercount" : "it undercounts"}` : "fewer sources, so they undercount"}</tspan></text>${arrow(tx - 7, 22, L + s * .82, T - 5, 1)}`;
      $("time").innerHTML = `<p class="cooplead">${lead}</p>
        <svg class="cal" viewBox="0 0 ${f(W)} ${f(H)}" role="img" aria-label="Measures first reported each month, a row per year">
          <defs><marker id="tarr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" class="tarrhead"/></marker></defs>
          ${["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"].map((m, i) => `<text class="ttick" x="${f(L + i * c + s / 2)}" y="${T - 9}" text-anchor="middle">${m}</text>`).join("")}
          ${years.map((y, yi) => `<text class="tyr${pressOnly.includes(y) ? " po" : ""}" x="0" y="${f(T + yi * ch + sh / 2 + 5)}">${y}</text>`).join("")}
          ${months.map((mo, i) => { const v = perMonth[i], part = mo === building;
            return `<rect class="cc${part ? " part" : ""}${i === peak && total ? " peak" : ""}" x="${f(X(mo))}" y="${f(Y(mo))}" width="${f(s)}" height="${f(sh)}" rx="${f(Math.min(5, s * .12))}" style="${part ? `stroke:${tone(v || 1)}` : `fill:${tone(v)}`}"
              data-tip="${name(mo, "long")} ${mo.slice(0, 4)}: ${plural(v, "measure")} first reported${part ? " so far (month in progress)" : ""}"/>`; }).join("")}
          ${thinNote}${peakNote}</svg>
        <div class="hlegend callegend"><span>fewer<i class="lg ramp"></i>more in the month</span>${months.includes(building) ? '<span><i class="lg open sq"></i>Month in progress</span>' : ""}</div>`;
    }

    if ($("top")) {
      $("top").innerHTML = [...rows].sort((a, b) => b.articles.length - a.articles.length).slice(0, 4).map(card).join("");
      wireCards($("top"));
    }

  }

  /* ---------- measures page ---------- */
  function measuresPage() {
    const FILTERS = [["fYear", "year"], ["fCountry", "country"], ["fMineral", "mineral"], ["fArea", "area"], ["fInstrument", "instrument"], ["fStage", "stage"], ["fCoop", "cooperation"], ["fChain", "chain"], ["fWeight", "weight"], ["fSource", "source"]];
    const fill = (id, label, names, values) => {
      $(id).innerHTML = `<option value="">${label}</option>` + names.map((x, i) => `<option value="${esc(values ? values[i] : x)}">${esc(x)}</option>`).join("");
    };
    $("fYear").innerHTML = yearOptions();
    fill("fCountry", "All", CODES.map(k => NAMES[k]), CODES);
    fill("fMineral", "All", minerals);
    fill("fSector", "All", SECTORS, SECTORS.map((_, i) => i));
    fill("fArea", "All", AREAS);
    fill("fStage", "All", STAGES.filter(s => M.some(m => m.status === s)));
    if ($("fCoop")) fill("fCoop", "All", COOP);
    if ($("fChain")) fill("fChain", "All", CHAINS);
    if ($("fWeight")) fill("fWeight", "All", WEIGHTS);
    const fillInstruments = () => fill("fInstrument", "All", V.instruments.filter(i => !state.area || i.area === state.area).map(i => i.name));
    fillInstruments();

    let pin = location.hash.slice(1);                              // a link to one measure: measures.html#M152
    const draw = () => {
      const q = state.q.toLowerCase();
      const all = M.filter(m => inYear(m) &&
        (!state.country || m.country === state.country) && (!state.mineral || m.minerals.includes(state.mineral)) &&
        (state.sector < 0 || feeds(m, state.sector)) && (!state.area || m.area === state.area) &&
        (!state.instrument || m.instrument === state.instrument) && (!state.stage || m.status === state.stage) && (!state.cooperation || m.cooperation === state.cooperation) && (!state.chain || m.chain === state.chain) &&
        (!state.weight || (m.weight && m.weight.band === state.weight)) &&
        (!state.source || (state.source === "official") === !!m.official) &&
        (!q || [m.title, m.summary, m.bodies, partnersOf(m).join(" "), (m.goals || []).join(" ")].join(" ").toLowerCase().includes(q)));
      all.sort(state.sort === "new" ? (a, b) => b.first_reported.localeCompare(a.first_reported)
        : (a, b) => b.articles.length - a.articles.length || b.last_reported.localeCompare(a.last_reported));

      const filtered = all.length !== M.length;
      $("count").textContent = filtered ? `${all.length} of ${M.length}` : String(M.length);
      $("active").innerHTML = filtered ? '<button id="reset" class="textbtn">Clear all filters</button>' : "";
      if (filtered) $("reset").onclick = () => {
        Object.assign(state, { year: "", country: "", mineral: "", sector: -1, area: "", instrument: "", stage: "", cooperation: "", chain: "", weight: "", source: "", q: "", shown: 30 });
        remember(""); store("acm-year", ""); fillInstruments(); sync(); draw();
      };
      // the measure a link points to is shown first and open, whatever the filters say
      const target = pin ? M.find(m => m.id === pin) : null;
      const shown = all.slice(0, state.shown);
      const listed = target ? [target, ...shown.filter(m => m !== target)] : shown;
      $("list").innerHTML = (pin && !target ? `<p class="meta gone">The measure this link pointed to (${esc(pin)}) is no longer in the monitor. It may have been merged into another measure.</p>` : "") +
        (listed.map(card).join("") || '<p class="meta">No measures match these filters.</p>');
      wireCards($("list"), (id, open) => history.replaceState(null, "", location.pathname + location.search + (open ? "#" + id : "")));
      if (target) { const el = document.getElementById(target.id); el.classList.add("open"); el.setAttribute("aria-expanded", "true");
        // the page above the card settles after this runs (styles, fonts), so bring the card back into view once it has
        const reveal = () => { const now = document.getElementById(target.id); if (now && location.hash === "#" + target.id) now.scrollIntoView({ block: "start" }); };
        reveal();
        if (document.readyState !== "complete") window.addEventListener("load", reveal, { once: true });
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(reveal);
        if (window.ResizeObserver) {                               // on phones the filters above keep wrapping for a moment: follow the card until the page settles or the reader moves
          const ro = new ResizeObserver(reveal), stop = () => ro.disconnect();
          ro.observe(document.body);
          setTimeout(stop, 2500);
          ["wheel", "touchstart", "keydown", "mousedown"].forEach(e => window.addEventListener(e, stop, { once: true, passive: true }));
        } }
      if ($("filtT")) { const on = FILTERS.filter(([, k]) => state[k]).length + (state.sector >= 0 ? 1 : 0); $("filtT").textContent = on ? `Filters · ${on} on` : "Filters"; }
      $("more").hidden = all.length <= state.shown;
      $("more").textContent = `Show more (${all.length - state.shown} left)`;

      // keep the address shareable
      const url = link({ year: state.year, country: state.country, mineral: state.mineral, industry: state.sector, area: state.area, instrument: state.instrument, stage: state.stage, cooperation: state.cooperation, chain: state.chain, weight: state.weight, source: state.source, q: state.q });
      history.replaceState(null, "", url.replace("measures.html", location.pathname) + (target ? "#" + target.id : ""));
      pin = "";
    };
    window.addEventListener("hashchange", () => { pin = location.hash.slice(1); if (pin) draw(); });
    const sync = () => {
      FILTERS.forEach(([id, k]) => { if ($(id)) $(id).value = state[k]; });
      $("fSector").value = state.sector >= 0 ? state.sector : "";
      $("q").value = state.q;
      if (state.weight || state.sector >= 0) moreFilters(true);     // a hidden filter in use must be visible
    };
    // the two filters that apply to few measures sit behind "More filters"
    const moreFilters = open => { const bar = document.querySelector(".filters"), b = $("moreF"); if (!bar || !b) return;
      bar.classList.toggle("open", open); b.textContent = open ? "Fewer filters" : "More filters"; b.setAttribute("aria-expanded", String(open)); };
    if ($("moreF")) $("moreF").onclick = () => { const open = !document.querySelector(".filters").classList.contains("open");
      if (!open && (state.weight || state.sector >= 0)) { state.weight = ""; state.sector = -1; state.shown = 30; draw(); }
      moreFilters(open); };
    // on phones the filters fold behind one button, so the list starts on the first screen
    if ($("filtT")) $("filtT").onclick = () => { const show = document.querySelector(".filters").classList.toggle("show"); $("filtT").setAttribute("aria-expanded", String(show)); };

    FILTERS.forEach(([id, k]) => {
      if ($(id)) $(id).onchange = e => {
        state[k] = e.target.value; state.shown = 30;
        if (k === "country") remember(state.country);
        if (k === "year") store("acm-year", state.year);
        if (k === "area") { state.instrument = ""; fillInstruments(); }
        draw();
      };
    });
    $("fSector").onchange = e => { state.sector = e.target.value === "" ? -1 : +e.target.value; state.shown = 30; draw(); };
    $("fSort").onchange = e => { state.sort = e.target.value; draw(); };
    $("q").oninput = e => { state.q = e.target.value; state.shown = 30; draw(); };
    $("more").onclick = () => { state.shown += 30; draw(); };
    sync(); draw();
  }

  /* ---------- compare page ---------- */
  function comparePage() {
    let mineral = "";
    let picked = [...new Set((qs.get("cmp") || "").split(",").filter(k => NAMES[k]))].slice(0, 3);
    if (picked.length < 2) picked = byMeasures.slice(0, 3);

    const share = (items, d) => items.map(([k, n]) => `<div class="cbar" data-tip="${esc(k)}: ${n} of ${plural(d, "measure")}">
      <span>${esc(k)}</span><i><b style="width:${pct(n, d)}%"></b></i><em>${pct(n, d)}% <small>[${n}]</small></em></div>`).join("") || '<p class="meta">None reported.</p>';
    const fixed = (names, f) => r => share(names.map(k => [k, r.filter(m => f(m) === k).length]), r.length);   // same rows in every column

    const draw = () => {
      const cols = picked.map(k => ({ k, r: ofCountry(k).filter(m => inYear(m) && (!mineral || m.minerals.includes(mineral))) }));
      const spare = cols.length < 3;                              // room for one more country
      const tpl = `style="grid-template-columns:160px repeat(${cols.length + (spare ? 1 : 0)},1fr)"`;
      // "top N" rows: the same names in the same order in every column, ranked by their combined share in the countries shown
      const common = (f, n) => { const score = {};
        cols.forEach(({ r }) => count(r, f).forEach(([k, v]) => { score[k] = (score[k] || 0) + v / r.length; }));
        const names = Object.keys(score).sort((x, y) => score[y] - score[x]).slice(0, n);
        return r => share(names.map(k => [k, r.filter(m => [].concat(f(m) || []).includes(k)).length]), r.length); };
      // world supply: the minerals in which any of these countries is a listed producer, the same ones in every column
      const U = DATA.usgs, prod = (x, k) => (U[x] && U[x].world && U[x].c[k] && U[x].c[k][0] ? U[x].c[k][0] / U[x].world * 100 : 0);
      const supplyNames = Object.keys(U).filter(x => !mineral || x === mineral).map(x => [x, Math.max(...cols.map(({ k }) => prod(x, k)))]).filter(x => x[1] > 0).sort((x, y) => y[1] - x[1]).slice(0, 4).map(x => x[0]);
      const supply = k => supplyNames.map(x => { const v = prod(x, k); return `<div class="cbar" data-tip="${esc(NAMES[k])} mines ${v ? fmtShare(v) : "too little to be listed, or none,"} of the world's ${esc(x.toLowerCase())}">
        <span>${esc(x)}</span><i><b style="width:${Math.min(100, v)}%"></b></i><em>${v ? fmtShare(v) : "–"}</em></div>`; }).join("") || '<p class="meta">Not a listed producer of these minerals.</p>';
      const yearOf = m => m.first_reported.slice(0, 4);
      const stageRows = r => { const out = r.filter(m => !STEP[m.status]).length;
        return share([...STAGES.filter(s => STEP[s]).map(s => [s, r.filter(m => m.status === s).length]), ["Reversed, lapsed or unclear", out]], r.length); };
      // first reported, year by year: one bar per year, as long as that year's share of the country's measures on the same track as
      // the other rows, solid for the part now in effect and faint lines for the part that is not; counts sit beside the bars
      const inForce = STAGES.find(s => STEP[s] === 3);
      const yrs = r => YEARS.map(y => { const g = r.filter(m => yearOf(m) === y), a = g.filter(m => m.status === inForce).length, o = g.filter(m => !STEP[m.status]).length;
        return { y, n: g.length, a, o, b: g.length - a - o }; });
      const anyOut = cols.some(({ r }) => r.some(m => !STEP[m.status]));
      const byYear = (r, k) => { const ds = yrs(r), tot = r.length, nm = esc(NAMES[k]);
        const say = d => `${d.y}: ${d.n} of ${tot} first reported, ${d.a} in effect, ${d.b} not yet${d.o ? `, ${d.o} reversed, lapsed or unclear` : ""}`;
        return `<div class="sy" role="img" aria-label="${nm}, measures by the year first reported. ${ds.map(say).join(". ")}.">${ds.map(d => `<div class="syr" data-tip="${nm}, ${say(d)}">
          <span class="syy">${d.y}</span><div class="syt">${!d.n ? "" : `<div class="syb" style="width:${(d.n / tot * 100).toFixed(1)}%">${
            d.a ? `<i class="s" style="flex:${d.a} 1 0"></i>` : ""}${d.b ? `<i class="h" style="flex:${d.b} 1 0"></i>` : ""}${d.o ? `<i class="o" style="flex:${d.o} 1 0"></i>` : ""}</div>`}</div>
          <em>${pct(d.n, tot)}% <small>${d.n ? `${d.a} of ${d.n}` : "–"}</small></em></div>`).join("")}</div>`; };
      const byYearNote = `The year each measure appeared, and how far it has got<span class="sykey"><span><i class="s"></i>In effect</span><span><i class="h"></i>Not yet in effect</span>${
        anyOut ? '<span><i class="o"></i>Reversed, lapsed or unclear</span>' : ""}</span>`;
      const controls = r => { const w = r.filter(m => m.weight); return !w.length ? '<p class="meta">No export controls.</p>' :
        `<div class="csub"><b>${w.length}</b> export control${w.length > 1 ? "s" : ""}</div>` + share(WEIGHTS.map(b => [b, w.filter(m => m.weight.band === b).length]), w.length); };
      const period = state.year || (YEARS.length > 1 ? YEARS[0] + "–" + YEARS[YEARS.length - 1] : YEARS[0]);
      const row = (title, note, f) => `<div class="crow" ${tpl}><div class="chead"><b>${title}</b>${note ? `<span class="meta">${note}</span>` : ""}</div>
        ${cols.map(({ k, r }) => `<div class="ccell"><div class="ccn">${esc(NAMES[k])}</div>${r.length || title === "Measures" ? f(r, k) : '<p class="meta">No measures.</p>'}</div>`).join("")}${spare ? "<div></div>" : ""}</div>`;
      // one sentence on what the columns show, as on the Overview charts
      const some = cols.filter(x => x.r.length), most = Math.max(0, ...some.map(x => x.r.length)), lastStage = STAGES.find(s => STEP[s] === 3);
      const names = a => { const b = a.map(x => `<b>${esc(NAMES[x.k])}</b>`); return b.length < 3 ? b.join(" and ") : b.slice(0, -1).join(", ") + " and " + b[b.length - 1]; };
      const group = ["", "", "two", "three"][cols.length] || "countries shown", kind = mineral ? esc(mineral.toLowerCase()) + " measures" : "measures";
      const tops = some.filter(x => x.r.length === most), inEff = x => x.r.filter(m => m.status === lastStage).length;
      // shares are compared as printed (whole per cent), so two countries on the same figure are both named
      const effPct = x => pct(inEff(x), x.r.length), topPct = Math.max(0, ...some.map(effPct)), far = some.filter(x => effPct(x) === topPct);
      const lead = !some.length ? `None of these countries has ${kind} reported in this period.`
        : (tops.length === cols.length && cols.length > 1 ? `The ${group} have the same number of ${kind}, ${most} each.`
          : `${names(tops)} ${tops.length > 1 ? "have" : "has"} the most ${kind} of the ${group}, ${most}${tops.length > 1 ? " each" : ""}.`) +
          (some.length > 1 && lastStage && far.length < some.length ? (far.length > 1 ? ` ${names(far)} have the largest share ${esc(lastStage.toLowerCase())}, ${topPct}% each.`
            : ` ${names(far)} has the largest share ${esc(lastStage.toLowerCase())}: ${topPct}% of its ${plural(far[0].r.length, "measure")}.`) : "");
      $("compare").innerHTML = `<p class="cooplead clead">${lead}</p>` +
        `<div class="crow top" ${tpl}><div class="chead"><span class="meta">${esc(mineral || "All minerals")} · measures reported ${period}</span></div>
          ${cols.map(({ k }) => `<div class="ccell"><b>${esc(NAMES[k])}</b></div>`).join("")}
          ${spare ? '<button type="button" class="addbtn caddcell">+ Add a country</button>' : ""}</div>` +
        row("Measures", "", r => `<span class="cnum">${r.length}</span><span class="meta"> from ${plural(sourcesOf(r), "source")}</span>`) +
        row("Evidence", "How well the measures are sourced", r => share([["One source only", r.filter(m => m.articles.length === 1).length], ["With an official source", r.filter(m => m.official).length]], r.length)) +
        (state.year || YEARS.length < 2 ? "" : row("First reported", byYearNote, byYear)) +
        row("Stage", "How far measures have got", stageRows) +
        row("Policy area", "The lever being pulled", fixed(AREAS, m => m.area)) +
        row("Value chain", "The stage the measure acts on", fixed(CHAINS, m => m.chain)) +
        row("Export controls", "By the country's weight in world supply", controls) +
        row("World supply", "Share of world mine production, 2025", (r, k) => supply(k)) +
        row("Mineral", "Top 4 across these countries", common(m => m.minerals, 4)) +
        row("Policy goal", "Top 4 across these countries", common(m => m.goals || [], 4)) +
        row("Main partners", "Countries named most often", common(partnersOf, 4)) +
        row("Most covered", "By number of sources", (r, k) => [...r].sort((a, b) => b.articles.length - a.articles.length).slice(0, 3)
          .map(m => `<div class="cm"><a href="${link({ country: k, q: m.title })}">${esc(m.title)}</a><div class="meta">${esc(m.status)} · ${plural(m.articles.length, "source")}</div></div>`).join(""));

      // toolbar: one chip per country (a dropdown to swap it, a cross to remove it), then the filters
      $("cBar").innerHTML = cols.map(({ k }, i) => `<span class="pick">
          <select data-i="${i}" aria-label="Country ${i + 1}">${CODES.filter(o => o === k || !picked.includes(o))
            .map(o => `<option value="${o}"${o === k ? " selected" : ""}>${esc(NAMES[o])}</option>`).join("")}</select>
          ${cols.length > 2 ? `<button type="button" class="x" data-i="${i}" aria-label="Remove ${esc(NAMES[k])}">×</button>` : ""}</span>`).join("") +
        (spare ? '<button type="button" class="addbtn" id="cAdd">+ Add country</button>' : "") +
        `<span class="tsep" aria-hidden="true"></span>
        <label class="ctl"><span>Mineral:</span><select id="cMineral"><option value="">All minerals</option>${minerals.map(x =>
          `<option value="${esc(x)}"${x === mineral ? " selected" : ""}>${esc(x)}</option>`).join("")}</select></label>
        <label class="ctl"><span>Reported in:</span><select id="cYear">${yearOptions()}</select></label>
        <a href="#" id="cReset" class="textbtn">Reset</a>`;
      $("cBar").querySelectorAll(".pick select").forEach(el => { el.onchange = () => { picked[+el.dataset.i] = el.value; draw(); }; });
      $("cBar").querySelectorAll(".pick .x").forEach(el => { el.onclick = () => { picked.splice(+el.dataset.i, 1); draw(); }; });
      document.querySelectorAll("#cAdd,.caddcell").forEach(el => { el.onclick = () => { picked.push(byMeasures.find(k => !picked.includes(k))); draw(); }; });
      $("cMineral").onchange = e => { mineral = e.target.value; draw(); };
      $("cYear").onchange = e => { state.year = e.target.value; store("acm-year", state.year); draw(); };
      $("cReset").onclick = e => { e.preventDefault(); picked = byMeasures.slice(0, 3); mineral = ""; state.year = ""; store("acm-year", ""); draw(); };
      history.replaceState(null, "", location.pathname + "?cmp=" + picked.join(","));
    };
    draw();
  }

  /* ---------- minerals and markets: world shares ---------- */
  function marketPage() {
    const U = DATA.usgs;
    const big = n => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e3 ? Math.round(n / 1e3) + "k" : String(n));
    // mode 0 = mine production, 1 = reserves
    const share = (x, k, mode) => { const world = mode ? U[x].world_res : U[x].world, v = U[x].c[k][mode]; return world && v ? v / world * 100 : null; };
    let mode = 0;

    const drawMarket = () => {
      const what = mode ? "reserves" : "production";
      const ranked = md => Object.keys(U).map(x => {
        const parts = Object.keys(U[x].c).map(k => ({ k, s: share(x, k, md) })).filter(p => p.s != null).sort((a, b) => b.s - a.s);
        return { x, parts, total: parts.reduce((t, p) => t + p.s, 0) };
      }).filter(o => o.parts.length).sort((a, b) => b.total - a.total);
      // a mineral with production figures but no reserve share keeps a card in the Reserves view, so that it is not read as absent
      const list = ranked(mode), missing = mode ? ranked(0).map(o => o.x).filter(x => !list.some(o => o.x === x)) : [];
      const and = a => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0]), low = x => esc(x.toLowerCase());
      const foot = x => { const ms = M.filter(m => m.minerals.includes(x)), controls = ms.filter(m => m.area === "Trade").length;
        return `${MIN[x] && MIN[x].uses.length ? `<div class="mkc-feeds"><span>Feeds</span> ${MIN[x].uses.map(i => esc(SECTORS[i])).join(" · ")}</div>` : ""}
          <div class="mkc-pol"><span>Measures <b>[${ms.length}]</b></span><span>Export controls <b>[${controls}]</b></span></div>`; };
      const bare = x => `<a class="mkc nores" href="${link({ mineral: x })}">
          <div class="mkc-top"><span class="sym">${sym(x)}</span><b>${esc(x)}</b></div>
          <div class="mkc-none"><b>No reserve share</b>The USGS gives no firm world total for these reserves.</div>
          ${foot(x)}</a>`;
      // the finding, stated first: the minerals of which the monitored countries hold more than half
      const who = Object.keys(ALL_NAMES).length, over = list.filter(o => o.total > 50), least = Math.min(...over.map(o => o.total));
      const lead = over.length ? `The ${who} countries ${mode ? "hold" : "mine"} <b>more than ${least >= 200 / 3 ? "two-thirds" : "half"}</b> of the world's ${mode ? "reserves of " : ""}${and(over.map(o => low(o.x)))}.`
        : list.length ? `The ${who} countries ${mode ? "hold" : "mine"} <b>${fmtShare(list[0].total)}</b> of the world's ${low(list[0].x)}${mode ? " reserves" : ""}.` : "";
      const note = missing.length ? `<p class="meta mknote">No reserve share for ${and(missing.map(low))}: the USGS gives their world reserves only as a lower bound ("more than"), or not at all, so a share cannot be worked out.</p>` : "";
      // one card per mineral: 100 squares are the world total, coloured squares the monitored countries (largest holder darkest)
      $("market").innerHTML = `${lead ? `<p class="cooplead">${lead}</p>` : ""}<div class="mkgrid">${list.map(({ x, parts, total }) => {
        let left = Math.min(100, Math.max(1, Math.round(total)));
        const cells = parts.map((p, i) => { const k = Math.min(left, Math.max(i ? 0 : 1, Math.round(p.s))); left -= k; return { p, i, k }; });
        const sq = cells.map(c => Array.from({ length: c.k }, () => `<i class="s${Math.min(c.i, 2)}" data-tip="${esc(ALL_NAMES[c.p.k])}: ${fmtShare(c.p.s)} of world ${what} (${big(U[x].c[c.p.k][mode])} ${U[x].unit})"></i>`).join("")).join("");
        const used = cells.reduce((t, c) => t + c.k, 0);
        return `<a class="mkc" href="${link({ mineral: x })}">
          <div class="mkc-top"><span class="sym">${sym(x)}</span><b>${esc(x)}</b></div>
          <div class="mkc-num">${fmtShare(total)}<span class="meta">of world ${what}</span></div>
          <div class="mkw">${sq}${"<i></i>".repeat(100 - used)}</div>
          <div class="mkc-lab">${parts.slice(0, 3).map((p, i) => `<span><i class="s${Math.min(i, 2)}"></i>${esc(ALL_NAMES[p.k])} <b>${fmtShare(p.s)}</b></span>`).join("")}${parts.length > 3 ? `<span>+${parts.length - 3} more</span>` : ""}</div>
          ${foot(x)}</a>`;
      }).join("")}${missing.map(bare).join("")}</div>${note}`;
      document.querySelectorAll("#mkMode button").forEach((b, i) => { b.classList.toggle("on", i === mode); b.setAttribute("aria-pressed", i === mode); });
    };
    document.querySelectorAll("#mkMode button").forEach((b, i) => { b.onclick = () => { mode = i; drawMarket(); }; });
    drawMarket();

    // scatter: share of world production against number of measures, one circle per country and mineral.
    // Colour is the mineral; size is the tonnage mined, on a log scale because tonnages span seven orders of magnitude.
    // Thirteen hues cannot all be told apart, so larger circles also carry the mineral's symbol and the key picks one mineral out.
    const HUES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647", "#8a5a33", "#0f6b7a", "#7b8794", "#8a9a00", "#a3236b", "#b39ddb"];
    const TONNES = { t: 1, kt: 1e3, "kg platinum": 1e-3 };
    const names = Object.keys(U), hue = x => HUES[names.indexOf(x) % HUES.length];
    const radius = t => 5 + Math.max(0, Math.min(1, (Math.log10(t) - 1) / 7.2)) * 15;
    const tons = t => (t >= 1e6 ? (t / 1e6).toFixed(t < 1e7 ? 1 : 0).replace(/\.0$/, "") + " Mt" : t >= 1e3 ? Math.round(t / 1e3).toLocaleString() + " kt" : Math.round(t).toLocaleString() + " t");
    const pts = [];
    names.forEach(x => Object.keys(U[x].c).forEach(k => {
      const s = share(x, k, 0);
      if (s != null) pts.push({ x, k, s, t: U[x].c[k][0] * (TONNES[U[x].unit] || 1), n: M.filter(m => m.country === k && m.minerals.includes(x)).length });
    }));
    pts.sort((a, b) => b.t - a.t);                               // large circles first, so small ones stay on top
    // styled after a dark annotated scatter: charcoal panel, translucent circles with a white edge, boxed upper-case labels,
    // the finding written inside the panel, and two plain axis lines instead of a grid
    // drawn at the panel's own width (the tab may be hidden at load, so measure the tab box), taller on a phone
    const avail = ((document.querySelector(".tab-content") || document.body).clientWidth || 960) - 78;
    const W = Math.max(280, Math.min(900, avail)), small = W < 600, H = small ? Math.round(W * 1.15) : 500, L = small ? 34 : 52, B = 48, T = 34, R = small ? 10 : 26;
    const maxX = Math.max(10, ...pts.map(p => p.s)) * 1.08, topN = Math.max(5, ...pts.map(p => p.n)), maxY = topN * 1.15;
    // most circles sit under 10% of world supply and under 10 measures, so both scales are stretched at the low end
    // (square root, as on the Market weight tab) to keep them apart
    const X = v => L + Math.sqrt(v / maxX) * (W - L - R), Y = v => H - B - Math.sqrt(v / maxY) * (H - B - T);
    const xTicks = [0, 2, 10, 30, 50, 80].filter(v => v < maxX), yTicks = [1, 5, 10, 20, 30, 50, 80].filter(v => v <= topN);
    const sizes = [100, 1e5, 1e8], rad = t => radius(t) * (small ? .75 : 1), dia = t => 2 * rad(t), inSym = p => radius(p.t) >= 12 && sym(p.x).length <= 3;
    const lead = [...pts].sort((p, q) => q.s * q.n - p.s * p.n)[0];
    const squares = pts.map(p => { const sd = dia(p.t); return { p, x: X(p.s) - sd / 2, y: Y(p.n) - sd / 2, w: sd, h: sd }; });
    const boxes = [], tags = pts.filter(p => p.s > 8 || p.n >= topN * .4).sort((p, q) => q.s * q.n - p.s * p.n).slice(0, small ? 8 : 99).map(p => {
      const text = (ALL_NAMES[p.k] + (inSym(p) ? "" : " · " + sym(p.x))).toUpperCase(), w = text.length * 6.6 + 14, h = 18, sd = dia(p.t);
      const cx = X(p.s), cy = Y(p.n), xc = Math.min(Math.max(cx - sd / 2, L + 4), W - R - w);
      // above, below, right, then left of its circle; a label that would cover another label or another circle is left out
      const tries = [[xc, cy - sd / 2 - h - 5], [xc, cy + sd / 2 + 5], [cx + sd / 2 + 6, cy - h / 2], [cx - sd / 2 - 6 - w, cy - h / 2]];
      const hits = (o, x, y, gap) => x < o.x + o.w + gap && o.x < x + w + gap && y < o.y + o.h + gap && o.y < y + h + gap;
      const at = tries.find(([x, y]) => x >= L + 2 && x + w <= W - R + 2 && y > 2 && y + h < H - B - 3 && !boxes.some(o => hits(o, x, y, 3)) && !squares.some(o => o.p !== p && hits(o, x, y, 1)));
      if (!at) return ""; const [x, y] = at; boxes.push({ x, y, w, h });
      return `<g class="dlab" data-x="${esc(p.x)}"><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="3"/><text x="${(x + 7).toFixed(1)}" y="${(y + 12.8).toFixed(1)}">${esc(text)}</text></g>`; }).join("");
    $("scatter").innerHTML = `<div class="scpanel">
      ${lead ? `<p class="schead"><b>${esc(ALL_NAMES[lead.k])}</b> mines <b>${fmtShare(lead.s)}</b> of the world's <b style="color:${hue(lead.x)}">${esc(lead.x.toLowerCase())}</b> and has ${plural(lead.n, "measure")} on it.</p>
      <p class="scsub">Circles high and to the right are where a large supplier is also an active one.</p>` : ""}
      <svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Share of world production against number of measures, one circle per country and mineral, coloured by mineral and sized by tonnage">
      <text x="${small ? 0 : L - 40}" y="14" class="axname">Measures</text>
      <text x="${W - R}" y="${H - 6}" text-anchor="end" class="axname">${small ? "Share of world production" : "Share of world mine production"}</text>
      <line x1="${L}" x2="${L}" y1="${T - 8}" y2="${H - B}" class="axis"/><line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="axis"/>
      ${yTicks.map(v => `<line x1="${L - 5}" x2="${L}" y1="${Y(v)}" y2="${Y(v)}" class="axis"/><text x="${L - 10}" y="${Y(v) + 4}" text-anchor="end" class="tick">${v}</text>`).join("")}
      ${xTicks.map(v => `<line x1="${X(v)}" x2="${X(v)}" y1="${H - B}" y2="${H - B + 5}" class="axis"/><text x="${X(v)}" y="${H - B + 20}" text-anchor="middle" class="tick">${v}%</text>`).join("")}
      ${pts.map(p => { return `<circle cx="${X(p.s).toFixed(1)}" cy="${Y(p.n).toFixed(1)}" r="${rad(p.t).toFixed(1)}" fill="${hue(p.x)}" class="dot" tabindex="0" data-x="${esc(p.x)}" data-go="${link({ country: p.k, mineral: p.x })}"
          data-tip="${esc(ALL_NAMES[p.k])} · ${esc(p.x)}: ${tons(p.t)} mined, ${fmtShare(p.s)} of world production, ${plural(p.n, "measure")}"/>
        ${inSym(p) ? `<text x="${X(p.s)}" y="${Y(p.n) + 3.8}" text-anchor="middle" class="dsym" data-x="${esc(p.x)}">${sym(p.x)}</text>` : ""}`; }).join("")}
      ${tags}</svg></div>
      <div class="sclegend">
        <div class="sckeys" role="group" aria-label="Minerals">${names.filter(x => pts.some(p => p.x === x)).map(x =>
          `<button type="button" class="sckey" data-x="${esc(x)}" aria-pressed="false"><i style="background:${hue(x)}"></i>${esc(x)}</button>`).join("")}</div>
        <div class="scsize"><span>Tonnes mined in 2025</span>${(() => {
          // the three sizes are nested on one baseline, largest outside, each with a short rule from its top to its label
          const rs = sizes.map(rad), big = rs[2], base = 2 * big + 10, cx = big + 2, lx = 2 * big + 16, ly = [];
          for (let i = 2; i >= 0; i--) ly[i] = Math.max(base - 2 * rs[i], i < 2 ? ly[i + 1] + 12.5 : 0);
          const hgt = Math.max(base, ly[0] + 5) + 2, f = v => v.toFixed(1);
          return `<svg viewBox="0 0 ${f(lx + 52)} ${f(hgt)}" width="${f(lx + 52)}" height="${f(hgt)}" aria-hidden="true">${sizes.map((t, i) => { const top = base - 2 * rs[i];
            return `<circle cx="${f(cx)}" cy="${f(base - rs[i])}" r="${f(rs[i])}" class="szc"/><polyline points="${f(cx)},${f(top)} ${f(lx - 10)},${f(top)} ${f(lx - 4)},${f(ly[i])}" class="szl"/><text x="${f(lx)}" y="${f(ly[i] + 3.8)}" class="tick">${tons(t)}</text>`; }).join("")}</svg>`; })()}</div>
      </div>`;
    // plain click handlers: Quarto's navigation script cannot handle links inside an SVG
    const box = $("scatter");
    let locked = "";
    const focusOn = x => box.querySelectorAll(".dot,.dlab,.dsym").forEach(el => el.classList.toggle("dim", !!x && el.dataset.x !== x));
    box.querySelectorAll(".dot").forEach(d => {
      d.onclick = () => { location.href = d.dataset.go; };
      d.onkeydown = e => { if (e.key === "Enter") location.href = d.dataset.go; };
    });
    box.querySelectorAll(".sckey").forEach(b => {
      b.onmouseenter = b.onfocus = () => focusOn(b.dataset.x);
      b.onmouseleave = b.onblur = () => focusOn(locked);
      b.onclick = () => {
        locked = locked === b.dataset.x ? "" : b.dataset.x;
        box.querySelectorAll(".sckey").forEach(o => { o.classList.toggle("on", o.dataset.x === locked); o.setAttribute("aria-pressed", String(o.dataset.x === locked)); });
        focusOn(locked);
      };
    });
  }

  /* ---------- methodology page ---------- */
  function methodologyPage() {
    const s = DATA.stats;
    const steps = [
      ["1 · Collect", s.retrieved, `Press articles from news search and outlet feeds, plus ${Number(s.official_items).toLocaleString()} publications from government and state-company websites.`],
      ["2 · Match", s.candidates, `The headline names one of the ${Object.keys(ALL_NAMES).length} countries and a mining term.`],
      ["3 · Screen", s.screened, `The full text reports a government body acting on a critical mineral (${Number(s.official_screened).toLocaleString()} of these are official publications).`],
      ["4 · Extract & merge", M.length, "Distinct measures, with repeat reports of the same action merged into one."],
    ];
    $("funnel").innerHTML = steps.map(([k, n, p]) => `<div class="step"><span class="k">${k}</span><b>${Number(n).toLocaleString()}</b>
      <span class="track"><i style="width:${Math.max(2, Math.sqrt(n / steps[0][1]) * 100)}%"></i></span><p>${p}</p></div>`).join("");
    if ($("vCite")) $("vCite").textContent = `${location.origin}${location.pathname.replace(/[^/]*$/, "")} (data as of ${fmtDate(s.built)}).`;
    $("asof").textContent = `Articles dated ${fmtDate(s.from)} to ${fmtDate(s.to)}. Site built ${fmtDate(s.built)}. Bar lengths use a square-root scale so the small steps stay visible.`;

    if ($("vInstruments")) $("vInstruments").innerHTML = `<table class="vt"><tr><th>Policy area</th><th>Instrument</th><th>What it covers</th><th class="num">Measures</th></tr>
      ${V.areas.map(a => { const list = V.instruments.filter(i => i.area === a.name);
        return list.map((i, j) => `<tr${j ? "" : ' class="first"'}>${j ? "" : `<th rowspan="${list.length}"><b>${esc(a.name)}</b><span>${esc(a.desc)}</span></th>`}
          <td><a href="${link({ instrument: i.name })}">${esc(i.name)}</a></td><td>${esc(i.desc)}</td><td class="num" data-l="Measures">${M.filter(m => m.instrument === i.name).length}</td></tr>`).join(""); }).join("")}</table>`;
    if ($("vSourceMix")) { const n = k => M.filter(m => sourceType(m) === k).length;
      $("vSourceMix").textContent = `Of the ${M.length} measures, ${n("Press only")} rest on press reports alone, ${n("Official source only")} on an official publication alone, and ${n("Press and official source")} on both.`; }
    if ($("vStages")) $("vStages").innerHTML = `<table class="vt"><tr><th>Stage</th><th>Meaning</th><th class="num">Measures</th></tr>
      ${V.stages.map(st => `<tr class="first"><td>${stageMark(st.name)}</td><td>${esc(st.desc)}</td><td class="num" data-l="Measures">${M.filter(m => m.status === st.name).length}</td></tr>`).join("")}</table>`;
    if ($("vChain")) $("vChain").innerHTML = `<table class="vt"><tr><th>Value chain</th><th>Meaning</th><th class="num">Measures</th></tr>
      ${(V.chains || []).map(c => `<tr class="first"><td><a href="${link({ chain: c.name })}">${esc(c.name)}</a></td><td>${esc(c.desc)}</td><td class="num" data-l="Measures">${M.filter(m => m.chain === c.name).length}</td></tr>`).join("")}</table>`;
    if ($("vCoop")) $("vCoop").innerHTML = `<table class="vt"><tr><th>Cooperation</th><th>Meaning</th><th class="num">Measures</th></tr>
      ${(V.cooperation || []).map(c => `<tr class="first"><td>${esc(c.name)}</td><td>${esc(c.desc)}</td><td class="num" data-l="Measures">${M.filter(m => m.cooperation === c.name).length}</td></tr>`).join("")}</table>`;
    if ($("vWeight")) $("vWeight").innerHTML = `<table class="vt"><tr><th>Market weight</th><th>Meaning</th><th class="num">Export controls</th></tr>
      ${(V.weights || []).map(w => `<tr class="first"><td>${esc(w.name)}</td><td>${esc(w.desc)}</td><td class="num" data-l="Export controls">${M.filter(m => m.weight && m.weight.band === w.name).length}</td></tr>`).join("")}</table>`;
    if ($("vLevel")) { const none = M.filter(m => !m.level).length;
      $("vLevel").innerHTML = `<table class="vt"><tr><th>Level</th><th>Meaning</th><th class="num">Measures</th></tr>
      ${(V.levels || []).map(l => `<tr class="first"><td>${esc(l.name)}</td><td>${esc(l.desc)}</td><td class="num" data-l="Measures">${M.filter(m => m.level === l.name).length}</td></tr>`).join("")}
      ${none ? `<tr class="first"><td>Not recorded</td><td>No level was recorded for the measure</td><td class="num" data-l="Measures">${none}</td></tr>` : ""}</table>`; }
    if ($("vGoals")) $("vGoals").innerHTML = `<table class="vt"><tr><th>Goal</th><th>Meaning</th><th class="num">Measures</th></tr>
      ${(V.goals || []).map(g => `<tr class="first"><td>${esc(g.name)}</td><td>${esc(g.desc)}</td><td class="num" data-l="Measures">${M.filter(m => (m.goals || []).includes(g.name)).length}</td></tr>`).join("")}</table>`;
    if ($("vMinerals")) $("vMinerals").innerHTML = Object.keys(MIN).map(x => `<a class="tag" href="${link({ mineral: x })}"><b>${sym(x)}</b>${esc(x)}</a>`).join("");
  }

  /* ---------- tooltip ---------- */
  function showTip(target, x, y) {
    const tip = $("tip");
    if (!tip) return;
    const t = target && target.closest && target.closest("[data-tip]");
    if (!t) { tip.style.display = "none"; return; }
    tip.textContent = t.dataset.tip;
    tip.style.display = "block";
    tip.style.left = Math.max(8, Math.min(x + 12, innerWidth - tip.offsetWidth - 8)) + "px";
    tip.style.top = (y + 16 + tip.offsetHeight > innerHeight ? y - tip.offsetHeight - 10 : y + 16) + "px";
  }
  document.addEventListener("mousemove", e => showTip(e.target, e.clientX, e.clientY));
  document.addEventListener("focusin", e => { const r = e.target.getBoundingClientRect(); showTip(e.target, r.left, r.bottom - 8); });
  document.addEventListener("focusout", () => showTip(null));

  /* ---------- access ---------- */
  document.body.insertAdjacentHTML("afterbegin", '<a class="skip" href="#quarto-document-content">Skip to content</a>');
  // chart squares, bars and ticks are links with no text: each takes its tooltip as its name, so keyboard and
  // screen-reader users hear what it is. The charts are redrawn on every filter change, so new ones are named as they appear.
  const nameMarks = root => { if (!root.querySelectorAll) return;
    [...(root.matches && root.matches("[data-tip]") ? [root] : []), ...root.querySelectorAll("a[data-tip],[tabindex][data-tip],[data-go][data-tip]")].forEach(el => {
      if (el.hasAttribute("aria-label") || el.textContent.trim()) return;
      el.setAttribute("aria-label", el.dataset.tip);
      if (el.tagName !== "A" && el.dataset.go && !el.hasAttribute("role")) el.setAttribute("role", "link");
    }); };
  new MutationObserver(list => list.forEach(r => r.addedNodes.forEach(nameMarks))).observe(document.body, { childList: true, subtree: true });
  document.querySelectorAll(".quarto-color-scheme-toggle:not([aria-label])").forEach(el => el.setAttribute("aria-label", "Switch between light and dark"));

  /* ---------- start ---------- */
  render();
  if ($("list")) measuresPage();
  if ($("compare")) comparePage();
  if ($("market") && DATA.usgs) marketPage();
  if ($("funnel")) methodologyPage();
  // The headline dropdowns are sized from their text, so size them again once the web font has arrived.
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() =>
    document.querySelectorAll("h1.sentence select.inl").forEach(fitSelect));
})();
