const { isAddress, parseEther, toQuantity } = require("ethers");

async function rpc(method, params = []) {
  const response = await fetch("http://127.0.0.1:8545", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const { result, error } = await response.json();
  if (error) throw Error(error.message);
  return result;
}
async function fund(address) {
  if (!isAddress(address)) throw Error("npm run fund -- 0x... (public address)");
  if ((await rpc("eth_chainId")) !== "0x7a69") throw Error("Expected local chain 31337");
  const balance = BigInt(await rpc("eth_getBalance", [address, "latest"]));
  await rpc("hardhat_setBalance", [address, toQuantity(balance + parseEther("1"))]);
  console.log("+1 local test ETH", address);
}
fund(process.argv[2]).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
