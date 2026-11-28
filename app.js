// 수술 중 ECG 판독 도구 — 서버 통신 없음 (index.html의 CSP가 connect-src 'none'으로 막는다).
// 본 판독: 사용자가 고른 로컬 폴더의 그림을 blob URL로만 띄우고, 결과는 localStorage와 내려받는 CSV에만 남긴다.
(function () {
  "use strict";
  const T = ["noise", "af", "pvc", "pac"];
  const NAMES = { noise: "잡음", af: "AF", pvc: "PVC", pac: "PAC", normal: "정상" };
  const $ = (id) => document.getElementById(id);
  let S = null; // {mode, pkg, ids, src: id->url, truth?, i, lab: id->{noise,af,pvc,pac,uncertain,comment}}

  const key = () => `ecgrev:${S.mode}:${S.pkg}:${$("reader").value}`;
  const emptyLab = () => ({ noise: 0, af: 0, pvc: 0, pac: 0, uncertain: 0, comment: "", done: 0 });
  const persist = () => localStorage.setItem(key(), JSON.stringify({ i: S.i, lab: S.lab }));

  function begin(mode, pkg, ids, src, truth) {
    S = { mode, pkg, ids, src, truth, i: 0, lab: {} };
    const saved = localStorage.getItem(key());
    if (saved) {
      const o = JSON.parse(saved);
      S.lab = o.lab || {}; S.i = Math.min(o.i || 0, ids.length - 1);
    }
    ids.forEach((id) => { if (!S.lab[id]) S.lab[id] = emptyLab(); });
    $("start").classList.add("hidden"); $("summary").classList.add("hidden"); $("work").classList.remove("hidden");
    $("mode").textContent = mode === "practice" ? "연습 (정답 표시)" : `본 판독 · ${$("reader").value}`;
    $("save").classList.toggle("hidden", mode === "practice");
    show();
  }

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
    $("comment").value = L.comment || "";
    $("answer").classList.add("hidden");
  }

  function toggle(k) {
    const L = S.lab[S.ids[S.i]];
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
    const L = S.lab[S.ids[S.i]];
    if (!L.done) { L.done = 1; persist(); }
    if (S.mode === "practice" && $("answer").classList.contains("hidden")) { reveal(); return; }
    if (S.i < S.ids.length - 1) { S.i++; persist(); show(); } else { finish(); }
  }

  function csv() {
    const rows = ["id,noise,af,pvc,pac,uncertain,comment"];
    S.ids.forEach((id) => {
      const L = S.lab[id];
      if (!L.done) return;
      rows.push([id, L.noise, L.af, L.pvc, L.pac, L.uncertain, '"' + (L.comment || "").replace(/"/g, "'") + '"'].join(","));
    });
    return rows.join("\n") + "\n";
  }

  function save() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv()], { type: "text/csv" }));
    a.download = `labels_${$("reader").value}.csv`;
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
      const b = document.createElement("button"); b.className = "primary"; b.textContent = "판독지 저장 (CSV)"; b.onclick = save;
      box.appendChild(b);
    }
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
    begin("practice", P.version, P.items.map((x) => x.id), src, truth);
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
    begin("review", M.package, ids, src, null);
  };

  document.querySelectorAll(".lab").forEach((b) => (b.onclick = () => toggle(b.dataset.k)));
  $("next").onclick = next;
  $("prev").onclick = () => { if (S.i > 0) { S.i--; persist(); show(); } };
  $("save").onclick = save;
  $("home").onclick = home;
  $("comment").oninput = (e) => { const L = S.lab[S.ids[S.i]]; L.comment = e.target.value; persist(); };
  document.addEventListener("keydown", (e) => {
    if (!S || $("work").classList.contains("hidden") || e.target.id === "comment") return;
    const map = { "0": "normal", "1": "noise", "2": "af", "3": "pvc", "4": "pac", u: "uncertain", U: "uncertain" };
    if (map[e.key]) { toggle(map[e.key]); e.preventDefault(); }
    else if (e.key === "Enter" || e.key === "ArrowRight") { next(); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { $("prev").click(); e.preventDefault(); }
  });
})();
