import { config } from "../../package.json";
export function initLocale() { addon.data.locale = { current: new Localization([`${config.addonRef}-addon`]) }; }
export function getString(id: string) { return addon.data.locale?.current?.formatValueSync(`${config.addonRef}-${id}`) || id; }
