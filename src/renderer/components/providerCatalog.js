// Import the old per-provider preferences only from the app's own renderer.
// Remove a legacy value only after the main process confirms it is stored.
export async function providerCatalog() {
  const ai = window.chinazes.ai;
  const name = 'chinazes:ai-keys-per-provider';
  const raw = localStorage.getItem(name);
  if (raw) {
    try {
      const previous = JSON.parse(raw);
      const migrated = await ai.importConnections(previous);
      if (localStorage.getItem(name) === raw) {
        for (const id of migrated) delete previous[id];
        if (Object.values(previous).some(Boolean)) localStorage.setItem(name, JSON.stringify(previous));
        else localStorage.removeItem(name);
      }
    } catch {
      /* Keep the previous data intact for a later retry. */
    }
  }
  return ai.providers();
}
