import { config } from "../package.json";
import hooks from "./hooks";
import { createZToolkit } from "./utils/ztoolkit";
export default class Addon {
  data = { alive: true, config, env: __env__, initialized: false, ztoolkit: createZToolkit(), locale: undefined as any };
  hooks = hooks;
  api = {};
}
