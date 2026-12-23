(() => {
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const won = n => Number(n || 0).toLocaleString("ko-KR");
  const money = n => `<span class="${n < 0 ? "out" : n > 0 ? "in" : ""}">${won(n)}</span>`;
  const GROUPS = { income: "수입", saving: "비소비성 지출", spend: "소비성 지출" };
  const TABS = ["월간", "실지출", "이전지출", "결제수단", "자산", "연간", "설정"];
  const KINDS = ["cat", "pay", "tx", "transfer", "asset"];

  let data = new Map();
  let tab = "월간";
  let ym = new Date().toLocaleDateString("sv").slice(0, 7);
  let filter = { q: "", cat: "", pay: "", all: false };

  const of = kind => [...data.values()].filter(r => r.kind === kind);
  const sorted = kind => of(kind).sort((a, b) => a.data.order - b.data.order);
  const nameOf = id => data.get(id)?.data.name ?? "";

  // ---------- 화면 ----------
  function render() {
    $("#month").textContent = `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;
    $("#mode").textContent = Store.cloud() ? "동기화" : "시험 모드 · 이 브라우저에만 저장";
    $("#nav").innerHTML = TABS.map(t => `<button class="${t === tab ? "on" : ""}" data-tab="${t}">${t}</button>`).join("");
    if (tab === "실지출" || tab === "이전지출") renderList();
    else if (tab === "설정") renderSettings();
    else $("#main").innerHTML = views.screens[tab](ym);
  }

  const options = (list, selected, first) =>
    (first === undefined ? "" : `<option value="">${first}</option>`) +
    list.map(r => `<option value="${esc(r.id)}" ${r.id === selected ? "selected" : ""}>${esc(r.data.name)}${r.data.disabled ? " (사용 안 함)" : ""}</option>`).join("");

  const catOptions = (selected, first) =>
    `<option value="">${first}</option>` + Object.entries(GROUPS).map(([g, label]) =>
      `<optgroup label="${label}">${options(sorted("cat").filter(c => c.data.group === g), selected)}</optgroup>`).join("");

  const usablePays = current => sorted("pay").filter(p => !p.data.disabled || p.id === current);

  function renderList() {
    const isTx = tab === "실지출";
    $("#main").innerHTML = `
      <div class="tools">
        <input id="q" placeholder="사용내역 검색" aria-label="검색" value="${esc(filter.q)}">
        ${isTx ? `<select id="fcat" aria-label="세부항목">${catOptions(filter.cat, "모든 세부항목")}</select>` : ""}
        <select id="fpay" aria-label="결제수단">${options(sorted("pay"), filter.pay, isTx ? "모든 결제수단" : "모든 상품권·결제수단")}</select>
        <select id="fall" aria-label="기간"><option value="">선택한 달</option><option value="1" ${filter.all ? "selected" : ""}>전체 기간</option></select>
        <button class="primary" data-add>+ 입력</button>
      </div>
      <div class="card" id="list"></div>`;
    renderRows();
  }

  function renderRows() {
    const isTx = tab === "실지출";
    const q = filter.q.trim().toLowerCase();
    const rows = of(isTx ? "tx" : "transfer")
      .filter(({ data: d }) =>
        (filter.all || d.date.startsWith(ym)) &&
        (!q || d.memo.toLowerCase().includes(q)) &&
        (!isTx || !filter.cat || d.cat === filter.cat) &&
        (!filter.pay || (isTx ? d.pay === filter.pay : d.source === filter.pay || d.target === filter.pay)))
      // 날짜 최신순, 같은 날짜는 나중에 입력한 것이 위
      .sort((a, b) => b.data.date.localeCompare(a.data.date) || (b.data.seq || 0) - (a.data.seq || 0));

    const sum = f => rows.reduce((t, r) => t + (f(r.data) || 0), 0);
    const inGroup = g => d => (data.get(d.cat)?.data.group === g ? d.amount : 0);
    const summary = isTx
      ? `수입 ${money(sum(inGroup("income")))} · 비소비성 ${money(sum(inGroup("saving")))} · 소비 ${money(sum(inGroup("spend")))} · 캐시백 ${won(sum(d => d.cashback))}`
      : `결제 ${money(sum(d => d.paid))} · 적립 ${won(sum(d => d.charged))} · 캐시백 ${won(sum(d => d.cashback))}`;

    const head = isTx
      ? ["날짜", "사용내역", "세부항목", "결제수단", "r:금액", "r:캐시백", ""]
      : ["날짜", "상품권명", "사용내역", "결제수단", "r:결제금액", "r:적립금액", "r:수수료", "r:캐시백", ""];
    const cell = v => `<td>${esc(v) || "-"}</td>`;
    const numCell = v => `<td class="r">${won(v)}</td>`;
    const body = rows.map(({ id, data: d }) => `<tr>${
      isTx
        ? cell(d.date) + cell(d.memo) + cell(nameOf(d.cat)) + cell(nameOf(d.pay)) + `<td class="r">${money(d.amount)}</td>` + numCell(d.cashback)
        : cell(d.date) + cell(nameOf(d.target)) + cell(d.memo) + cell(nameOf(d.source)) + `<td class="r">${money(d.paid)}</td>` + numCell(d.charged) + numCell(d.fee) + numCell(d.cashback)
    }<td class="r">${actions(id)}</td></tr>`).join("");

    $("#list").innerHTML = `<h3>${tab} ${rows.length}건</h3><p>${summary}</p>${
      rows.length
        ? narrow.matches ? mobileList(rows, isTx)
        : `<div class="scroll"><table><tr>${head.map(h => h.startsWith("r:") ? `<th class="r">${h.slice(2)}</th>` : `<th>${h}</th>`).join("")}</tr>${body}</table></div>`
        : `<p class="sub">${data.size ? "해당하는 내역이 없습니다." : "데이터가 없습니다. 설정 탭에서 가져오기를 해주세요."}</p>`}`;
  }

  const PAY_GROUPS = { credit: "신용카드", check: "체크카드", cash: "현금·상품권·선불" };
  const groupsOf = kind => (kind === "cat" ? GROUPS : PAY_GROUPS);
  const uses = (kind, id) =>
    kind === "cat" ? of("tx").filter(r => r.data.cat === id)
      : [...of("tx").filter(r => r.data.pay === id),
         ...of("transfer").filter(r => r.data.source === id || r.data.target === id)];

  function categoryCards(kind, title) {
    return `<h3>${title}</h3><div class="grid">${Object.entries(groupsOf(kind)).map(([g, label]) => `
      <div class="card"><h3>${label}</h3>${sorted(kind).filter(r => r.data.group === g).map(r => `
        <div class="chip"><span class="${r.data.disabled ? "off" : ""}">${esc(r.data.name)} <span class="sub">${uses(kind, r.id).length}건${r.data.disabled ? " · 사용 안 함" : ""}</span></span>
          <span class="row"><button data-cedit="${esc(r.id)}">수정</button><button data-cdel="${esc(r.id)}">삭제</button></span></div>`).join("")}
        <div class="end"><button data-cadd="${kind}:${g}">+ 추가</button></div></div>`).join("")}</div>`;
  }

  const actions = id => `<button data-edit="${esc(id)}">수정</button> <button data-del="${esc(id)}">삭제</button>`;

  // 좁은 화면: 날짜별로 묶은 목록
  const narrow = matchMedia("(max-width:640px)");
  const dayLabel = date => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 (${"일월화수목금토"[new Date(`${date}T00:00`).getDay()]})`;

  function mobileList(rows, isTx) {
    let last = "";
    return rows.map(({ id, data: d }) => {
      const head = d.date === last ? "" : `<div class="day">${filter.all ? `${d.date.slice(0, 4)}년 ` : ""}${dayLabel(d.date)}</div>`;
      last = d.date;
      const title = isTx ? d.memo || nameOf(d.cat) : nameOf(d.target) || "-";
      const info = (isTx
        ? [nameOf(d.cat), nameOf(d.pay), d.cashback && `캐시백 ${won(d.cashback)}`]
        : [d.memo, nameOf(d.source), `적립 ${won(d.charged)}`, d.fee && `수수료 ${won(d.fee)}`, d.cashback && `캐시백 ${won(d.cashback)}`]
      ).filter(Boolean).map(esc).join(" · ");
      return `${head}<div class="item">
        <div class="line"><b>${esc(title)}</b>${money(isTx ? d.amount : d.paid)}</div>
        <div class="line"><span class="sub">${info}</span><span class="acts">${actions(id)}</span></div></div>`;
    }).join("");
  }

  function renderSettings() {
    $("#main").innerHTML = `
      <div class="card"><h3>데이터</h3>
        <p class="sub">세부항목 ${of("cat").length} · 결제수단 ${of("pay").length} · 실지출 ${of("tx").length} · 이전지출 ${of("transfer").length} · 계좌잔액 ${of("asset").length}</p>
        <div class="tools">
          <button data-import>가져오기 (JSON)</button>
          <button data-export>백업 파일 저장</button>
        </div>
        <input type="file" id="file" accept=".json,application/json" class="hide">
      </div>
      ${categoryCards("cat", "세부항목")}
      ${categoryCards("pay", "결제수단 · 상품권")}`;
  }

  // ---------- 카테고리 ----------
  function dialog(title, body, okLabel, onOk) {
    const dlg = $("#dlg");
    dlg.innerHTML = `<form><h3>${title}</h3>${body}
      <div class="end"><button type="button" data-close>취소</button><button class="primary">${okLabel}</button></div></form>`;
    dlg.querySelector("form").onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      if (await onOk(f, e.submitter)) { dlg.close(); render(); }
    };
    if (!dlg.open) dlg.showModal();
  }

  function openCategory(kind, group, id) {
    const rec = data.get(id);
    const used = rec ? uses(kind, id).length : 0;
    // 내역이 있는 세부항목은 수입 ↔ 지출로 바꾸면 금액 부호가 어긋나므로 막음
    const allowed = Object.entries(groupsOf(kind)).filter(([g]) =>
      kind !== "cat" || !used || (g === "income") === (rec.data.group === "income"));
    const current = rec?.data.group ?? group;
    const body = field("이름", `<input name="name" required maxlength="40" value="${esc(rec?.data.name)}">`) +
      field("구분", `<select name="group">${allowed.map(([g, l]) => `<option value="${g}" ${g === current ? "selected" : ""}>${l}</option>`).join("")}</select>`) +
      (kind === "pay" ? `<label><input type="checkbox" name="balance" ${rec && views.tracked(rec) ? "checked" : ""}> 상품권·선불 잔액 관리</label>` +
        `<label><input type="checkbox" name="disabled" ${rec?.data.disabled ? "checked" : ""}> 사용 안 함 (새 입력 목록에서 숨김)</label>` : "") +
      (used ? `<p class="sub">입력된 ${used}건에도 바뀐 이름이 반영됩니다.</p>` : "");

    dialog(`${kind === "cat" ? "세부항목" : "결제수단·상품권"} ${rec ? "수정" : "추가"}`, body, "저장", async (f, button) => {
      const name = f.name.trim();
      if (!name) return alert("이름을 입력해 주세요."), false;
      if (of(kind).some(r => r.id !== id && r.data.name === name)) return alert("같은 이름이 이미 있습니다."), false;
      const record = rec
        ? { ...rec, data: { ...rec.data, name, group: f.group } }
        : { id: crypto.randomUUID(), kind, data: { name, group: f.group,
            order: Math.max(-1, ...of(kind).map(r => r.data.order)) + 1, ...(kind === "pay" && { opening: 0 }) } };
      if (kind === "pay") record.data = { ...record.data, balance: Boolean(f.balance), disabled: Boolean(f.disabled) };
      return run(async () => { await Store.put([record]); data.set(record.id, record); }, button);
    });
  }

  async function deleteCategory(id, button) {
    // 다른 기기에서 입력한 내역까지 세도록 먼저 다시 불러옴
    if (!await run(load, button)) return;
    const rec = data.get(id);
    if (!rec) return render();
    const { kind, data: item } = rec;
    const linked = uses(kind, id);
    const opening = Number(item.opening) || 0;
    const name = esc(item.name);
    const remove = async () => { await Store.del(id); data.delete(id); };

    if (!linked.length && !opening)
      return dialog(`'${name}' 항목을 삭제할까요?`, `<p class="sub">입력된 내역이 없습니다.</p>`, "삭제",
        (f, b) => run(remove, b));

    const targets = sorted(kind).filter(r => r.id !== id &&
      (kind !== "cat" || (r.data.group === "income") === (item.group === "income")));
    const found = (linked.length ? `<b>${linked.length}건</b>의 내역이 입력되어 있습니다.` : "") +
      (opening ? ` 이월 잔액 <b>${won(opening)}원</b>이 있습니다.` : "");
    dialog("⚠️ 입력된 내용이 있습니다",
      `<p>'${name}'에 ${found}<br>삭제하려면 옮길 항목을 고르세요.</p>` +
      field("옮길 항목", `<select name="to" required>${options(targets, "", "선택하세요")}</select>`),
      "옮기고 삭제",
      (f, b) => run(async () => {
        const swap = v => (v === id ? f.to : v);
        const moved = linked.map(r => ({ ...r, data: r.kind === "transfer"
          ? { ...r.data, source: swap(r.data.source), target: swap(r.data.target) }
          : { ...r.data, [kind]: f.to } }));
        if (opening) {
          const to = data.get(f.to);
          moved.push({ ...to, data: { ...to.data, opening: (Number(to.data.opening) || 0) + opening } });
        }
        await Store.put(moved); // 내역을 먼저 옮긴 뒤 항목 삭제
        moved.forEach(r => data.set(r.id, r));
        await remove();
      }, b));
  }

  const views = window.Views({
    $, esc, won, money, of, sorted, GROUPS, PAY_GROUPS: { credit: "신용카드", check: "체크카드", cash: "현금·상품권·선불" },
    data: () => data, ym: () => ym, narrow: () => narrow.matches, store: Store, render, run, dialog, load,
    firstMonth: () => [...of("tx"), ...of("transfer")].map(r => r.data.date).sort()[0] ?? ym,
  });

  // ---------- 입력·수정 ----------
  const field = (label, html) => `<label>${label}${html}</label>`;
  const numInput = (name, value, extra = "") => `<input name="${name}" type="number" step="any" inputmode="decimal" value="${esc(value)}" ${extra}>`;

  function openForm(id, keep, notice) {
    const isTx = tab === "실지출";
    const rec = data.get(id);
    const today = new Date().toLocaleDateString("sv");
    const d = rec?.data ?? keep ?? { date: today.startsWith(ym) ? today : `${ym}-01`, memo: "" };
    const sign = data.get(d.cat)?.data.group === "income" ? 1 : -1;
    const refund = Boolean(d.amount) && Math.sign(d.amount) !== sign;

    const fields = field("날짜", `<input name="date" type="date" required value="${esc(d.date)}">`) + (isTx
      ? field("사용내역", `<input name="memo" value="${esc(d.memo)}">`) +
        field("세부항목", `<select name="cat" required>${catOptions(d.cat, "선택하세요")}</select>`) +
        field("금액", numInput("amount", d.amount === undefined ? "" : Math.abs(d.amount), 'required min="0"')) +
        `<label><input type="checkbox" name="refund" ${refund ? "checked" : ""}> 환불·취소·손실 (부호 반대로)</label>` +
        field("결제수단", `<select name="pay">${options(usablePays(d.pay), d.pay, "없음")}</select>`) +
        field("캐시백·할인", numInput("cashback", d.cashback || ""))
      : field("상품권명 (충전 대상)", `<select name="target" required>${options(usablePays(d.target), d.target, "선택하세요")}</select>`) +
        field("사용내역", `<input name="memo" value="${esc(d.memo)}">`) +
        field("결제수단", `<select name="source" required>${options(usablePays(d.source), d.source, "선택하세요")}</select>`) +
        field("결제금액", numInput("paid", d.paid === undefined ? "" : 0 - d.paid, "required")) +
        field("실 적립금액", numInput("charged", d.charged ?? "", "required")) +
        field("수수료 (비용이면 앞에 -)", numInput("fee", d.fee || "")) +
        field("캐시백·할인", numInput("cashback", d.cashback || "")));

    const dlg = $("#dlg");
    dlg.innerHTML = `<form><h3>${tab} ${rec ? "수정" : "입력"}</h3>
      ${notice ? `<p class="sub" role="status">${esc(notice)}</p>` : ""}${fields}
      <div class="end"><button type="button" data-close>${notice ? "닫기" : "취소"}</button>
        ${rec ? "" : `<button value="more">저장 후 계속</button>`}<button class="primary">저장</button></div></form>`;
    dlg.querySelector("form").onsubmit = async e => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      let next;
      if (isTx) {
        const base = data.get(f.cat).data.group === "income" ? 1 : -1;
        const amount = Math.abs(Number(f.amount)) * base * (f.refund ? -1 : 1);
        next = { date: f.date, memo: f.memo.trim(), amount: amount || 0, cat: f.cat, pay: f.pay || null, cashback: Number(f.cashback) };
      } else {
        next = { date: f.date, target: f.target, memo: f.memo.trim(), source: f.source,
          paid: 0 - Number(f.paid), charged: Number(f.charged), fee: Number(f.fee), cashback: Number(f.cashback) };
      }
      next.seq = rec ? rec.data.seq : Date.now();
      const record = { id: rec?.id ?? crypto.randomUUID(), kind: isTx ? "tx" : "transfer", data: next };
      const ok = await run(async () => { await Store.put([record]); data.set(record.id, record); }, e.submitter);
      if (!ok) return;
      if (!filter.all) ym = next.date.slice(0, 7); // 저장한 내역이 보이도록 이동
      render();
      if (e.submitter?.value !== "more") return dlg.close();
      // 날짜·세부항목·결제수단은 남기고 나머지는 비움
      const kept = isTx
        ? { date: next.date, cat: next.cat, pay: next.pay, memo: "" }
        : { date: next.date, target: next.target, source: next.source, memo: "" };
      openForm(undefined, kept, `저장했습니다: ${next.memo || nameOf(isTx ? next.cat : next.target)} ${won(Math.abs(isTx ? next.amount : next.paid))}원`);
      dlg.querySelector("[name=memo]").focus();
    };
    if (!dlg.open) dlg.showModal();
  }

  // 실패하면 알려주고 false
  async function run(task, button) {
    if (button) button.disabled = true;
    try { await task(); return true; }
    catch (err) { alert(err instanceof TypeError ? "네트워크에 연결할 수 없습니다. 저장되지 않았습니다." : err.message); return false; }
    finally { if (button) button.disabled = false; }
  }

  // ---------- 데이터 ----------
  // 엑셀에서 가져온 기록의 id는 "시트:행"에서 만든 UUID(v5)라서, 그걸로 원래 입력 순서를 되찾음
  let excelOrder;
  async function buildExcelOrder() {
    const namespace = "6ba7b8119dad11d180b400c04fd430c8".match(/../g).map(h => parseInt(h, 16));
    const uuid5 = async name => {
      const bytes = new Uint8Array([...namespace, ...new TextEncoder().encode(name)]);
      const h = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes)).slice(0, 16);
      h[6] = (h[6] & 0x0f) | 0x50;
      h[8] = (h[8] & 0x3f) | 0x80;
      return [...h].map(b => b.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
    };
    const jobs = [];
    for (const kind of ["tx", "transfer"])
      for (let month = 1; month <= 12; month++)
        for (let row = 4; row < 300; row++)
          jobs.push(uuid5(`gagyebu:${kind}:${month}:${row}`).then(id => [id, month * 1000 + row]));
    return new Map(await Promise.all(jobs));
  }

  async function load() {
    const records = await Store.all();
    const entries = records.filter(r => (r.kind === "tx" || r.kind === "transfer") && r.data.seq === undefined);
    if (entries.length) {
      excelOrder ||= await buildExcelOrder();
      entries.forEach(r => (r.data.seq = excelOrder.get(r.id) ?? 0));
    }
    data = new Map(records.map(r => [r.id, r]));
  }

  async function importFile(file) {
    let records;
    try {
      records = JSON.parse(await file.text()).records;
      if (!Array.isArray(records) || !records.every(r => r && typeof r.id === "string" && KINDS.includes(r.kind) && r.data)) throw 0;
    } catch { return alert("가져오기 파일 형식이 아닙니다."); }
    const dup = records.filter(r => data.has(r.id)).length;
    if (!confirm(`${records.length}건을 가져옵니다.` + (dup ? `\n이미 있는 ${dup}건은 파일 내용으로 덮어씁니다. 그 항목을 고친 내용은 사라집니다.` : ""))) return;
    if (await run(async () => { await Store.put(records); await load(); })) {
      const last = of("tx").map(r => r.data.date).sort().pop();
      if (last) ym = last.slice(0, 7);
      alert("가져왔습니다.");
      render();
    }
  }

  function exportFile() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, records: [...data.values()] })], { type: "application/json" }));
    a.download = `가계부-백업-${new Date().toLocaleDateString("sv")}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ---------- 잠금 ----------
  async function open() {
    await load();
    const last = of("tx").map(r => r.data.date).sort().pop();
    if (last) ym = last.slice(0, 7);
    $("#lock").classList.add("hide");
    $("#app").classList.remove("hide");
    render();
  }

  function lock() {
    Store.logout();
    data = new Map();
    filter = { q: "", cat: "", pay: "", all: false };
    $("#dlg").close();
    $("#dlg").innerHTML = $("#main").innerHTML = "";
    $("#app").classList.add("hide");
    $("#lock").classList.remove("hide");
  }

  $("#lockform").onsubmit = async e => {
    e.preventDefault();
    const msg = $("#lockmsg");
    msg.textContent = "여는 중…";
    try {
      await Store.login($("#email").value.trim(), $("#password").value);
      if (Store.cloud()) localStorage.setItem("gagyebu.email", $("#email").value.trim());
      await open();
      $("#password").value = "";
      msg.textContent = "";
    } catch (err) {
      msg.textContent = err instanceof TypeError ? "네트워크에 연결할 수 없습니다." : err.message;
    }
  };

  function shift(n) {
    const [y, m] = ym.split("-").map(Number);
    ym = new Date(y, m - 1 + n, 1).toLocaleDateString("sv").slice(0, 7);
    render();
  }

  async function reload() {
    if (await run(load)) render();
  }

  $("#prev").onclick = () => shift(-1);
  $("#next").onclick = () => shift(1);
  $("#relock").onclick = lock;
  $("#reload").onclick = reload;

  document.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.tab) { tab = d.tab; filter = { q: "", cat: "", pay: "", all: false }; render(); }
    if ("close" in d) $("#dlg").close();
    if ("add" in d) {
      if (!of("cat").length) return alert("먼저 설정 탭에서 데이터를 가져와 주세요.");
      openForm();
    }
    if (d.edit) openForm(d.edit);
    if (d.del) {
      const x = data.get(d.del).data;
      if (confirm(`${x.date} ${x.memo}\n이 내역을 삭제할까요? 되돌릴 수 없습니다.`) &&
          await run(async () => { await Store.del(d.del); data.delete(d.del); }, b)) renderRows();
    }
    if ("aadd" in d) views.editAccount("");
    if (d.aedit) views.editAccount(d.aedit);
    if (d.adel) await views.deleteAccount(d.adel, b);
    if (d.cadd) { const [kind, group] = d.cadd.split(":"); openCategory(kind, group); }
    if (d.cedit) openCategory(data.get(d.cedit).kind, null, d.cedit);
    if (d.cdel) await deleteCategory(d.cdel, b);
    if ("import" in d) $("#file").click();
    if ("export" in d) exportFile();
  });

  document.addEventListener("input", e => {
    const key = { q: "q", fcat: "cat", fpay: "pay", fall: "all" }[e.target.id];
    if (!key) return;
    filter[key] = key === "all" ? Boolean(e.target.value) : e.target.value;
    renderRows();
  });

  document.addEventListener("change", e => {
    views.change(e.target);
    if (e.target.id === "file" && e.target.files[0]) {
      importFile(e.target.files[0]);
      e.target.value = "";
    }
  });

  // 화면 폭이 바뀌면(회전 등) 표 ↔ 목록 전환
  narrow.addEventListener("change", () => { if (!$("#app").classList.contains("hide")) render(); });

  // 다른 기기에서 바꾼 내용을 화면에 돌아올 때 반영
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Store.cloud() && !$("#app").classList.contains("hide") && !$("#dlg").open && !document.activeElement?.matches("#main input")) reload();
  });

  // 시작: 로그인이 유지 중이면 새로고침해도 바로 열림
  if (Store.cloud()) {
    $("#email").value = localStorage.getItem("gagyebu.email") || "";
    if (Store.hasSession()) open().catch(() => lock());
  } else {
    $("#email").classList.add("hide");
    $("#password").classList.add("hide");
    $("#lockmsg").textContent = "DB 설정 전 시험 모드입니다. 비밀번호 없이 열립니다.";
  }
})();
