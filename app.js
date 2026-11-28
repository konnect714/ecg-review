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
  let brush = "p";

  const key = () => `ecgrev:${S.mode}:${S.pkg}:${$("reader").value}`;
  const emptyLab = () => ({ noise: 0, af: 0, pvc: 0, pac: 0, uncertain: 0, comment: "", done: 0, ev: [], spans: [] });
  const persist = () => localStorage.setItem(key(), JSON.stringify({ i: S.i, lab: S.lab }));
  const cur = () => S.lab[S.ids[S.i]];

  function begin(mode, pkg, ids, src, truth, axes, win) {
    S = { mode, pkg, ids, src, truth, i: 0, lab: {}, axes: axes || [0.0139, 0.983], win: win || 10 };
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

  // ---- 근거 구간 (초 단위 ↔ 화면 픽셀)
  function secAt(clientX) {
    const r = $("img").getBoundingClientRect();
    const f = (clientX - r.left) / r.width;
    const s = ((f - S.axes[0]) / (S.axes[1] - S.axes[0])) * S.win;
    return Math.max(0, Math.min(S.win, s));
  }
  function drawSpans() {
    const box = $("spans"); box.innerHTML = "";
    const L = cur(), a = S.axes, w = S.win;
    L.spans.forEach((sp, k) => {
      const d = document.createElement("div");
      d.className = "span " + sp.type;
      d.style.left = (100 * (a[0] + (sp.t0 / w) * (a[1] - a[0]))) + "%";
      d.style.width = (100 * ((sp.t1 - sp.t0) / w) * (a[1] - a[0])) + "%";
      d.title = `${sp.type} ${sp.t0.toFixed(2)}–${sp.t1.toFixed(2)}초 (클릭하면 지움)`;
      d.onclick = (e) => { e.stopPropagation(); L.spans.splice(k, 1); persist(); drawSpans(); };
      box.appendChild(d);
    });
  }
  let drag = null;
  $("wrap").addEventListener("mousedown", (e) => {
    if (!S || e.button !== 0 || e.target.classList.contains("span")) return;
    drag = { t0: secAt(e.clientX), el: document.createElement("div") };
    drag.el.className = "span " + brush; $("spans").appendChild(drag.el);
    e.preventDefault();
  });
  window.addEventListener("mousemove", (e) => {
    if (!drag) return;
    const a = S.axes, w = S.win, t1 = secAt(e.clientX), lo = Math.min(drag.t0, t1), hi = Math.max(drag.t0, t1);
    drag.el.style.left = (100 * (a[0] + (lo / w) * (a[1] - a[0]))) + "%";
    drag.el.style.width = (100 * ((hi - lo) / w) * (a[1] - a[0])) + "%";
  });
  window.addEventListener("mouseup", (e) => {
    if (!drag) return;
    const t1 = secAt(e.clientX), lo = Math.min(drag.t0, t1), hi = Math.max(drag.t0, t1);
    drag = null;
    if (hi - lo >= 0.02) { cur().spans.push({ type: brush, t0: +lo.toFixed(3), t1: +hi.toFixed(3) }); persist(); }
    drawSpans();
  });
  document.querySelectorAll(".br").forEach((b) => (b.onclick = () => {
    brush = b.dataset.b; document.querySelectorAll(".br").forEach((x) => x.classList.toggle("on", x === b));
  }));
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
    const src = {}, truth = {};
    P.items.forEach((it) => { src[it.id] = "practice/" + it.id + ".png"; truth[it.id] = it.y; });
    begin("practice", P.version, P.items.map((x) => x.id), src, truth, P.axes, P.win_sec);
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
    begin("review", M.package, ids, src, null, M.axes, M.win_sec);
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
    if (map[e.key]) { toggle(map[e.key]); e.preventDefault(); }
    else if (e.key === "Enter" || e.key === "ArrowRight") { next(); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { $("prev").click(); e.preventDefault(); }
  });
})();
