import { hardhat } from "viem/chains";

const scaffoldConfig = {
  targetNetworks: [hardhat],
  pollingInterval: 3000,
  rpcOverrides: { [hardhat.id]: "http://127.0.0.1:8545" },
} as const;
export default scaffoldConfig;
