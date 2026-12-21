import scaffoldConfig from "~~/scaffold.config";
import type { AllowedChainIds } from "~~/utils/scaffold-eth";
export function useSelectedNetwork(chainId?: AllowedChainIds) {
  return (
    scaffoldConfig.targetNetworks.find((network) => network.id === chainId) ??
    scaffoldConfig.targetNetworks[0]
  );
}
export * from "./useDeployedContractInfo";
export * from "./useScaffoldReadContract";
