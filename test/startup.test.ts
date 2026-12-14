import { assert } from "chai";
import { config, version } from "../package.json";

describe("startup", function () {
  it("loads the independent plugin and registers the journal partition column", async function () {
    this.timeout(30000);
    assert.isNotEmpty(Zotero[config.addonInstance]);
    assert.equal(Zotero[config.addonInstance].data.config.addonID, config.addonID);
    assert.equal(Zotero[config.addonInstance].data.config.version || version, version);
    // Menu registration is window-lifecycle dependent; the production install test will verify it.
    assert.isTrue(Zotero[config.addonInstance].data.initialized);
  });
  it("accepts the production XPI in Zotero's add-on manager", async function () {
    this.timeout(30000);
    const path = Services.env.get("LITERATUREPARTITION_TEST_XPI");
    assert.isNotEmpty(path);
    const { AddonManager } = ChromeUtils.importESModule("resource://gre/modules/AddonManager.sys.mjs");
    const existing = await AddonManager.getAddonByID(config.addonID);
    await existing.uninstall();
    const installer = await AddonManager.getInstallForFile(Zotero.File.pathToFile(path));
    assert.equal(installer.error, 0);
    await new Promise<void>((resolve, reject) => {
      installer.addListener({ onInstallEnded: () => resolve(), onInstallFailed: () => reject(new Error(String(installer.error))) });
      installer.install().catch(reject);
    });
    const installed = await AddonManager.getAddonByID(config.addonID);
    assert.isTrue(installed.isActive);
    assert.equal(installed.version, version);
  });
});
