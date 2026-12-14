(() => {
  // Zotero loads preference panes as XHTML fragments. Scripts embedded in the
  // fragment are not executed, so this file is registered via PreferencePanes.
  const doc = document;
  if (doc.documentElement?.getAttribute("data-jp-display-settings-initialized") === "true") return;

  let attempts = 0;
  const initialize = () => {
    try {
      const action = Zotero.JournalPartitionAssistant?.data?.actions?.initDisplaySettings;
      if (typeof action === "function" && doc.getElementById("jp-alias-rules")) {
        action(doc);
        doc.documentElement.setAttribute("data-jp-display-settings-initialized", "true");
        return;
      }
    } catch (error) {
      Zotero.debug(`Journal Partition: settings initialization failed: ${String(error)}`);
    }
    if (++attempts < 100) window.setTimeout(initialize, 100);
    else Zotero.debug("Journal Partition: settings initialization timed out");
  };

  initialize();
})();
