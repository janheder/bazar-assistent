/**
 * Bazos.cz adaptér.
 * Vyplní formulář „Přidat inzerát“ a přiloží fotky. Nikdy neodesílá.
 * Content scripty neumí ESM importy, proto je soubor samostatný.
 */

(() => {
  if (window.__bazarAsistentBazos) return;
  window.__bazarAsistentBazos = true;

  // ---------------------------------------------------------------- utils

  const normalize = (value) =>
    String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  const field = (name) => document.querySelector(`[name="${name}"]`);
  const formReady = () => Boolean(field('nadpis') && field('popis'));
  const needsPhoneVerification = () => !formReady() && Boolean(field('teloverit'));

  function setValue(node, value) {
    const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value');
    if (descriptor?.set) descriptor.set.call(node, value);
    else node.value = value;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function fillField(name, label, value, report) {
    if (!value) return;
    const node = field(name);
    if (!node) {
      report.skipped.push(`${label} (pole nenalezeno)`);
      return;
    }
    setValue(node, value);
    report.filled.push(label);
  }

  function scoreOption(option, target) {
    const text = normalize(option.textContent);
    if (!text) return 0;
    if (text === target) return 100;
    if (text.includes(target) || target.includes(text)) return 70;
    const words = new Set(text.split(' '));
    let shared = 0;
    for (const word of target.split(' ')) {
      if (word.length > 2 && words.has(word)) shared += 1;
    }
    return shared ? 40 + shared * 5 : 0;
  }

  function matchOption(select, label, minScore = 40) {
    const target = normalize(label);
    if (!select || !target) return null;

    let best = null;
    let bestScore = 0;
    for (const option of select.options) {
      if (!option.value || option.value === '0') continue;
      const score = scoreOption(option, target);
      if (score > bestScore) {
        bestScore = score;
        best = option;
      }
    }
    return bestScore >= minScore ? best : null;
  }

  function listOptions(select) {
    if (!select) return [];
    return [...select.options]
      .filter((option) => option.value && option.value !== '0')
      .map((option) => option.textContent.trim())
      .filter(Boolean)
      .slice(0, 200);
  }

  function setSelect(select, option) {
    select.value = option.value;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /** Některé selecty na Bazosu mají onchange="this.form.submit()". */
  function changeMayReload(node) {
    const attr = node.getAttribute?.('onchange') || '';
    const prop = typeof node.onchange === 'function' ? String(node.onchange) : '';
    return /submit|location|reload|window\./i.test(attr) || /submit|location|reload/i.test(prop);
  }

  function waitForOptions(select, timeoutMs = 5000) {
    if (!select) return Promise.resolve(false);
    if (select.options.length > 1) return Promise.resolve(true);

    return new Promise((resolve) => {
      const finish = (value) => {
        observer.disconnect();
        clearTimeout(timer);
        resolve(value);
      };
      const check = () => {
        if (select.options.length > 1) finish(true);
      };
      const observer = new MutationObserver(check);
      observer.observe(select, { childList: true, subtree: true });
      const timer = setTimeout(() => finish(select.options.length > 1), timeoutMs);
      check();
    });
  }

  /** Cena: přepínač „dohodou“ vs. pevná cena. */
  function setPriceMode(mode) {
    const nodes = [...document.querySelectorAll('[name="cenavyber"]')];
    if (!nodes.length) return false;

    const wantsDohodou = mode === 'dohodou';
    const first = nodes[0];

    if (first.tagName === 'SELECT') {
      const target = [...first.options].find((option) => /dohod/i.test(option.textContent) === wantsDohodou);
      if (!target) return false;
      first.value = target.value;
      first.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }

    const target = nodes.find((node) => {
      const label = node.closest('label')?.innerText || node.parentElement?.innerText || '';
      return /dohod/i.test(label) === wantsDohodou;
    });
    if (!target) return false;

    target.checked = true;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  // ---------------------------------------------------------------- fill

  async function fill(payload) {
    const report = { filled: [], warnings: [], skipped: [] };

    if (!formReady()) {
      return {
        ok: false,
        message: needsPhoneVerification()
          ? 'Bazos nejdřív chce ověřit telefon SMS kódem. Dokonči ověření a pak to zkus znovu.'
          : 'Na této stránce není formulář inzerátu. Otevři „Přidat inzerát“ na Bazos.cz.',
      };
    }

    const listing = payload?.listing || {};
    const profile = payload?.profile || {};
    const options = payload?.options || {};
    let reloadExpected = false;

    fillField('nadpis', 'Titulek', listing.title, report);
    fillField('popis', 'Popis', listing.description, report);
    fillField('jmeno', 'Jméno', profile.name, report);
    fillField('telefoni', 'Telefon', profile.phone, report);
    fillField('lokalita', 'PSČ', profile.psc, report);
    fillField('heslobazar', 'Heslo inzerátu', profile.listingPassword, report);

    if (listing.priceDohodou) {
      const priceNode = field('cena');
      if (priceNode) setValue(priceNode, '');
      if (setPriceMode('dohodou')) report.filled.push('Cena: dohodou');
      else report.warnings.push('Nepodařilo se nastavit „cena dohodou“. Zkontroluj to ručně.');
    } else if (listing.price) {
      fillField('cena', 'Cena', String(listing.price), report);
      setPriceMode('pevna');
    }

    if (options.autoSection !== false) {
      const section = await applySection(listing, options, report);
      reloadExpected = section.reloadExpected;
      if (!reloadExpected) await applyCategory(listing, options, report);
    } else {
      report.warnings.push('Rubriku a kategorii vyber ručně (automatický výběr je vypnutý).');
    }

    // Doplňková varování podle stavu formuláře
    const sectionText = (field('section')?.selectedOptions?.[0]?.textContent || '').trim();
    if (/sluzby|prace/i.test(normalize(sectionText))) {
      report.warnings.push('Vybraná rubrika je placená – Bazos vyžaduje poukázku.');
    }
    if (/reality/i.test(normalize(sectionText)) && field('type')) {
      report.warnings.push('U rubriky Reality je potřeba vybrat typ inzerátu.');
    }
    if (Number(listing.price) > 50000) {
      report.warnings.push('Cena nad 50 000 Kč: Bazos vyžaduje ověřený telefon shodný s inzerátem.');
    }

    return { ok: true, report, reloadExpected };
  }

  async function applySection(listing, options, report) {
    const section = field('section');
    if (!section) {
      report.warnings.push('Pole rubriky nenalezeno – vyber ji ručně.');
      return { reloadExpected: false };
    }

    if (options.skipSection) return { reloadExpected: false };

    const label = listing.sectionLabel;
    if (!label) {
      report.warnings.push('Rubriku vyber ručně.');
      return { reloadExpected: false };
    }

    const option = matchOption(section, label);
    if (!option) {
      report.warnings.push(`Rubrika „${label}“ v nabídce není – vyber ji ručně.`);
      return { reloadExpected: false };
    }

    if (section.value === option.value) {
      report.filled.push(`Rubrika: ${option.textContent.trim()}`);
      return { reloadExpected: false };
    }

    const reload = changeMayReload(section);
    report.filled.push(`Rubrika: ${option.textContent.trim()}`);

    if (reload) {
      // Odpověď musí odejít dřív, než stránka začne navigovat.
      setTimeout(() => setSelect(section, option), 80);
      return { reloadExpected: true };
    }

    setSelect(section, option);
    await waitForOptions(field('category'));
    return { reloadExpected: false };
  }

  async function applyCategory(listing, options, report) {
    const category = field('category');
    if (!category) {
      report.skipped.push('Kategorie (pole nenalezeno)');
      return;
    }

    const label = listing.categoryLabel;
    if (!label) {
      report.warnings.push('Kategorii vyber ručně.');
      return;
    }

    if (category.options.length <= 1) {
      const loaded = await waitForOptions(category);
      if (!loaded) {
        report.warnings.push(
          options.skipSection
            ? 'Rubrika se po obnovení stránky nepropsala – vyber rubriku i kategorii ručně.'
            : 'Kategorie se nenačetly – vyber je ručně.',
        );
        return;
      }
    }

    const option = matchOption(category, label, 70);
    if (!option) {
      report.warnings.push(`Kategorie „${label}“ v nabídce není – vyber ji ručně.`);
      report.availableCategories = listOptions(category);
      return;
    }

    if (changeMayReload(category)) {
      report.warnings.push('Kategorii vyber ručně (změna by mohla obnovit formulář).');
      report.availableCategories = listOptions(category);
      return;
    }

    setSelect(category, option);
    report.filled.push(`Kategorie: ${option.textContent.trim()}`);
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

  function findDropzone() {
    if (!window.Dropzone) return null;
    try {
      const node = document.querySelector('.dropzone, #dropzone, .dz-clickable, [class*="dropzone"]');
      if (node && typeof window.Dropzone.forElement === 'function') {
        const instance = window.Dropzone.forElement(node);
        if (instance && typeof instance.addFile === 'function') return instance;
      }
    } catch {
      // ignorovat a zkusit instances
    }

    const instances = window.Dropzone.instances;
    if (Array.isArray(instances)) {
      const instance = instances.find((item) => item && typeof item.addFile === 'function');
      if (instance) return instance;
    }
    return null;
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

    const dropzone = findDropzone();
    if (dropzone) {
      try {
        dropzone.addFile(file);
        const rejected = typeof dropzone.getRejectedFiles === 'function' ? dropzone.getRejectedFiles() : [];
        if (rejected.includes(file)) {
          return { ok: false, message: 'Bazos fotku odmítl (typ nebo velikost). Přetáhni ji ručně.' };
        }
        return photoResult(file.name);
      } catch {
        // zkusíme klasický input
      }
    }

    const input = document.querySelector('input[type="file"]');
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
      sendResponse({ ok: true, site: 'bazos', ready: formReady() });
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
