(() => {
  "use strict";

  const { makeId } = globalThis.PersonaFlowMvp;
  const accountsKey = "personaflow-mvp-accounts-v1";
  const activeKey = "personaflow-mvp-account";
  const demoAccount = { id: "demo", name: "演示账号", demo: true };

  function readAccounts() {
    try { return JSON.parse(localStorage.getItem(accountsKey)) ?? []; }
    catch { return []; }
  }

  function currentAccount() {
    try {
      const id = sessionStorage.getItem(activeKey);
      if (!id) return null;
      if (id === demoAccount.id) return demoAccount;
      return readAccounts().find(account => account.id === id) ?? null;
    } catch { return null; }
  }

  async function passwordHash(password, salt) {
    if (!crypto.subtle) throw new Error("请通过 HTTPS 或本机预览使用演示账号");
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: 600000 }, key, 256);
    return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  async function authenticate(mode, username, password) {
    const name = username.trim().normalize("NFKC");
    if (name.length < 2 || name.length > 30) throw new Error("请输入 2～30 字的用户名");
    if (password.length < 8 || password.length > 72) throw new Error("请输入 8～72 位演示密码");
    const key = name.toLowerCase();
    const existing = readAccounts().find(account => account.key === key);
    if (mode === "login") {
      if (!existing || existing.verifier !== await passwordHash(password, existing.salt)) throw new Error("用户名或密码不正确");
      sessionStorage.setItem(activeKey, existing.id);
      return;
    }
    if (name === demoAccount.name) throw new Error("请选择其他用户名");
    if (existing) throw new Error("该用户名已注册");
    const salt = makeId();
    const account = { id: makeId(), name, key, salt, verifier: await passwordHash(password, salt) };
    const accounts = readAccounts();
    if (accounts.some(item => item.key === key)) throw new Error("该用户名已注册");
    localStorage.setItem(accountsKey, JSON.stringify([...accounts, account]));
    sessionStorage.setItem(activeKey, account.id);
  }

  function signOut() {
    sessionStorage.removeItem(activeKey);
  }

  function signInDemo() {
    sessionStorage.setItem(activeKey, demoAccount.id);
  }

  Object.assign(globalThis.PersonaFlowMvp, { currentAccount, authenticate, signInDemo, signOut });
})();
