// Saves report screenshots to screenshots/. Uses the same simulated EIP-1193 provider as
// browser.cjs, extended with a switch to hold a transaction in the wallet. Transactions are real.
// Pending states are shown with automine off, then a block is mined by hand.
// Run against a fresh deployment: npm run chain, npm run deploy, npm start, npm run shots.
const { chromium } = require("playwright-core");
const fs = require("node:fs");
const url = "http://127.0.0.1:3000";
const endpoint = "http://127.0.0.1:8545";
const dir = "screenshots";
async function rpc(method, params = []) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: 1, jsonrpc: "2.0", method, params }),
  });
  return (await res.json()).result;
}
function testWallet({ account, endpoint, url }) {
  if (location.origin !== url) return;
  window.switches = { hold: false, cancel: false };
  let authorized = sessionStorage.getItem("authorized") === "1";
  window.ethereum = {
    isMetaMask: true,
    on() {},
    removeListener() {},
    async request({ method, params = [] }) {
      if (method === "eth_requestAccounts") {
        authorized = true;
        sessionStorage.setItem("authorized", "1");
      }
      if (method === "eth_accounts" || method === "eth_requestAccounts") return authorized ? [account] : [];
      if (method === "eth_chainId") return "0x7a69";
      if (method === "eth_sendTransaction") {
        while (window.switches.hold) await new Promise((resolve) => setTimeout(resolve, 200));
        if (window.switches.cancel) throw Object.assign(new Error("User rejected the request"), { code: 4001 });
      }
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method, params, id: 42, jsonrpc: "2.0" }),
      });
      const data = await res.json();
      if (data.error) throw Object.assign(Error(data.error.message), { code: data.error.code });
      return data.result;
    },
  };
}
async function run() {
  fs.mkdirSync(dir, { recursive: true });
  const accounts = await rpc("eth_accounts");
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
  const viewport = { width: 1180, height: 755 };
  const shot = (page, name) => page.screenshot({ path: `${dir}/${name}.png`, animations: "disabled" });
  const button = (page, name) => page.getByRole("button", { name, exact: true });
  const wait = (page, t, timeout) => page.getByText(t, { exact: false }).first().waitFor({ timeout });
  let page;
  try {
    page = await browser.newPage({ viewport, deviceScaleFactor: 1.75 });
    await page.goto(url);
    await wait(page, "Провести хакатон");
    await shot(page, "01-vote-page");
    await button(page, "Подключить MetaMask").click();
    await wait(page, "MetaMask не найден");
    await shot(page, "02-metamask-missing");
    console.log("OK: anonymous page and missing extension");
    let index = 0;
    for (const [i, answer, name] of [
      [4, "За", "03-wallet-confirm"],
      [5, "Против", "05-pending"],
      [6, "За", "06-unknown"],
    ]) {
      const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1.75 });
      page = await ctx.newPage();
      page.setDefaultTimeout(30000);
      const set = (flags) => page.evaluate((f) => Object.assign(window.switches, f), flags);
      const send = async () => {
        await button(page, "Отправить голос").click();
        await set({ hold: false });
      };
      const count = String(index + 1);
      if (index > 0) await rpc("evm_setAutomine", [false]);
      await page.addInitScript(testWallet, { account: accounts[i], endpoint, url });
      await page.goto(url);
      await button(page, "Подключить MetaMask").click();
      await button(page, "Отправить голос").waitFor({ timeout: 8000 }).catch(() => {
        throw Error("Use a fresh deployment with unused Hardhat accounts 4, 5 and 6.");
      });
      await button(page, answer).click();
      await set({ hold: true });
      await button(page, "Отправить голос").click();
      await wait(page, "Подтвердите в кошельке");
      if (index === 0) {
        await shot(page, name);
        await set({ cancel: true });
        await set({ hold: false });
        await wait(page, "Подписание отменено");
        await shot(page, "04-cancelled");
        await set({ cancel: false });
        console.log("OK: wallet confirmation and rejection");
        await send();
      } else {
        await set({ hold: false });
        if (index === 1) {
          await wait(page, "Ждём подтверждения сети");
          await shot(page, name);
          await rpc("evm_mine");
          console.log("OK: pending");
        } else {
          await wait(page, "Нет подтверждения", 70000);
          await shot(page, name);
          await button(page, "Проверить статус").click();
          await wait(page, "ещё не включена в блок");
          await shot(page, "07-check-status");
          await rpc("evm_mine");
          await button(page, "Проверить статус").click();
          console.log("OK: unknown receipt and status check");
        }
      }
      await wait(page, "Голос учтён", 70000);
      await page.locator(".ring b").filter({ hasText: count }).waitFor();
      await shot(page, "08-success");
      await page.reload();
      await wait(page, "Вы уже проголосовали");
      await shot(page, "09-already-voted");
      console.log("OK: vote", index + 1, answer);
      if (index === 2) {
        await rpc("evm_setAutomine", [true]);
        await page.getByRole("link", { name: "Результаты" }).click();
        await page.locator("tbody tr").nth(2).waitFor();
        await shot(page, "10-results");
        await page.getByLabel("Мой голос").check();
        await page.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
        await shot(page, "11-results-my-vote");
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByRole("link", { name: "Голосование" }).click();
        await wait(page, "Вы уже проголосовали");
        await shot(page, "12-mobile");
        console.log("OK: results and mobile");
      }
      await ctx.close();
      index++;
    }
  } catch (e) {
    if (page) {
      await page.screenshot({ path: `${dir}/debug.png` }).catch(() => {});
      console.error((await page.locator("main").innerText().catch(() => "")).slice(0, 800));
    }
    throw e;
  } finally {
    await rpc("evm_setAutomine", [true]).catch(() => {});
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
