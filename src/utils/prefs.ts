import { config } from "../../package.json";
type Prefs = _ZoteroTypes.Prefs["PluginPrefsMap"];
export function getPref<K extends keyof Prefs>(key: K): Prefs[K] { return Zotero.Prefs.get(`${config.prefsPrefix}.${key}`, true) as Prefs[K]; }
export function setPref<K extends keyof Prefs>(key: K, value: Prefs[K]) { return Zotero.Prefs.set(`${config.prefsPrefix}.${key}`, value, true); }
