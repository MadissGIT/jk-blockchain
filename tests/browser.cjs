// Runs in a temporary browser context. Only exposes a simulated EIP-1193
// provider to this test page. Transactions go to an actual local Hardhat node.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const url = "http://127.0.0.1:3000";
const endpoint = "http://127.0.0.1:8545";
async function rpc(method) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: 1, jsonrpc: "2.0", method, params: [] }),
  });
  const data = await res.json();
  if (data.error) throw Error(data.error.message);
  return data.result;
}
function testWallet({ account, endpoint, url }) {
  if (location.origin !== url) return;
  const callbacks = {};
  let authorized = false,
    network = "0x1";
  window.ethereum = {
    isMetaMask: true,
    on(name, cb) {
      (callbacks[name] ??= new Set()).add(cb);
    },
    removeListener(name, cb) {
      callbacks[name]?.delete(cb);
    },
    async request({ method, params = [] }) {
      if (method === "eth_requestAccounts") authorized = true;
      if (method === "eth_accounts" || method === "eth_requestAccounts") return authorized ? [account] : [];
      if (method === "eth_chainId") return network;
      if (method === "wallet_switchEthereumChain") {
        network = params[0].chainId;
        callbacks.chainChanged?.forEach((cb) => cb(network));
        return null;
      }
      if (method === "eth_sendTransaction") {
        if (window.cancelVote) throw Object.assign(new Error("User rejected the request"), { code: 4001 });
        if (network !== "0x7a69") throw Error("Wrong chain");
        await new Promise((resolve) => setTimeout(resolve, 300));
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
  assert.equal(await rpc("eth_chainId"), "0x7a69");
  const accounts = await rpc("eth_accounts");
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1180, height: 755 }, deviceScaleFactor: 1.75 });
    page.setDefaultTimeout(30000);
    const button = (name) => page.getByRole("button", { name, exact: true });
    const wait = (text) => page.getByText(text, { exact: false }).first().waitFor();
    await page.goto(url);
    await wait("Провести хакатон");
    await button("Подключить MetaMask").click();
    await wait("MetaMask не найден");
    await page.getByRole("link", { name: "Результаты" }).click();
    await page.locator(".journal").waitFor();
    console.log("OK: public results and missing extension");
    for (const [index, answer, count] of [
      [2, "Против", 1],
      [3, "За", 2],
      [1, "За", 3],
    ]) {
      const ctx = await browser.newContext({
        viewport: { width: 1180, height: 755 },
        deviceScaleFactor: 1.75,
      });
      const ballot = await ctx.newPage();
      await ballot.addInitScript(testWallet, { account: accounts[index], endpoint, url });
      await ballot.goto(url);
      const click = (name) => ballot.getByRole("button", { name, exact: true }).click();
      await click("Подключить MetaMask");
      await click("Сменить сеть");
      await ballot
        .getByText("Отправить голос")
        .waitFor({ timeout: 8000 })
        .catch(() => {
          throw Error("Use a fresh deployment with unused Hardhat accounts 1, 2 and 3.");
        });
      assert.equal(await ballot.locator(".ring b").innerText(), String(count - 1), "Use a fresh deployment.");
      await click(answer);
      if (index === 2) {
        await ballot.evaluate(() => (window.cancelVote = true));
        await click("Отправить голос");
        await ballot.getByText(/Подписание отменено/).waitFor();
        assert.equal(await ballot.locator(".ring b").innerText(), "0");
        await ballot.evaluate(() => (window.cancelVote = false));
        console.log("OK: switch chain and reject signature");
        await click(answer);
      }
      if (index === 1) await ballot.screenshot({ path: "screenshots/01-choice.png", animations: "disabled" });
      await click("Отправить голос");
      await ballot.getByText("Голос учтён", { exact: false }).waitFor();
      await ballot
        .locator(".ring b")
        .filter({ hasText: String(count) })
        .waitFor();
      assert.equal(await ballot.locator(".ring b").innerText(), String(count));
      assert(await ballot.getByRole("button", { name: "Против", exact: true }).isDisabled());
      assert(await ballot.getByRole("button", { name: "За", exact: true }).isDisabled());
      console.log("OK: vote", count, answer);
      if (index === 1) {
        await ballot.screenshot({ path: "screenshots/02-confirmed.png", animations: "disabled" });
        await ballot.getByRole("link", { name: "Результаты" }).click();
        await ballot.locator("tbody tr").nth(2).waitFor();
        assert.deepEqual(await ballot.locator(".legend strong").allTextContents(), ["2", "1"]);
        assert.equal(await ballot.locator(".verdict").innerText(), "Победает «За»");
        await ballot.screenshot({ path: "screenshots/03-history.png", animations: "disabled" });
        await ballot.getByLabel("Мой голос").check();
        await ballot.waitForFunction(() => document.querySelectorAll("tbody tr").length === 1);
        assert.equal((await ballot.locator("tbody td").nth(2).innerText()).trim(), "За");
        await ballot.setViewportSize({ width: 375, height: 812 });
        await ballot.getByRole("link", { name: "Голосование" }).click();
        await ballot.getByText("Вы уже проголосовали").waitFor();
        assert(await ballot.getByRole("button", { name: "За", exact: true }).isDisabled());
        console.log("OK: event history, filter, blocked repeat on mobile");
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
