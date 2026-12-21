import type scaffoldConfig from "~~/scaffold.config";
export type AllowedChainIds = (typeof scaffoldConfig)["targetNetworks"][number]["id"];
