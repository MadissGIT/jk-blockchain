import { createConfig, http, injected } from "wagmi";
import scaffoldConfig from "~~/scaffold.config";

const [chain] = scaffoldConfig.targetNetworks;
export const wagmiConfig = createConfig({
  chains: scaffoldConfig.targetNetworks,
  connectors: [injected({ target: "metaMask", shimDisconnect: true })],
  transports: { [chain.id]: http(scaffoldConfig.rpcOverrides[chain.id], { retryCount: 1, timeout: 5000 }) },
  pollingInterval: scaffoldConfig.pollingInterval,
  ssr: true,
});
