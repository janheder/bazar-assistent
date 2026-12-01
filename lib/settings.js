/**
 * Nastavení rozšíření. Vše se ukládá do chrome.storage.local (jen lokálně).
 */

export const DEFAULT_SETTINGS = {
  apiKey: '',
  name: '',
  phone: '',
  psc: '',
  listingPassword: '',
  useListingPassword: false,
  photosMax: 6,
  tone: 'structured',
  template: '',
};

export async function getSettings() {
  const stored = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(stored?.settings || {}) };
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}

export async function clearAllData() {
  await chrome.storage.local.clear();
}
