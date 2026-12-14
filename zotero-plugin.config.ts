import { defineConfig } from "zotero-plugin-scaffold";
import pkg from "./package.json";

const dist = process.env.NODE_ENV === "test" ? ".scaffold/test-build" : ".scaffold/build";

export default defineConfig({
  source: ["src", "addon"],
  dist,
  name: pkg.config.addonName,
  id: pkg.config.addonID,
  namespace: pkg.config.addonRef,
  updateURL:
    "https://github.com/C71i/journal-partition-assistant/releases/latest/download/update.json",
  xpiDownloadLink:
    "https://github.com/C71i/journal-partition-assistant/releases/latest/download/journal-partition-assistant-2.0.0.xpi",
  build: {
    assets: ["addon/**/*.*"],
    define: {
      ...pkg.config, author: pkg.author, description: pkg.description,
      homepage: pkg.homepage, buildVersion: pkg.version,
    },
    prefs: { prefix: pkg.config.prefsPrefix },
    esbuildOptions: [{
      entryPoints: ["src/index.ts"],
      define: { __env__: `"${process.env.NODE_ENV}"` },
      bundle: true, target: "firefox115",
      outfile: `${dist}/addon/content/scripts/${pkg.config.addonRef}.js`,
    }],
  },
  test: { waitForPlugin: `() => Zotero.${pkg.config.addonInstance}.data.initialized` },
});
