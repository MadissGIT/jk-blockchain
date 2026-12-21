// Scaffold-ETH 2 ABI types restricted to the locally generated deployments.
import type {
  Abi,
  AbiParametersToPrimitiveTypes,
  ExtractAbiFunction,
  ExtractAbiFunctionNames,
} from "abitype";
import type { UseReadContractParameters } from "wagmi";
import type { AllowedChainIds } from ".";
import deployedContracts from "~~/contracts/deployedContracts";

export const contracts = deployedContracts;
type Contracts = (typeof contracts)[AllowedChainIds];
export type ContractName = keyof Contracts;
export type Contract<C extends ContractName> = Contracts[C];
export type ContractAbi<C extends ContractName = ContractName> = Contract<C>["abi"];
type Outputs<A extends Abi, F extends string> = AbiParametersToPrimitiveTypes<
  ExtractAbiFunction<A, F>["outputs"]
>;
export type AbiFunctionReturnType<A extends Abi, F extends string> =
  Outputs<A, F> extends readonly [infer T] ? T : Outputs<A, F>;
export type UseDeployedContractConfig<C extends ContractName> = {
  contractName: C;
  chainId?: AllowedChainIds;
};
type Args<A extends Abi, F extends string> = AbiParametersToPrimitiveTypes<
  ExtractAbiFunction<A, F>["inputs"]
>;
export type UseScaffoldReadConfig<
  C extends ContractName,
  F extends ExtractAbiFunctionNames<ContractAbi<C>, "pure" | "view">,
> = UseDeployedContractConfig<C> & { functionName: F; watch?: boolean } & (Args<
    ContractAbi<C>,
    F
  > extends readonly []
    ? { args?: never }
    : { args: Args<ContractAbi<C>, F> }) &
  Omit<UseReadContractParameters, "chainId" | "abi" | "address" | "functionName" | "args">;
