/**
 * Aukro.cz adaptér.
 * Vyplní formulář „Vystavit nabídku“ na aukro.cz/vystavit/rozsireny a přiloží fotky.
 * Vždy volí „pouze kup teď“, 30 dní, automatické prodlužování a Zásilkovnu přes Aukro.
 * Kategorie zůstává ruční. Nikdy neodesílá ani nekliká na „Přejít ke kontrole a rekapitulaci“.
 * Content scripty neumí ESM importy, proto je soubor samostatný.
 */

(() => {
  if (window.__bazarAsistentAukro) return;
  window.__bazarAsistentAukro = true;

  // ---------------------------------------------------------------- utils

  const normalizeText = (value) =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Stabilní kotvy formuláře – Angular mění generované názvy (mat-radio-group-N)
  // i dostupnost cenového bloku podle zvoleného typu nabídky.
  const formRoot = () =>
    document.querySelector('.c-product-add__fill-form__product-info') ||
    document.querySelector('auk-product-info');
  const titleInput = () =>
    document.querySelector('#offer-expose-item-name input[type="text"]') ||
    document.querySelector('.c-product-add__fill-form__product-info input.enter-name');
  const descriptionEditor = () => document.querySelector('quill-editor .ql-editor[contenteditable="true"]');
  const priceInput = () =>
    document.querySelector('[data-scrollid="buyNowPrice"] input[type="number"]') ||
    document.querySelector('[data-testid="buyNowPrice"] input[type="number"]');
  const durationSelect = () => document.querySelector('[data-scrollid="itemDuration"] select');
  const photoInput = () => document.querySelector('auk-photos-picker input[type="file"][multiple]');

  /** Radio „pouze kup teď“ podle textu – name="mat-radio-group-N" je generované. */
  const buyNowRadio = () => {
    for (const button of document.querySelectorAll('mat-radio-group mat-radio-button')) {
      if (!normalizeText(button.textContent).includes('kup ted')) continue;
      const input = button.querySelector('input[type="radio"]');
      if (input) return input;
    }
    return document.querySelector('auk-auction-type input[type="radio"][value="1"]');
  };

  // Jednoduché vystavení má jiný DOM – jen na něj umíme upozornit.
  const isSimpleForm = () => (location.pathname || '').startsWith('/jednoduche-vystaveni');

  const formReady = () => Boolean(formRoot() && titleInput());

  function notFoundMessage() {
    if (isSimpleForm()) {
      return 'Jsi na jednoduchém vystavení. Otevři aukro.cz/vystavit/rozsireny a zkus to znovu.';
    }
    return 'Na této stránce není formulář „Vystavit nabídku“. Přihlas se na Aukro a otevři stránku vystavení nabídky (aukro.cz/vystavit/rozsireny).';
  }

  function logDiagnostics() {
    console.warn('[BazarAsistent] Aukro: formulář nenalezen', {
      href: location.href,
      hasRoot: Boolean(formRoot()),
      hasTitle: Boolean(titleInput()),
      hasPrice: Boolean(priceInput()),
      hasDescription: Boolean(descriptionEditor()),
      hasAuctionType: Boolean(document.querySelector('auk-auction-type')),
    });
  }

  function setValue(node, value) {
    const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value');
    if (descriptor?.set) descriptor.set.call(node, value);
    else node.value = value;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** Čeká, dokud predikát nevrátí truthy hodnotu, nebo nevyprší čas. */
  function waitFor(predicate, timeoutMs = 5000) {
    return new Promise((resolve) => {
      const deadline = Date.now() + timeoutMs;
      const tick = () => {
        let value = null;
        try {
          value = predicate();
        } catch {
          value = null;
        }
        if (value) {
          resolve(value);
          return;
        }
        if (Date.now() >= deadline) {
          resolve(null);
          return;
        }
        setTimeout(tick, 100);
      };
      tick();
    });
  }

  /** Najde checkbox v auk-aukro-checkbox podle viditelného textu v .title. */
  function findCheckboxByText(text) {
    const target = normalizeText(text);
    if (!target) return null;

    for (const wrap of document.querySelectorAll('auk-aukro-checkbox')) {
      const title = wrap.querySelector('label .title');
      if (!title || !normalizeText(title.textContent).includes(target)) continue;
      const input = wrap.querySelector('input[type="checkbox"]');
      if (input) return input;
    }
    return null;
  }

  function check(input) {
    if (!input || input.disabled) return false;
    if (!input.checked) input.click();
    return input.checked;
  }

  function setSelectByText(select, text) {
    if (!select) return false;
    const target = normalizeText(text);
    const option = [...select.options].find((item) => normalizeText(item.textContent).includes(target));
    if (!option) return false;
    select.value = option.value;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function escapeHtml(value) {
    return String(value).replace(
      /[&<>"']/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
    );
  }

  function descriptionApplied(editor, text) {
    const expected = normalizeText(text).slice(0, 40);
    if (!expected) return false;
    return normalizeText(editor.innerText).includes(expected);
  }

  function setDescription(text) {
    const editor = descriptionEditor();
    if (!editor) return false;

    editor.focus();
    try {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(editor);
      selection.removeAllRanges();
      selection.addRange(range);
      document.execCommand('insertText', false, text);
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    } catch {
      // zkusíme fallback níže
    }

    if (descriptionApplied(editor, text)) return true;

    try {
      editor.innerHTML = String(text)
        .split(/\n{2,}/)
        .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
        .join('');
      editor.classList.remove('ql-blank');
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
    } catch {
      return false;
    }

    return descriptionApplied(editor, text);
  }

  // ---------------------------------------------------------------- shipping

  function shippingSectionHasZasilkovna() {
    const section = document.querySelector('auk-shipping-select');
    return Boolean(section && normalizeText(section.textContent).includes('zasilkovna'));
  }

  async function applyShipping(report) {
    if (shippingSectionHasZasilkovna()) {
      report.filled.push('Doprava: Zásilkovna přes Aukro');
      return;
    }

    const add = document.querySelector('#shipping-options-add');
    if (!add) {
      report.warnings.push('Tlačítko „Přidat způsob dopravy“ jsem nenašel. Zásilkovnu vyber ručně.');
      return;
    }

    add.click();
    const box = await waitFor(
      () => document.querySelector('#shipping-options-dialog-aukro-zasilkovna-input'),
      5000,
    );

    if (!box) {
      report.warnings.push('Dialog dopravy se neotevřel. Zásilkovnu vyber ručně.');
      return;
    }

    if (box.disabled) {
      report.warnings.push('Zásilkovna přes Aukro je nedostupná. Vyber dopravu ručně.');
    } else if (!box.checked) {
      box.click();
    }

    const done = document.querySelector('button[name="shipping-options-dialog-done"]');
    if (!done) {
      report.warnings.push('Potvrzovací tlačítko „Hotovo“ v dialogu dopravy jsem nenašel. Potvrď ho ručně.');
      return;
    }

    done.click();
    const closed = await waitFor(
      () => !document.querySelector('#shipping-options-dialog-aukro-zasilkovna-input'),
      3000,
    );
    if (!closed) report.warnings.push('Dialog dopravy se nezavřel. Zkontroluj Zásilkovnu ručně.');

    const applied = await waitFor(() => shippingSectionHasZasilkovna(), 3000);
    if (applied) report.filled.push('Doprava: Zásilkovna přes Aukro');
    else report.warnings.push('Zásilkovnu přes Aukro se nepodařilo přidat. Vyber ji ručně.');
  }

  // ---------------------------------------------------------------- fill

  async function fill(payload) {
    const report = { filled: [], warnings: [], skipped: [] };

    // Angular renderuje formulář asynchronně – chvíli počkáme, než stránku odmítneme.
    const ready = formReady() || (await waitFor(() => formReady(), 8000));
    if (!ready) {
      logDiagnostics();
      return { ok: false, message: notFoundMessage() };
    }

    const listing = payload?.listing || {};

    // 1. Nejdřív „pouze kup teď“ – přepnutí typu nabídky překreslí blok s cenou a délkou.
    const buyNow = buyNowRadio();
    if (buyNow) {
      if (!buyNow.checked) buyNow.click();
      if (buyNow.checked) report.filled.push('Typ nabídky: pouze kup teď');
      else report.warnings.push('Nepodařilo se vybrat „pouze kup teď“. Zkontroluj typ nabídky ručně.');
    } else {
      report.warnings.push('Volbu „pouze kup teď“ jsem nenašel. Zkontroluj typ nabídky ručně.');
    }

    await waitFor(() => priceInput(), 5000);

    // 2. Titulek.
    if (listing.title) {
      const input = titleInput();
      if (input) {
        setValue(input, listing.title);
        input.blur?.();
        report.filled.push('Titulek');
      } else {
        report.skipped.push('Titulek (pole nenalezeno)');
      }
    } else {
      report.skipped.push('Titulek (prázdný)');
    }

    // 3. Popis do Quill editoru.
    if (listing.description) {
      if (setDescription(listing.description)) report.filled.push('Popis');
      else report.warnings.push('Popis se nepodařilo vložit do editoru. Zkopíruj ho ručně z panelu.');
    } else {
      report.skipped.push('Popis (prázdný)');
    }

    // 4. Cena (u Aukra povinná).
    const price = Number(listing.price);
    if (Number.isFinite(price) && price > 0) {
      const node = await waitFor(() => priceInput(), 5000);
      if (node) {
        setValue(node, String(Math.round(price)));
        await sleep(120);
        if (/\d/.test(node.value)) report.filled.push('Cena');
        else report.warnings.push('Cenu se nepodařilo vložit. Zadej ji ručně.');
      } else {
        report.warnings.push('Pole ceny se nenaložilo. Zadej cenu ručně.');
      }
    } else {
      report.warnings.push('Aukro vyžaduje cenu. Zadej ji ručně.');
    }

    // 5. Délka 30 dní.
    const duration = await waitFor(() => durationSelect(), 3000);
    if (duration && setSelectByText(duration, '30')) report.filled.push('Délka: 30 dní');
    else report.warnings.push('Délku 30 dní vyber ručně.');

    // 6. Automatické prodlužování – podle textu, protože name je v DOM dvakrát.
    const extend = findCheckboxByText('Automaticky prodlužovat do vyprodání všech položek');
    if (extend && check(extend)) report.filled.push('Automatické prodlužování');
    else report.warnings.push('„Automaticky prodlužovat do vyprodání všech položek“ zaškrtni ručně.');

    // 7. Nabídnout cenu.
    const offer = document.querySelector('input[name="showBestOffer"]');
    if (offer && check(offer)) report.filled.push('Nabídnout cenu');
    else report.warnings.push('„Umožnit kupujícímu nabídnout Vám cenu“ zaškrtni ručně.');

    // 8. Doprava.
    await applyShipping(report);

    // 9. Co zůstává ruční.
    report.warnings.push('Kategorii vyber ručně tlačítkem Vybrat kategorii.');
    report.warnings.push('Počet kusů zkontroluj ručně (výchozí 1).');
    report.warnings.push('Místo prodeje a propagaci nechává adaptér beze změny.');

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
      sendResponse({ ok: true, site: 'aukro', ready: formReady() });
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
