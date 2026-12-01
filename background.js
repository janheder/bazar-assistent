/**
 * Background service worker.
 * Drží API klíč mimo obsah stránky a volá DeepSeek.
 */

import { getSettings } from './lib/settings.js';
import { writeListing, verifyKey, DeepSeekError } from './lib/deepseek.js';

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});
});

chrome.runtime.onStartup?.addListener(() => {
  chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});
});

function failure(err) {
  if (err instanceof DeepSeekError) {
    return { ok: false, error: { code: err.code, message: err.message } };
  }
  console.error('[BazarAsistent] neočekávaná chyba:', err);
  return { ok: false, error: { code: 'unexpected', message: 'Něco se pokazilo. Zkus to znovu.' } };
}

async function handleGenerate(message) {
  const settings = await getSettings();
  if (!settings.apiKey) {
    throw new DeepSeekError('Chybí API klíč. Nastav ho v záložce Nastavení.', { code: 'missing_key' });
  }

  const listing = await writeListing({
    apiKey: settings.apiKey,
    photos: message.photos,
    note: message.note || '',
    template: settings.template || '',
  });

  return { ok: true, listing };
}

async function handleVerifyKey(message) {
  const settings = await getSettings();
  const apiKey = (message.apiKey || settings.apiKey || '').trim();
  await verifyKey(apiKey);
  return { ok: true };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const type = message?.type;

  if (type === 'generate') {
    handleGenerate(message).then(sendResponse).catch((err) => sendResponse(failure(err)));
    return true;
  }

  if (type === 'verify-key') {
    handleVerifyKey(message).then(sendResponse).catch((err) => sendResponse(failure(err)));
    return true;
  }

  return false;
});
