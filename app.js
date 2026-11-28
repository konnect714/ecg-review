// 수술 중 ECG 판독 도구 — 서버 통신 없음 (index.html의 CSP가 connect-src 'none'으로 막는다).
// 본 판독: 사용자가 고른 로컬 폴더의 그림을 blob URL로만 띄우고, 결과는 localStorage와 내려받는 CSV에만 남긴다.
// 판독자는 판정과 함께 "근거 구간"(그림 위 드래그: P/QRS/T/RR/잡음)과 "근거 항목"을 남긴다 → 모델 히트맵과 비교용.
(function () {
  "use strict";
  const T = ["noise", "af", "pvc", "pac"];
  const NAMES = { noise: "잡음", af: "AF", pvc: "PVC", pac: "PAC", normal: "정상" };
  const EVID = ["irregular_rr", "absent_p", "abnormal_p", "wide_qrs", "premature", "comp_pause", "baseline_noise", "lead_off"];
  const $ = (id) => document.getElementById(id);
  let S = null; // {mode, pkg, ids, src, truth?, i, lab, axes:[x0,x1], win}
  let brush = "noise";

  const key = () => `ecgrev:${S.mode}:${S.pkg}:${$("reader").value}`;
  const emptyLab = () => ({ noise: 0, af: 0, pvc: 0, pac: 0, uncertain: 0, comment: "", done: 0, ev: [], spans: [] });
  const persist = () => localStorage.setItem(key(), JSON.stringify({ i: S.i, lab: S.lab }));
  const cur = () => S.lab[S.ids[S.i]];

  function begin(mode, pkg, ids, src, truth, axes, win, beats) {
    S = { mode, pkg, ids, src, truth, i: 0, lab: {}, axes: axes || [0.0139, 0.983], win: win || 10, beats: beats || {} };
    const saved = localStorage.getItem(key());
    if (saved) {
      const o = JSON.parse(saved);
      S.lab = o.lab || {}; S.i = Math.min(o.i || 0, ids.length - 1);
    }
    ids.forEach((id) => { S.lab[id] = Object.assign(emptyLab(), S.lab[id] || {}); });
    $("start").classList.add("hidden"); $("summary").classList.add("hidden"); $("work").classList.remove("hidden");
    $("mode").textContent = mode === "practice" ? "연습 (정답 표시)" : `본 판독 · ${$("reader").value}`;
    show();
  }

  // ---- 근거 구간 (초 단위 ↔ 화면 픽셀). 클릭 = 박동 위치로 자동 구간, 끌기 = 고른 색으로 자유 구간
  const LABEL = { p: "P파", qrs: "QRS", t: "T파", rr: "RR 간격", noise: "잡음" };
  function secAt(clientX) {
    const r = $("img").getBoundingClientRect();
    const f = (clientX - r.left) / r.width;
    const s = ((f - S.axes[0]) / (S.axes[1] - S.axes[0])) * S.win;
    return Math.max(0, Math.min(S.win, s));
  }
  const pct = (t) => 100 * (S.axes[0] + (t / S.win) * (S.axes[1] - S.axes[0]));
  function place(el, t0, t1) { el.style.left = pct(t0) + "%"; el.style.width = (pct(t1) - pct(t0)) + "%"; }
  function autoSpan(t) {
    const B = (S.beats[S.ids[S.i]] || []).slice().sort((x, y) => x - y);
    if (!B.length) return null;
    let i = 0;
    B.forEach((r, k) => { if (Math.abs(t - r) < Math.abs(t - B[i])) i = k; });
    const R = B[i], dt = t - R, w = S.win, c = (x) => Math.max(0, Math.min(w, x));
    if (Math.abs(dt) <= 0.07) return { type: "qrs", t0: c(R - 0.06), t1: c(R + 0.06) };
    if (dt < -0.07 && dt >= -0.28) return { type: "p", t0: c(R - 0.25), t1: c(R - 0.08) };
    if (dt > 0.07 && dt <= 0.45) return { type: "t", t0: c(R + 0.10), t1: c(R + 0.40) };
    const prev = B.filter((r) => r <= t).pop(), next = B.find((r) => r > t);
    if (prev === undefined || next === undefined) return null;
    return { type: "rr", t0: prev, t1: next };
  }
  const overlap = (a, b) => Math.max(0, Math.min(a.t1, b.t1) - Math.max(a.t0, b.t0)) / Math.max(1e-6, Math.min(a.t1 - a.t0, b.t1 - b.t0));
  function toggleSpan(sp) {
    const full = (x) => x.t0 <= 0.01 && x.t1 >= S.win - 0.01;
    const L = cur(), k = L.spans.findIndex((x) => x.type === sp.type && !full(x) && overlap(x, sp) > 0.5);
    if (k >= 0) L.spans.splice(k, 1);
    else L.spans.push({ type: sp.type, t0: +sp.t0.toFixed(3), t1: +sp.t1.toFixed(3) });
    persist(); drawSpans();
  }
  function drawSpans() {
    const box = $("spans"); box.innerHTML = "";
    cur().spans.forEach((sp, k) => {
      const d = document.createElement("div");
      d.className = "span " + sp.type; place(d, sp.t0, sp.t1);
      box.appendChild(d);
    });
    const g = document.createElement("div"); g.id = "ghost"; g.className = "ghost hidden"; g.appendChild(document.createElement("span"));
    box.appendChild(g);
  }
  function ghost(sp) {
    const g = $("ghost"); if (!g) return;
    if (!sp) { g.classList.add("hidden"); return; }
    g.classList.remove("hidden"); place(g, sp.t0, sp.t1);
    g.firstChild.textContent = LABEL[sp.type] + (sp.type === "rr" ? ` ${(sp.t1 - sp.t0).toFixed(2)}초` : "");
  }
  let press = null;
  $("wrap").addEventListener("mousedown", (e) => {
    if (!S || e.button !== 0) return;
    press = { x: e.clientX, t0: secAt(e.clientX), el: null }; e.preventDefault();
  });
  $("wrap").addEventListener("mouseleave", () => ghost(null));
  $("wrap").addEventListener("contextmenu", (e) => {  // 오른쪽 클릭 = 그 자리의 가장 짧은 구간 지우기
    e.preventDefault();
    const t = secAt(e.clientX), L = cur();
    let best = -1;
    L.spans.forEach((x, k) => { if (x.t0 <= t && t <= x.t1 && (best < 0 || x.t1 - x.t0 < L.spans[best].t1 - L.spans[best].t0)) best = k; });
    if (best >= 0) { L.spans.splice(best, 1); persist(); drawSpans(); }
  });
  window.addEventListener("mousemove", (e) => {
    if (!S || $("work").classList.contains("hidden")) return;
    if (!press) {
      const r = $("img").getBoundingClientRect();
      ghost(e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom ? autoSpan(secAt(e.clientX)) : null);
      return;
    }
    if (!press.el && Math.abs(e.clientX - press.x) > 4) {
      press.el = document.createElement("div"); press.el.className = "span " + brush; $("spans").appendChild(press.el); ghost(null);
    }
    if (press.el) { const t1 = secAt(e.clientX); place(press.el, Math.min(press.t0, t1), Math.max(press.t0, t1)); }
  });
  window.addEventListener("mouseup", (e) => {
    if (!press) return;
    const p = press; press = null;
    if (p.el) {
      const t1 = secAt(e.clientX), lo = Math.min(p.t0, t1), hi = Math.max(p.t0, t1);
      if (hi - lo >= 0.02) cur().spans.push({ type: brush, t0: +lo.toFixed(3), t1: +hi.toFixed(3) });
      persist(); drawSpans();
    } else {
      const sp = autoSpan(p.t0);
      if (sp) toggleSpan(sp);
    }
  });
  document.querySelectorAll(".br[data-b]").forEach((b) => (b.onclick = () => {
    brush = b.dataset.b; document.querySelectorAll(".br[data-b]").forEach((x) => x.classList.toggle("on", x === b));
  }));
  function toggleFull(type) {  // 전체 구간끼리만 켜고 끔 (박동 단위 구간은 건드리지 않음)
    const L = cur(), k = L.spans.findIndex((x) => x.type === type && x.t0 <= 0.01 && x.t1 >= S.win - 0.01);
    if (k >= 0) L.spans.splice(k, 1); else L.spans.push({ type, t0: 0, t1: S.win });
    persist(); drawSpans();
  }
  $("all-rr").onclick = () => toggleFull("rr");
  $("all-noise").onclick = () => toggleFull("noise");
  $("undo-span").onclick = () => { cur().spans.pop(); persist(); drawSpans(); };
  $("clear-spans").onclick = () => { cur().spans = []; persist(); drawSpans(); };
  document.querySelectorAll(".evidence input").forEach((c) => (c.onchange = () => {
    const L = cur(), e = c.dataset.e;
    L.ev = c.checked ? Array.from(new Set([...L.ev, e])) : L.ev.filter((x) => x !== e);
    persist();
  }));

  function show() {
    const id = S.ids[S.i], L = S.lab[id];
    $("img").src = S.src[id];
    $("pos").textContent = `${S.i + 1} / ${S.ids.length}  (${id})`;
    const done = S.ids.filter((x) => S.lab[x].done).length;
    $("prog").style.width = `${(100 * done) / S.ids.length}%`;
    document.querySelectorAll(".lab").forEach((b) => {
      const k = b.dataset.k;
      b.classList.toggle("on", k === "normal" ? L.done && !T.some((t) => L[t]) : !!L[k]);
    });
    document.querySelectorAll(".evidence input").forEach((c) => (c.checked = L.ev.includes(c.dataset.e)));
    $("comment").value = L.comment || "";
    $("answer").classList.add("hidden");
    drawSpans();
  }

  function toggle(k) {
    const L = cur();
    if (k === "normal") { T.forEach((t) => (L[t] = 0)); }
    else if (k === "uncertain") { L.uncertain = L.uncertain ? 0 : 1; }
    else {
      L[k] = L[k] ? 0 : 1;
      if (k === "noise" && L.noise) { L.af = L.pvc = L.pac = 0; }
      if (k !== "noise" && L[k]) { L.noise = 0; }
      if (k === "af" && L.af) { L.pac = 0; }
    }
    L.done = 1; persist(); show();
  }

  function reveal() {
    const id = S.ids[S.i], L = S.lab[id], y = S.truth[id];
    const mine = T.filter((t) => L[t]), ref = T.filter((t, j) => y[j] === 1);
    const ok = mine.length === ref.length && mine.every((t) => ref.includes(t));
    const fmt = (a) => (a.length ? a.map((t) => NAMES[t]).join(" + ") : "정상");
    const a = $("answer");
    a.className = "answer " + (ok ? "ok" : "bad");
    a.textContent = `${ok ? "일치" : "불일치"} — 내 판독: ${fmt(mine)} / 전문의 정답: ${fmt(ref)}`;
    return ok;
  }

  function next() {
    const L = cur();
    if (!L.done) { L.done = 1; persist(); }
    if (S.mode === "practice" && $("answer").classList.contains("hidden")) { reveal(); return; }
    if (S.i < S.ids.length - 1) { S.i++; persist(); show(); } else { finish(); }
  }

  function csv() {
    const q = (s) => '"' + String(s || "").replace(/"/g, "'") + '"';
    const rows = ["id,noise,af,pvc,pac,uncertain,evidence,spans,comment"];
    S.ids.forEach((id) => {
      const L = S.lab[id];
      if (!L.done) return;
      const sp = L.spans.map((s) => `${s.type}:${s.t0}-${s.t1}`).join("|");
      rows.push([id, L.noise, L.af, L.pvc, L.pac, L.uncertain, q(L.ev.join(";")), q(sp), q(L.comment)].join(","));
    });
    return rows.join("\n") + "\n";
  }

  function save() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv()], { type: "text/csv" }));
    a.download = (S.mode === "practice" ? "practice_" : "") + `labels_${$("reader").value}.csv`;
    a.click();
  }

  function finish() {
    const box = $("summary");
    box.innerHTML = "";
    const h = document.createElement("h2");
    box.appendChild(h);
    if (S.mode === "practice") {
      h.textContent = "연습 결과 — 전문의 정답과의 일치";
      const tb = document.createElement("table");
      tb.innerHTML = "<tr><th>항목</th><th>정답 양성</th><th>내가 잡은 것</th><th>민감도</th><th>특이도</th></tr>";
      T.forEach((t, j) => {
        let tp = 0, fn = 0, fp = 0, tn = 0;
        S.ids.forEach((id) => {
          const y = S.truth[id][j], p = S.lab[id][t];
          if (y === null) return;
          if (y && p) tp++; else if (y) fn++; else if (p) fp++; else tn++;
        });
        const r = tb.insertRow();
        [NAMES[t], tp + fn, tp + fp, tp + fn ? (tp / (tp + fn)).toFixed(2) : "-", tn + fp ? (tn / (tn + fp)).toFixed(2) : "-"]
          .forEach((v) => (r.insertCell().textContent = v));
      });
      box.appendChild(tb);
    } else {
      const done = S.ids.filter((x) => S.lab[x].done).length;
      h.textContent = `본 판독 ${done} / ${S.ids.length} 완료`;
      const p = document.createElement("p");
      p.textContent = "판독지 저장(CSV)을 눌러 labels 파일을 내려받고, 판독 패키지 폴더에 넣어 주세요. 이 페이지는 아무것도 전송하지 않습니다.";
      box.appendChild(p);
    }
    const b = document.createElement("button"); b.className = "primary"; b.textContent = "판독지 저장 (CSV)"; b.onclick = save;
    box.appendChild(b);
    const back = document.createElement("button"); back.textContent = "처음으로"; back.onclick = home; back.style.marginLeft = "8px";
    box.appendChild(back);
    $("work").classList.add("hidden"); box.classList.remove("hidden");
  }

  function home() {
    $("work").classList.add("hidden"); $("summary").classList.add("hidden"); $("start").classList.remove("hidden");
  }

  // ---- 연습
  $("btn-practice").onclick = () => {
    const P = window.PRACTICE;
    if (!P) { alert("연습 데이터를 불러오지 못했습니다."); return; }
    const src = {}, truth = {}, beats = {};
    P.items.forEach((it) => { src[it.id] = "practice/" + it.id + ".png"; truth[it.id] = it.y; beats[it.id] = it.beats || []; });
    begin("practice", P.version, P.items.map((x) => x.id), src, truth, P.axes, P.win_sec, beats);
  };

  // ---- 본 판독: 로컬 폴더
  $("pkg").onchange = async (e) => {
    const files = Array.from(e.target.files || []);
    const man = files.find((f) => f.name === "manifest.json");
    if (!man) { alert("manifest.json이 없습니다. 판독 패키지 폴더 전체를 골라 주세요."); return; }
    const M = JSON.parse(await man.text());
    const src = {};
    files.forEach((f) => { const m = f.name.match(/^(R\d+)\.png$/); if (m) src[m[1]] = URL.createObjectURL(f); });
    const ids = M.items.filter((id) => src[id]);
    if (!ids.length) { alert("strips 폴더의 그림을 찾지 못했습니다."); return; }
    begin("review", M.package, ids, src, null, M.axes, M.win_sec, M.beats);
  };

  document.querySelectorAll(".lab").forEach((b) => (b.onclick = () => toggle(b.dataset.k)));
  $("next").onclick = next;
  $("prev").onclick = () => { if (S.i > 0) { S.i--; persist(); show(); } };
  $("save").onclick = save;
  $("home").onclick = home;
  $("comment").oninput = (e) => { cur().comment = e.target.value; persist(); };
  document.addEventListener("keydown", (e) => {
    if (!S || $("work").classList.contains("hidden") || e.target.id === "comment") return;
    const map = { "0": "normal", "1": "noise", "2": "af", "3": "pvc", "4": "pac", u: "uncertain", U: "uncertain" };
    const sk = { r: "all-rr", R: "all-rr", n: "all-noise", N: "all-noise", z: "undo-span", Z: "undo-span" };
    if (map[e.key]) { toggle(map[e.key]); e.preventDefault(); }
    else if (sk[e.key]) { $(sk[e.key]).click(); e.preventDefault(); }
    else if (e.key === "Enter" || e.key === "ArrowRight") { next(); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { $("prev").click(); e.preventDefault(); }
  });
})();
