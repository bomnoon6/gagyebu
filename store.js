// 저장소: 설정이 있으면 Supabase, 없으면 localStorage(시험 모드). 레코드 = {id, kind, data}
window.Store = (() => {
  const cfg = () => window.CONFIG || {};
  const cloud = () => Boolean(cfg().url && cfg().key);
  const LOCAL = "gagyebu.records", SESSION = "gagyebu.session";

  const readLocal = () => JSON.parse(localStorage.getItem(LOCAL) || "[]");
  const writeLocal = list => localStorage.setItem(LOCAL, JSON.stringify(list));
  const session = () => JSON.parse(sessionStorage.getItem(SESSION) || "null");

  async function auth(type, body) {
    const res = await fetch(`${cfg().url}/auth/v1/token?grant_type=${type}`, {
      method: "POST",
      headers: { apikey: cfg().key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const err = new Error(res.status === 400 ? "이메일 또는 비밀번호가 맞지 않습니다." : `로그인 실패 (${res.status})`);
      err.status = res.status;
      throw err;
    }
    const j = await res.json();
    sessionStorage.setItem(SESSION, JSON.stringify({
      access: j.access_token, refresh: j.refresh_token, expires: Date.now() + (j.expires_in - 60) * 1000,
    }));
  }

  let refreshing = null;
  async function token() {
    let s = session();
    if (!s) throw new Error("로그인이 만료되었습니다. 잠금 후 다시 열어주세요.");
    if (Date.now() >= s.expires) {
      refreshing ||= auth("refresh_token", { refresh_token: s.refresh }).finally(() => (refreshing = null));
      await refreshing;
      s = session();
    }
    return s.access;
  }

  async function rest(query, options = {}) {
    const res = await fetch(`${cfg().url}/rest/v1/records${query}`, {
      ...options,
      headers: {
        apikey: cfg().key, Authorization: `Bearer ${await token()}`,
        "Content-Type": "application/json", ...options.headers,
      },
    });
    if (!res.ok) throw new Error(`서버 요청 실패 (${res.status})`);
    return res;
  }

  return {
    cloud,
    hasSession: () => cloud() && Boolean(session()),
    async login(email, password) { if (cloud()) await auth("password", { email, password }); },
    logout() { sessionStorage.removeItem(SESSION); },

    async all() {
      if (!cloud()) return readLocal();
      const out = [];
      for (;;) { // 한 번에 최대 1000건씩 나눠 받음
        const page = await (await rest(`?select=id,kind,data&order=id&limit=1000&offset=${out.length}`)).json();
        if (!page.length) return out;
        out.push(...page);
      }
    },

    async put(records) {
      if (!cloud()) {
        const map = new Map(readLocal().map(r => [r.id, r]));
        records.forEach(r => map.set(r.id, r));
        return writeLocal([...map.values()]);
      }
      for (let i = 0; i < records.length; i += 500) {
        await rest("?on_conflict=user_id,id", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify(records.slice(i, i + 500).map(({ id, kind, data }) => ({ id, kind, data }))),
        });
      }
    },

    async del(id) {
      if (!cloud()) return writeLocal(readLocal().filter(r => r.id !== id));
      await rest(`?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    },
  };
})();
