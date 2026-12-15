import { BasicTool } from "zotero-plugin-toolkit";
import Addon from "./addon";
import { config } from "../package.json";
const basic = new BasicTool();
if (!(basic.getGlobal("Zotero") as any)[config.addonInstance]) {
  _globalThis.addon = new Addon();
  Object.defineProperty(_globalThis, "ztoolkit", { get: () => _globalThis.addon.data.ztoolkit });
  (basic.getGlobal("Zotero") as any)[config.addonInstance] = addon;
}
