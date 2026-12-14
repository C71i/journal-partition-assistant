var chromeHandle;
function install(data, reason) {}
async function startup({ rootURI }, reason) {
  var aom = Components.classes["@mozilla.org/addons/addon-manager-startup;1"].getService(Components.interfaces.amIAddonManagerStartup);
  var manifestURI = Services.io.newURI(rootURI + "manifest.json");
  chromeHandle = aom.registerChrome(manifestURI, [["content", "__addonRef__", rootURI + "content/"]]);
  const ctx = { rootURI }; ctx._globalThis = ctx;
  Services.scriptloader.loadSubScript(`${rootURI}/content/scripts/__addonRef__.js`, ctx);
  await Zotero.__addonInstance__.hooks.onStartup();
}
async function onMainWindowLoad({ window }) { await Zotero.__addonInstance__?.hooks.onMainWindowLoad(window); }
async function onMainWindowUnload({ window }) { await Zotero.__addonInstance__?.hooks.onMainWindowUnload?.(window); }
async function shutdown(data, reason) {
  if (reason === APP_SHUTDOWN) return;
  await Zotero.__addonInstance__?.hooks.onShutdown();
  chromeHandle?.destruct(); chromeHandle = null;
}
function uninstall(data, reason) {}
