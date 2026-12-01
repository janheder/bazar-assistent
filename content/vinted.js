/**
 * Vinted.cz adaptér.
 * Vyplní titulek, popis a cenu na stránce „Nabídnout předmět“ a přiloží fotky.
 * Kategorie a podrobnosti zůstávají ruční. Nikdy neodesílá ani nekliká na „Vystavit“.
 * Content scripty neumí ESM importy, proto je soubor samostatný.
 */

(() => {
  if (window.__bazarAsistentVinted) return;
  window.__bazarAsistentVinted = true;

  // ---------------------------------------------------------------- utils

  const titleInput = () =>
    document.querySelector('input#title[name="title"], input[data-testid="title--input"]');

  const descriptionInput = () =>
    document.querySelector('textarea#description[name="description"], textarea[data-testid="description--input"]');

  const priceInput = () =>
    document.querySelector('input#price[name="price"], input[data-testid="price-input--input"]');

  const photoInput = () =>
    document.querySelector('input[data-testid="add-photos-input"][name="photos"], input[type="file"][name="photos"]');

  const formReady = () => Boolean(titleInput() && descriptionInput() && priceInput());

  function setValue(node, value) {
    const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value');
    if (descriptor?.set) descriptor.set.call(node, value);
    else node.value = value;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ---------------------------------------------------------------- fill

  async function fill(payload) {
    const report = { filled: [], warnings: [], skipped: [] };

    if (!formReady()) {
      return {
        ok: false,
        message:
          'Na této stránce není formulář „Nabídnout předmět“. Přihlas se na Vinted a otevři stránku nabídnutí předmětu.',
      };
    }

    const listing = payload?.listing || {};

    if (listing.title) {
      setValue(titleInput(), listing.title);
      report.filled.push('Titulek');
    } else {
      report.skipped.push('Titulek (prázdný)');
    }

    if (listing.description) {
      setValue(descriptionInput(), listing.description);
      report.filled.push('Popis');
    } else {
      report.skipped.push('Popis (prázdný)');
    }

    const digits = String(listing.price ?? '').replace(/\D+/g, '');
    if (!listing.priceDohodou && digits) {
      const price = priceInput();
      setValue(price, digits);
      // Vinted částku sám naformátuje – ověříme, že v poli zůstalo číslo.
      await new Promise((resolve) => setTimeout(resolve, 120));
      if (/\d/.test(price.value)) report.filled.push('Cena');
      else report.warnings.push('Cenu se nepodařilo vložit. Zadej ji ručně.');
    } else {
      report.warnings.push('Cenu zadej ručně.');
    }

    report.warnings.push('Kategorii a podrobnosti o předmětu vyber ručně.');

    return { ok: true, report, reloadExpected: false };
  }

  // ---------------------------------------------------------------- photos

  function dataUrlToFile(dataUrl, name) {
    const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(String(dataUrl || ''));
    if (!match) throw new Error('Fotka nemá platný formát.');

    const mime = match[1] || 'image/jpeg';
    const bytes = match[2]
      ? Uint8Array.from(atob(match[3]), (char) => char.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(match[3]));

    const baseName = String(name || 'fotka').replace(/\.[^.]+$/, '');
    const extension = /\.(jpe?g|png|gif|webp)$/i.test(name || '') ? name.match(/\.[^.]+$/)[0] : '.jpg';
    return new File([bytes], `${baseName}${extension}`, { type: mime });
  }

  function photoResult(name) {
    return { ok: true, report: { filled: [`Fotka: ${name}`], warnings: [], skipped: [] } };
  }

  function attachPhoto(dataUrl, name) {
    let file;
    try {
      file = dataUrlToFile(dataUrl, name);
    } catch (err) {
      return { ok: false, message: err.message };
    }

    const input = photoInput();
    if (!input) {
      return { ok: false, message: 'Nenašel jsem pole pro fotky. Přetáhni je ručně.' };
    }

    try {
      const transfer = new DataTransfer();
      for (const existing of input.files ? [...input.files] : []) transfer.items.add(existing);
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return photoResult(file.name);
    } catch {
      return { ok: false, message: 'Prohlížeč nedovolil vložit fotku do formuláře. Přetáhni ji ručně.' };
    }
  }

  // ---------------------------------------------------------------- messaging

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const type = message?.type;

    if (type === 'ping') {
      sendResponse({ ok: true, site: 'vinted', ready: formReady() });
      return false;
    }

    if (type === 'fill') {
      fill(message.payload)
        .then(sendResponse)
        .catch((err) => {
          console.error('[BazarAsistent] fill failed:', err);
          sendResponse({ ok: false, message: 'Vyplňování selhalo. Zkus to znovu.' });
        });
      return true;
    }

    if (type === 'attach-photo') {
      sendResponse(attachPhoto(message.dataUrl, message.name));
      return false;
    }

    return false;
  });
})();
