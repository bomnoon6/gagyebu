// 집계 화면: 월간 · 결제수단 · 자산 · 연간. 계산은 모두 내역에서 직접 합산합니다.
window.Views = app => {
  const { $, esc, won, money, of, sorted, data, GROUPS, PAY_GROUPS } = app;
  const card = (title, body) => `<div class="card"><h3>${title}</h3>${body}</div>`;
  const stat = (title, value, sub) => `<div class="card"><div class="sub">${title}</div><div class="big">${value}</div><div class="sub">${sub}</div></div>`;
  const table = (head, rows) => `<div class="scroll"><table><tr>${head.map((h, i) => `<th class="${i ? "r" : ""}">${h}</th>`).join("")}</tr>${rows}</table></div>`;
  const tr = (cells, cls = "") => `<tr class="${cls}">${cells.map((c, i) => `<td class="${i ? "r" : ""}">${c}</td>`).join("")}</tr>`;
  const sum = (list, f) => list.reduce((t, x) => t + (Number(f(x)) || 0), 0);
  const rate = (a, b) => (b > 0 ? `${(a / b * 100).toFixed(1)}%` : "-");
  const input = (attr, value) => `<input class="r amount" ${attr} inputmode="numeric" value="${value === undefined ? "" : won(value)}">`;

  const txs = prefix => of("tx").map(r => r.data).filter(d => d.date.startsWith(prefix));
  const transfers = prefix => of("transfer").map(r => r.data).filter(d => d.date.startsWith(prefix));
  const groupOf = d => data().get(d.cat)?.data.group;

  // 결제수단별 사용액 = 실지출 + 이전지출 결제액, 혜택 = 캐시백 + 수수료
  function usage(tx, moves) {
    const map = new Map();
    const add = (id, used, back) => {
      const x = map.get(id) ?? { used: 0, back: 0 };
      x.used += used; x.back += back;
      map.set(id, x);
    };
    tx.forEach(d => d.pay && add(d.pay, -d.amount, d.cashback || 0));
    moves.forEach(d => d.source && add(d.source, -d.paid, (d.cashback || 0) + (d.fee || 0)));
    return map;
  }

  // ---------- 상품권·선불 잔액 ----------
  const chargedIds = () => new Set(of("transfer").map(r => r.data.target));
  const tracked = (pay, charged) => pay.data.balance ??
    (pay.data.group === "cash" && !["현금", "소액결제"].includes(pay.data.name) && Boolean(pay.data.opening || charged.has(pay.id)));

  function balances(ym) {
    const year = app.firstMonth().slice(0, 4);
    const until = d => d.date.slice(0, 7) <= ym && d.date >= year;
    const before = d => d.date.slice(0, 7) < ym;
    const tx = of("tx").map(r => r.data).filter(until);
    const moves = of("transfer").map(r => r.data).filter(until);
    const charged = chargedIds();
    return sorted("pay").filter(p => tracked(p, charged)).map(p => {
      const into = moves.filter(d => d.target === p.id);
      const spent = [...tx.filter(d => d.pay === p.id).map(d => [d, -d.amount]),
        ...moves.filter(d => d.source === p.id).map(d => [d, -d.paid])];
      const opening = Number(p.data.opening) || 0;
      const prev = opening + sum(into.filter(before), d => d.charged) - sum(spent.filter(x => before(x[0])), x => x[1]);
      const inMonth = sum(into.filter(d => !before(d)), d => d.charged);
      const outMonth = sum(spent.filter(x => !before(x[0])), x => x[1]);
      return { name: p.data.name, prev, inMonth, outMonth, now: prev + inMonth - outMonth };
    });
  }

  // ---------- 월간 ----------
  function month(ym) {
    const tx = txs(ym);
    const total = g => sum(tx.filter(d => groupOf(d) === g), d => d.amount);
    const income = total("income"), saving = total("saving"), spend = total("spend");

    const [y, m] = ym.split("-").map(Number);
    const days = new Date(y, m, 0).getDate();
    const today = new Date().toLocaleDateString("sv");
    const perDay = Array.from({ length: days }, (_, i) => {
      const date = `${ym}-${String(i + 1).padStart(2, "0")}`;
      return { date, spent: -sum(tx.filter(d => d.date === date && groupOf(d) === "spend"), d => d.amount) };
    });
    const free = perDay.filter(d => d.date <= today && d.spent <= 0).length;
    const calendar = ["일", "월", "화", "수", "목", "금", "토"].map(w => `<span class="sub">${w}</span>`).join("") +
      "<span></span>".repeat(new Date(y, m - 1, 1).getDay()) +
      perDay.map((d, i) => `<div class="${d.date <= today && d.spent <= 0 ? "none" : ""}">${i + 1}${d.spent ? `<br><span class="${d.spent > 0 ? "out" : "in"}">${won(-d.spent)}</span>` : ""}</div>`).join("");

    const sections = Object.entries(GROUPS).map(([g, label]) => {
      const sign = g === "income" ? 1 : -1; // 예산·실적을 양수로 비교
      let budgetSum = 0, actualSum = 0;
      const rows = sorted("cat").filter(c => c.data.group === g).map(c => {
        const actual = sign * sum(tx.filter(d => d.cat === c.id), d => d.amount);
        const budget = c.data.budget?.[ym];
        budgetSum += budget || 0; actualSum += actual;
        return tr([esc(c.data.name), input(`data-budget="${esc(c.id)}" aria-label="${esc(c.data.name)} 예산"`, budget),
          won(actual), budget ? rate(actual, budget) : "-"], budget && g !== "income" && actual > budget ? "over" : "");
      }).join("");
      return card(label, table(["세부항목", "예산", "실적", "달성률"],
        rows + tr(["<b>합계</b>", won(budgetSum), `<b>${won(actualSum)}</b>`, rate(actualSum, budgetSum)])));
    }).join("");

    return `<div class="stats">
        ${stat("수입", money(income), "")}
        ${stat("소비성 지출", money(spend), income > 0 ? `수입의 ${rate(-spend, income)}` : "")}
        ${stat("비소비성 지출", money(saving), "저축·보험")}
        ${stat("남은 돈", money(income + spend + saving), "수입 − 지출")}
      </div>
      ${card(`달력 <span class="sub">색칠한 날 = 소비 없는 날 (${free}일)</span>`, `<div class="cal">${calendar}</div>`)}
      <div class="grid wide">${sections}</div>`;
  }

  // ---------- 결제수단 ----------
  function payTable(map) {
    let used = 0, back = 0;
    const rows = Object.entries(PAY_GROUPS).map(([g, label]) => {
      const list = sorted("pay").filter(p => p.data.group === g && map.has(p.id));
      if (!list.length) return "";
      const u = sum(list, p => map.get(p.id).used), b = sum(list, p => map.get(p.id).back);
      used += u; back += b;
      return list.map(p => {
        const x = map.get(p.id);
        return tr([esc(p.data.name), won(x.used), won(x.back), rate(x.back, x.used)]);
      }).join("") + tr([`<b>${label} 소계</b>`, `<b>${won(u)}</b>`, `<b>${won(b)}</b>`, rate(b, u)], "subtotal");
    }).join("");
    return rows ? table(["결제수단", "사용액", "캐시백", "피킹률"], rows + tr(["<b>전체</b>", `<b>${won(used)}</b>`, `<b>${won(back)}</b>`, rate(back, used)]))
      : `<p class="sub">내역이 없습니다.</p>`;
  }

  function pay(ym) {
    const rows = balances(ym);
    return card("결제수단별 사용액과 혜택", payTable(usage(txs(ym), transfers(ym)))) +
      card(`상품권·선불 잔액 <span class="sub">설정에서 결제수단 '수정'으로 표시 여부를 바꿉니다</span>`,
        `<div class="compact">${table(["이름", "전월", "충전", "사용", "잔액"],
          rows.map(r => tr([esc(r.name), money(r.prev), won(r.inMonth), won(r.outMonth), money(r.now)])).join("") +
          tr(["<b>합계</b>", won(sum(rows, r => r.prev)), won(sum(rows, r => r.inMonth)), won(sum(rows, r => r.outMonth)), `<b>${won(sum(rows, r => r.now))}</b>`]))}</div>`);
  }

  // ---------- 자산 ----------
  const ORDER = ["현금", "외화", "CMA", "출자금", "예금", "적금", "청약", "연금", "주식", "부채"];
  const CASH = ["현금", "CMA", "예금", "적금"];
  function accounts() {
    const rank = n => (ORDER.includes(n) ? ORDER.indexOf(n) : ORDER.length);
    return [...new Set(of("asset").map(r => r.data.name))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  }
  const balanceRecord = (name, ym) => of("asset").find(r => r.data.name === name && r.data.month === ym);

  function asset(ym) {
    const [y, m] = ym.split("-").map(Number);
    const last = new Date(y, m - 2, 1).toLocaleDateString("sv").slice(0, 7);
    const list = accounts().map(name => ({ name, prev: balanceRecord(name, last)?.data.amount, now: balanceRecord(name, ym)?.data.amount }));
    const diff = (a, b) => (a === undefined || b === undefined ? "-" : money(b - a));
    const rows = list.map(x => tr([esc(x.name), x.prev === undefined ? "-" : won(x.prev),
      input(`data-balance="${esc(x.name)}" aria-label="${esc(x.name)} 잔액"`, x.now), diff(x.prev, x.now),
      `<button data-aedit="${esc(x.name)}">수정</button> <button data-adel="${esc(x.name)}">삭제</button>`], "account")).join("");

    const has = key => list.some(x => x[key] !== undefined);
    const line = (label, names) => {
      const pick = list.filter(x => !names || names.includes(x.name));
      const a = has("prev") ? sum(pick, x => x.prev) : undefined;
      const b = has("now") ? sum(pick, x => x.now) : undefined;
      return tr([`<b>${label}</b>`, a === undefined ? "-" : won(a), b === undefined ? "-" : `<b>${won(b)}</b>`, diff(a, b), ""], "account total");
    };
    return card(`월말 잔액 <span class="sub">금액을 고치면 바로 저장됩니다. 부채는 앞에 - 를 붙입니다.</span>`,
      `<div class="accounts">${table(["계좌", "전월", "이번 달", "증감", ""], rows + line("계좌 합계 (부채 차감)") + line("가용현금 (현금·CMA·예적금)", CASH))}</div>` +
      `<div class="end"><button data-aadd>+ 계좌 추가</button></div>`) +
      card("상품권·선불 잔액", `<div class="big">${money(sum(balances(ym), r => r.now))}</div>`);
  }

  // ---------- 연간 ----------
  function yearNarrow(y, months, tx) {
    const cell = list => { const v = sum(list, d => d.amount); return v ? won(v) : "-"; };
    const columns = [...Object.keys(GROUPS).map(g => tx.filter(d => groupOf(d) === g)), tx.filter(d => groupOf(d))];
    const monthly = months.map((m, i) => tr([`${i + 1}월`, ...columns.map(list => cell(list.filter(d => d.date.startsWith(m))))])).join("") +
      tr(["<b>합계</b>", ...columns.map(list => `<b>${cell(list)}</b>`)], "subtotal");
    const items = Object.entries(GROUPS).map(([g, label]) =>
      sorted("cat").filter(c => c.data.group === g).map(c => {
        const list = tx.filter(d => d.cat === c.id);
        return list.length ? tr([esc(c.data.name), cell(list)]) : "";
      }).join("") + tr([`<b>${label} 합계</b>`, `<b>${cell(tx.filter(d => groupOf(d) === g))}</b>`], "subtotal")).join("");
    return card(`${y}년 월별`, `<div class="compact">${table(["월", "수입", "비소비성", "소비성", "남은 돈"], monthly)}</div>`) +
      card(`${y}년 항목별 합계`, table(["항목", "합계"], items));
  }

  function year(ym) {
    const y = ym.slice(0, 4);
    const months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`);
    const tx = txs(y);
    const payments = card(`${y}년 결제수단별`, payTable(usage(tx, transfers(y))));
    if (app.narrow()) return yearNarrow(y, months, tx) + payments;
    const line = (label, list, cls) => {
      const values = months.map(m => sum(list.filter(d => d.date.startsWith(m)), d => d.amount));
      return tr([label, ...values.map(v => (v ? won(v) : "-")), `<b>${won(sum(values, v => v))}</b>`], cls);
    };
    const rows = Object.entries(GROUPS).map(([g, label]) =>
      sorted("cat").filter(c => c.data.group === g).map(c => {
        const list = tx.filter(d => d.cat === c.id);
        return list.length ? line(esc(c.data.name), list) : "";
      }).join("") + line(`<b>${label} 합계</b>`, tx.filter(d => groupOf(d) === g), "subtotal")).join("") +
      line("<b>남은 돈</b>", tx.filter(d => groupOf(d)));
    return card(`${y}년 총정리`, table(["항목", ...months.map((_, i) => `${i + 1}월`), "합계"], rows)) + payments;
  }

  // ---------- 저장 ----------
  async function save(record) {
    await app.store.put([record]);
    data().set(record.id, record);
  }

  // 예산·잔액 칸을 고치면 저장
  async function change(el) {
    const { budget, balance } = el.dataset;
    if (budget === undefined && balance === undefined) return;
    const text = el.value.replace(/[,\s원]/g, "");
    const value = Number(text);
    if (!Number.isFinite(value)) { alert("숫자만 입력해 주세요."); return app.render(); }
    const ym = app.ym();
    const ok = await app.run(async () => {
      if (budget !== undefined) {
        const c = data().get(budget);
        const next = { ...c.data.budget };
        if (value) next[ym] = value; else delete next[ym];
        return save({ ...c, data: { ...c.data, budget: next } });
      }
      const rec = balanceRecord(balance, ym);
      if (text) return save({ id: rec?.id ?? crypto.randomUUID(), kind: "asset", data: { month: ym, name: balance, amount: value } });
      // 칸을 비우면 그 달 기록 삭제. 마지막 기록이면 계좌는 남김
      if (!rec) return;
      if (of("asset").filter(r => r.data.name === balance).length === 1)
        return save({ ...rec, data: { month: "", name: balance } });
      await app.store.del(rec.id);
      data().delete(rec.id);
    });
    if (ok) app.render();
  }

  // ---------- 계좌 추가·수정·삭제 ----------
  function editAccount(old) {
    app.dialog(old ? "계좌 이름 수정" : "계좌 추가",
      `<label>이름<input name="name" required maxlength="40" value="${esc(old)}"></label>`, "저장",
      async (f, button) => {
        const name = f.name.trim();
        if (!name) return alert("이름을 입력해 주세요."), false;
        if (name !== old && accounts().includes(name)) return alert("같은 이름이 이미 있습니다."), false;
        return app.run(async () => {
          const records = old
            ? of("asset").filter(r => r.data.name === old).map(r => ({ ...r, data: { ...r.data, name } }))
            : [{ id: crypto.randomUUID(), kind: "asset", data: { month: "", name } }]; // month "" = 계좌만 등록
          await app.store.put(records);
          records.forEach(r => data().set(r.id, r));
        }, button);
      });
  }

  async function deleteAccount(name, button) {
    if (!await app.run(app.load, button)) return;
    const records = of("asset").filter(r => r.data.name === name);
    const filled = records.filter(r => r.data.month).length;
    app.dialog(filled ? "⚠️ 입력된 내용이 있습니다" : `'${esc(name)}' 계좌를 삭제할까요?`,
      filled ? `<p>'${esc(name)}'에 <b>${filled}개월</b>의 잔액 기록이 있습니다. 삭제하면 기록도 함께 지워지며 되돌릴 수 없습니다.</p>`
        : `<p class="sub">입력된 잔액이 없습니다.</p>`,
      filled ? "기록까지 삭제" : "삭제",
      (f, b) => app.run(async () => {
        for (const r of records) { await app.store.del(r.id); data().delete(r.id); }
      }, b));
  }

  return { screens: { 월간: month, 결제수단: pay, 자산: asset, 연간: year }, change, editAccount, deleteAccount, tracked: p => tracked(p, chargedIds()) };
};
