/**
 * Side panel – UI a orchestrace.
 * Fotky drží jen v paměti, nikdy se neukládají.
 */

import { getSettings, saveSettings, clearAllData, DEFAULT_SETTINGS } from './lib/settings.js';
import { fileToDataUrl, formatBytes } from './lib/image.js';
import { BAZOS_SECTIONS, BAZOS_CATEGORIES, findSection, findCategory } from './lib/categories.js';
import { titleLimit } from './lib/sites.js';

const $ = (id) => document.getElementById(id);

const el = {
  tabListing: $('tab-btn-listing'),
  tabSettings: $('tab-btn-settings'),
  panelListing: $('tab-listing'),
  panelSettings: $('tab-settings'),

  drop: $('drop'),
  fileInput: $('file-input'),
  photosLimit: $('photos-limit'),
  thumbs: $('thumbs'),
  note: $('note'),
  generate: $('generate'),
  reset: $('reset'),
  status: $('status'),

  preview: $('preview'),
  title: $('p-title'),
  titleCount: $('title-count'),
  desc: $('p-desc'),
  price: $('p-price'),
  dohodou: $('p-dohodou'),
  dohodouLabel: $('p-dohodou-label'),
  priceInfo: $('p-price-info'),
  section: $('p-section'),
  category: $('p-category'),
  bazosFields: $('bazos-fields'),
  bazosSectionOptions: $('bazos-section-options'),
  siteHint: $('site-hint'),
  uncertain: $('p-uncertain'),
  warnings: $('p-warnings'),
  autoSection: $('p-auto-section'),
  attachPhotos: $('p-attach-photos'),
  fill: $('fill'),
  report: $('report'),

  apiKey: $('s-apikey'),
  verify: $('verify'),
  verifyStatus: $('verify-status'),
  name: $('s-name'),
  phone: $('s-phone'),
  psc: $('s-psc'),
  photosMax: $('s-photos'),
  usePassword: $('s-use-password'),
  password: $('s-password'),
  template: $('s-template'),
  save: $('save'),
  saveStatus: $('save-status'),
  clear: $('clear'),
};

/** @type {{id:number,name:string,size:number,dataUrl:string}[]} */
let photos = [];
let generating = false;
let filling = false;
/** @type {'bazos'|'vinted'|'aukro'|null} */
let currentSite = null;

// ---------------------------------------------------------------- init

async function init() {
  populateSectionOptions();
  applySiteUI(null);

  const settings = await getSettings();
  applySettingsToForm(settings);
  applyPhotosLimit(settings.photosMax);

  wireTabs();
  wirePhotos();
  wireListing();
  wireSettings();
  wireSiteDetection();

  updateGenerateState();
  refreshSite().catch(() => {});
}

function applySettingsToForm(settings) {
  el.apiKey.value = settings.apiKey || '';
  el.name.value = settings.name || '';
  el.phone.value = settings.phone || '';
  el.psc.value = settings.psc || '';
  el.photosMax.value = String(settings.photosMax ?? DEFAULT_SETTINGS.photosMax);
  el.usePassword.checked = Boolean(settings.useListingPassword);
  el.password.value = settings.listingPassword || '';
  el.password.disabled = !el.usePassword.checked;
  el.template.value = settings.template || '';
}

function applyPhotosLimit(limit) {
  const max = Math.min(10, Math.max(1, Number(limit) || DEFAULT_SETTINGS.photosMax));
  el.photosLimit.textContent = String(max);
  if (photos.length > max) photos = photos.slice(0, max);
  renderThumbs();
}

// ---------------------------------------------------------------- rubriky

function fillSelect(select, items, placeholder) {
  const options = [new Option(placeholder, '')];
  for (const item of items) options.push(new Option(item, item));
  select.replaceChildren(...options);
}

function populateSectionOptions() {
  fillSelect(el.section, BAZOS_SECTIONS, '— vyber rubriku —');
  populateCategoryOptions('');
}

function populateCategoryOptions(sectionLabel) {
  const section = findSection(sectionLabel);
  const items = section ? BAZOS_CATEGORIES[section] : [];
  fillSelect(el.category, items, section ? '— vyber kategorii —' : '— nejdřív vyber rubriku —');
  el.category.disabled = !section;
}

// ---------------------------------------------------------------- web

function applySiteUI(site) {
  currentSite =
    site === 'vinted' ? 'vinted' : site === 'bazos' ? 'bazos' : site === 'aukro' ? 'aukro' : null;
  const vinted = currentSite === 'vinted';
  const aukro = currentSite === 'aukro';
  // Na Vinted i Aukru jsou rubrika a kategorie ruční, panel je skryje.
  const manualCategory = vinted || aukro;

  el.bazosFields.hidden = manualCategory;
  el.bazosSectionOptions.hidden = manualCategory;
  el.siteHint.classList.remove('is-error');
  el.siteHint.hidden = !manualCategory;
  if (aukro) {
    el.siteHint.textContent =
      'Na Aukru se vyplní titulek, popis, cena, 30 dní, prodlužování, nabídnout cenu a Zásilkovna přes Aukro. Kategorii vyber ručně v dialogu Vybrat kategorii.';
  } else if (vinted) {
    el.siteHint.textContent =
      'Na Vinted se vyplní titulek, popis a cena. Kategorii a podrobnosti o předmětu vyber ručně, cenu Vinted sám naformátuje.';
  } else {
    el.siteHint.textContent = '';
  }

  const maxTitle = titleLimit(currentSite);
  el.title.maxLength = maxTitle;
  // Při nezjištěném webu nic netruncujeme, ať se omylem neztratí text.
  if (currentSite && el.title.value.length > maxTitle) el.title.value = el.title.value.slice(0, maxTitle);
  updateTitleCount();

  // „Cena dohodou“ je jen pro Bazos – Aukro cenu vyžaduje.
  el.dohodouLabel.hidden = aukro;
  el.dohodou.disabled = aukro;
  if (aukro) {
    el.dohodou.checked = false;
    el.price.disabled = false;
  } else {
    el.price.disabled = el.dohodou.checked;
  }

  el.fill.textContent =
    currentSite === 'vinted'
      ? 'Vyplnit Vinted'
      : currentSite === 'bazos'
        ? 'Vyplnit Bazos'
        : currentSite === 'aukro'
          ? 'Vyplnit Aukro'
          : 'Vyplnit formulář';
}

function showSiteDetectionError() {
  el.siteHint.classList.add('is-error');
  el.siteHint.hidden = false;
  el.siteHint.textContent =
    'Web se nepodařilo zjistit. Obnov kartu a znovu načti rozšíření (chrome://extensions) – pak otevři stránku s formulářem.';
}

async function detectSite() {
  const tab = await activeTab();
  if (!tab?.id) return null;

  // Content script se vkládá při document_idle – po refreshi karty může chvíli trvat.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const pong = await sendToTab(tab.id, { type: 'ping' });
      if (pong?.site === 'bazos' || pong?.site === 'vinted' || pong?.site === 'aukro') return pong.site;
      console.warn('[BazarAsistent] ping vrátil neznámý web:', pong);
      return null;
    } catch (err) {
      if (attempt === 2) {
        console.warn('[BazarAsistent] content script na kartě neodpovídá:', tab.url, err);
      }
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 250));
  }

  return null;
}

async function refreshSite() {
  if (generating || filling) return;
  const site = await detectSite();
  if (site) {
    applySiteUI(site);
    return;
  }
  applySiteUI(null);
  showSiteDetectionError();
}

function wireSiteDetection() {
  window.addEventListener('focus', () => refreshSite().catch(() => {}));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshSite().catch(() => {});
  });
  chrome.tabs?.onActivated?.addListener(() => refreshSite().catch(() => {}));
  // Po refreshi karty (např. po znovunačtení rozšíření) se web zjistí znovu.
  chrome.tabs?.onUpdated?.addListener((_tabId, changeInfo) => {
    if (changeInfo.status === 'complete' || changeInfo.url) refreshSite().catch(() => {});
  });
}

// ---------------------------------------------------------------- tabs

function wireTabs() {
  const show = (which) => {
    const listing = which === 'listing';
    el.tabListing.classList.toggle('is-active', listing);
    el.tabSettings.classList.toggle('is-active', !listing);
    el.tabListing.setAttribute('aria-selected', String(listing));
    el.tabSettings.setAttribute('aria-selected', String(!listing));
    el.panelListing.hidden = !listing;
    el.panelSettings.hidden = listing;
  };
  el.tabListing.addEventListener('click', () => show('listing'));
  el.tabSettings.addEventListener('click', () => show('settings'));
}

// ---------------------------------------------------------------- photos

function currentPhotosMax() {
  return Math.min(10, Math.max(1, Number(el.photosMax.value) || DEFAULT_SETTINGS.photosMax));
}

function wirePhotos() {
  el.drop.addEventListener('click', () => el.fileInput.click());
  el.drop.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      el.fileInput.click();
    }
  });

  el.fileInput.addEventListener('change', () => {
    addFiles([...el.fileInput.files]);
    el.fileInput.value = '';
  });

  el.drop.addEventListener('dragover', (event) => {
    event.preventDefault();
    el.drop.classList.add('is-over');
  });
  el.drop.addEventListener('dragleave', () => el.drop.classList.remove('is-over'));
  el.drop.addEventListener('drop', (event) => {
    event.preventDefault();
    el.drop.classList.remove('is-over');
    const files = [...(event.dataTransfer?.files || [])].filter((file) => file.type.startsWith('image/'));
    addFiles(files);
  });
}

async function addFiles(files) {
  if (!files.length) return;
  const max = currentPhotosMax();
  const free = max - photos.length;

  if (free <= 0) {
    setStatus(`Můžeš mít nejvýš ${max} fotek. Nějakou nejdřív odeber.`, 'error');
    return;
  }

  const batch = files.slice(0, free);
  if (files.length > free) {
    setStatus(`Přidávám jen ${free} fotek, víc se do inzerátu nevejde.`, 'error');
  } else {
    setStatus('Zpracovávám fotky…');
  }

  const errors = [];
  for (const file of batch) {
    try {
      const dataUrl = await fileToDataUrl(file);
      photos.push({ id: Date.now() + Math.random(), name: file.name, size: file.size, dataUrl });
    } catch (err) {
      errors.push(err.message);
    }
  }

  renderThumbs();
  updateGenerateState();

  if (errors.length) setStatus(errors[0], 'error');
  else setStatus(photos.length ? `${photos.length} / ${max} fotek` : '');
}

function renderThumbs() {
  el.thumbs.replaceChildren(
    ...photos.map((photo) => {
      const wrap = document.createElement('div');
      wrap.className = 'thumb';
      wrap.title = `${photo.name} (${formatBytes(photo.size)})`;

      const img = document.createElement('img');
      img.src = photo.dataUrl;
      img.alt = photo.name;

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = 'Odebrat fotku';
      remove.setAttribute('aria-label', `Odebrat fotku ${photo.name}`);
      remove.addEventListener('click', () => {
        photos = photos.filter((item) => item.id !== photo.id);
        renderThumbs();
        updateGenerateState();
        setStatus(photos.length ? `${photos.length} / ${currentPhotosMax()} fotek` : '');
      });

      wrap.append(img, remove);
      return wrap;
    }),
  );
}

// ---------------------------------------------------------------- generate

function updateGenerateState() {
  el.generate.disabled = generating || photos.length === 0;
  el.generate.textContent = generating ? 'Generuji…' : 'Vygenerovat inzerát';
}

function wireListing() {
  el.generate.addEventListener('click', runGenerate);
  el.reset.addEventListener('click', resetListing);
  el.title.addEventListener('input', updateTitleCount);
  el.section.addEventListener('change', () => populateCategoryOptions(el.section.value));

  el.dohodou.addEventListener('change', () => {
    el.price.disabled = el.dohodou.checked;
    if (el.dohodou.checked) el.price.value = '';
  });

  el.fill.addEventListener('click', runFill);
}

async function runGenerate() {
  if (generating || !photos.length) return;
  generating = true;
  updateGenerateState();
  el.preview.hidden = true;
  el.report.hidden = true;
  setStatus('DeepSeek se dívá na fotky…');

  try {
    const site = await detectSite();
    if (site) applySiteUI(site);

    const response = await chrome.runtime.sendMessage({
      type: 'generate',
      photos: photos.map((photo) => photo.dataUrl),
      note: el.note.value,
      site: currentSite || 'bazos',
    });

    if (!response?.ok) {
      const message = response?.error?.message || 'Generování se nepovedlo.';
      if (response?.error?.code === 'missing_key') {
        setStatus(`${message} Otevři záložku Nastavení.`, 'error');
        el.tabSettings.click();
      } else {
        setStatus(message, 'error');
      }
      return;
    }

    showPreview(response.listing);
    setStatus('Hotovo. Zkontroluj text a vyplň formulář.', 'ok');
  } catch (err) {
    setStatus(err?.message || 'Generování se nepovedlo.', 'error');
  } finally {
    generating = false;
    updateGenerateState();
  }
}

function showPreview(listing) {
  el.preview.hidden = false;
  el.report.hidden = true;

  const aukro = currentSite === 'aukro';

  el.title.value = listing.title || '';
  el.desc.value = listing.description || '';
  el.price.value = listing.price ?? '';
  // Aukro cenu vyžaduje – „cena dohodou“ se u něj nepoužívá.
  el.dohodou.checked = aukro ? false : listing.price == null;
  el.price.disabled = aukro ? false : el.dohodou.checked;
  const section = !aukro && listing.sectionLabel ? findSection(listing.sectionLabel) : null;
  const category = section && listing.categoryLabel ? findCategory(section, listing.categoryLabel) : null;

  el.section.value = section || '';
  populateCategoryOptions(section || '');
  el.category.value = category || '';
  updateTitleCount();

  const priceParts = [];
  if (listing.priceRange && listing.priceRange.length === 2) {
    priceParts.push(`Odhad: ${listing.priceRange[0]}–${listing.priceRange[1]} Kč`);
  }
  if (listing.priceNote) priceParts.push(listing.priceNote);
  el.priceInfo.textContent = priceParts.join(' · ');

  renderNotices(el.uncertain, 'Model si není jistý:', listing.uncertain, (item) =>
    item.why ? `${item.field} – ${item.why}` : item.field,
  );
  renderNotices(el.warnings, 'Na co dát pozor:', listing.warnings, (item) => item);

  el.preview.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderNotices(node, heading, items, format) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  if (!list.length) {
    node.hidden = true;
    node.replaceChildren();
    return;
  }

  const title = document.createElement('strong');
  title.textContent = heading;

  const ul = document.createElement('ul');
  for (const item of list) {
    const li = document.createElement('li');
    li.textContent = format(item);
    ul.append(li);
  }

  node.replaceChildren(title, ul);
  node.hidden = false;
}

function updateTitleCount() {
  const max = titleLimit(currentSite);
  el.titleCount.textContent = `${el.title.value.length}/${max}`;
}

// ---------------------------------------------------------------- reset

function resetListing() {
  if (generating || filling) return;

  photos = [];
  renderThumbs();

  el.note.value = '';
  el.preview.hidden = true;
  el.report.hidden = true;

  el.title.value = '';
  el.desc.value = '';
  el.price.value = '';
  el.dohodou.checked = false;
  const aukro = currentSite === 'aukro';
  el.dohodou.disabled = aukro;
  el.dohodouLabel.hidden = aukro;
  el.price.disabled = false;
  el.priceInfo.textContent = '';
  populateSectionOptions();
  el.autoSection.checked = true;
  el.attachPhotos.checked = true;

  el.uncertain.hidden = true;
  el.uncertain.replaceChildren();
  el.warnings.hidden = true;
  el.warnings.replaceChildren();

  updateTitleCount();
  updateGenerateState();
  el.fill.disabled = false;
  setStatus('Připraveno na další inzerát.');

  el.drop.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.drop.focus?.();
}

// ---------------------------------------------------------------- fill

function buildPayload() {
  const site = currentSite || 'bazos';
  const vinted = site === 'vinted';
  const aukro = site === 'aukro';
  const priceDohodou = aukro ? false : el.dohodou.checked;
  const listing = {
    title: el.title.value.trim(),
    description: el.desc.value.trim(),
    price: priceDohodou ? null : Number(el.price.value) || null,
    priceDohodou,
    site,
  };

  if (!vinted && !aukro) {
    listing.sectionLabel = el.section.value.trim();
    listing.categoryLabel = el.category.value.trim();
  }

  if (!listing.title || !listing.description) {
    throw new Error('Titulek i popis musí být vyplněné.');
  }

  if (aukro && !listing.price) {
    throw new Error('Aukro vyžaduje cenu.');
  }

  return {
    listing,
    profile: {
      name: el.name.value.trim(),
      phone: el.phone.value.trim(),
      psc: el.psc.value.trim(),
      listingPassword: el.usePassword.checked ? el.password.value : '',
    },
    options: {
      autoSection: vinted || aukro ? false : el.autoSection.checked,
      skipSection: false,
    },
  };
}

async function activeTab() {
  // V side panelu je správná karta ta v okně, ke kterému panel patří.
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function sendToTab(tabId, message) {
  return chrome.tabs.sendMessage(tabId, message);
}

async function waitForContent(tabId, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const pong = await sendToTab(tabId, { type: 'ping' });
      if (pong?.ready) return true;
    } catch {
      // content script ještě není vložený – čekáme dál
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return false;
}

function mergeReports(a, b) {
  return {
    filled: [...(a?.filled || []), ...(b?.filled || [])],
    warnings: [...(a?.warnings || []), ...(b?.warnings || [])],
    skipped: [...(a?.skipped || []), ...(b?.skipped || [])],
    availableCategories: b?.availableCategories?.length
      ? b.availableCategories
      : a?.availableCategories || [],
  };
}

/** Nahradí nabídku kategorií skutečnými položkami z formuláře. */
function applyAvailableCategories(available) {
  if (currentSite === 'vinted' || currentSite === 'aukro') return;
  if (!Array.isArray(available) || !available.length) return;
  const previous = el.category.value;
  fillSelect(el.category, available, '— vyber kategorii z Bazosu —');
  el.category.disabled = false;
  if (available.includes(previous)) el.category.value = previous;
}

async function runFill() {
  let payload;
  try {
    const site = await detectSite();
    if (site) applySiteUI(site);
    payload = buildPayload();
  } catch (err) {
    setStatus(err.message, 'error');
    return;
  }

  el.fill.disabled = true;
  filling = true;
  setStatus('Vyplňuji formulář…');
  el.report.hidden = true;

  try {
    const tab = await activeTab();
    if (!tab?.id) throw new Error('Nenašel jsem aktivní kartu.');

    let response;
    try {
      response = await sendToTab(tab.id, { type: 'fill', payload });
    } catch {
      throw new Error(
        currentSite === 'vinted'
          ? 'Otevři na kartě stránku „Nabídnout předmět“ na Vinted.cz a zkus to znovu.'
          : currentSite === 'bazos'
            ? 'Otevři na kartě stránku „Přidat inzerát“ na Bazos.cz a zkus to znovu.'
            : currentSite === 'aukro'
              ? 'Otevři na kartě stránku „Vystavit nabídku“ na Aukro.cz a zkus to znovu.'
              : 'Otevři na kartě Bazos.cz, Vinted.cz nebo Aukro.cz a zkus to znovu.',
      );
    }

    if (!response?.ok) {
      throw new Error(response?.message || 'Formulář se nepodařilo vyplnit.');
    }

    let report = response.report || { filled: [], warnings: [], skipped: [] };

    if (response.reloadExpected) {
      setStatus('Stránka se obnovuje, pokračuji…');
      const ready = await waitForContent(tab.id);
      if (!ready) {
        throw new Error('Stránka se obnovila na jinou adresu. Zkontroluj, jestli se inzerát omylem neodeslal.');
      }
      const resumed = await sendToTab(tab.id, {
        type: 'fill',
        payload: { ...payload, options: { ...payload.options, skipSection: true } },
      });
      if (resumed?.ok) report = mergeReports(report, resumed.report);
      else report.warnings.push('Nepodařilo se dokončit výběr kategorie po obnovení stránky.');
    }

    applyAvailableCategories(report.availableCategories);

    if (el.attachPhotos.checked && photos.length) {
      setStatus('Přikládám fotky…');
      for (const photo of photos) {
        try {
          const result = await sendToTab(tab.id, {
            type: 'attach-photo',
            dataUrl: photo.dataUrl,
            name: photo.name,
          });
          if (result?.ok) report.filled.push(...(result.report?.filled || []));
          report.warnings.push(...(result.report?.warnings || []));
          if (!result?.ok) report.warnings.push(`${photo.name}: ${result?.message || 'nepodařilo se přiložit'}`);
        } catch {
          report.warnings.push(`${photo.name}: fotku se nepodařilo přiložit. Přetáhni ji ručně.`);
        }
      }
    }

    renderReport(report);
    setStatus('Formulář vyplněn. Zkontroluj ho a odešli ručně.', 'ok');
  } catch (err) {
    setStatus(err?.message || 'Vyplnění se nepovedlo.', 'error');
  } finally {
    el.fill.disabled = false;
    filling = false;
  }
}

function renderReport(report) {
  const filled = report?.filled || [];
  const warnings = report?.warnings || [];

  const parts = [];

  if (filled.length) {
    const heading = document.createElement('strong');
    heading.className = 'ok';
    heading.textContent = 'Vyplněno';
    const ul = document.createElement('ul');
    for (const item of filled) {
      const li = document.createElement('li');
      li.textContent = item;
      ul.append(li);
    }
    parts.push(heading, ul);
  }

  if (warnings.length) {
    const heading = document.createElement('strong');
    heading.className = 'warn';
    heading.textContent = 'Zkontroluj ručně';
    const ul = document.createElement('ul');
    for (const item of warnings) {
      const li = document.createElement('li');
      li.textContent = item;
      ul.append(li);
    }
    parts.push(heading, ul);
  }

  if (!parts.length) {
    const p = document.createElement('p');
    p.textContent = 'Nic se nevyplnilo.';
    parts.push(p);
  }

  el.report.replaceChildren(...parts);
  el.report.hidden = false;
}

// ---------------------------------------------------------------- settings

function wireSettings() {
  el.usePassword.addEventListener('change', () => {
    el.password.disabled = !el.usePassword.checked;
  });

  el.save.addEventListener('click', async () => {
    const psc = el.psc.value.replace(/\s+/g, '');
    if (psc && !/^\d{5}$/.test(psc)) {
      setSaveStatus('PSČ musí mít 5 číslic.', 'error');
      return;
    }

    const photosMax = Math.min(10, Math.max(1, Number(el.photosMax.value) || DEFAULT_SETTINGS.photosMax));
    el.photosMax.value = String(photosMax);

    await saveSettings({
      apiKey: el.apiKey.value.trim(),
      name: el.name.value.trim(),
      phone: el.phone.value.trim(),
      psc,
      photosMax,
      useListingPassword: el.usePassword.checked,
      listingPassword: el.usePassword.checked ? el.password.value : '',
      template: el.template.value,
    });

    applyPhotosLimit(photosMax);
    setSaveStatus('Uloženo.', 'ok');
  });

  el.verify.addEventListener('click', async () => {
    setVerifyStatus('Ověřuji…', '');
    el.verify.disabled = true;
    try {
      const response = await chrome.runtime.sendMessage({ type: 'verify-key', apiKey: el.apiKey.value.trim() });
      if (response?.ok) setVerifyStatus('Klíč funguje.', 'ok');
      else setVerifyStatus(response?.error?.message || 'Klíč nefunguje.', 'error');
    } catch (err) {
      setVerifyStatus(err?.message || 'Ověření se nepovedlo.', 'error');
    } finally {
      el.verify.disabled = false;
    }
  });

  el.clear.addEventListener('click', async () => {
    const confirmed = window.confirm('Opravdu smazat API klíč a všechna uložená data?');
    if (!confirmed) return;
    await clearAllData();
    photos = [];
    renderThumbs();
    applySettingsToForm(DEFAULT_SETTINGS);
    applyPhotosLimit(DEFAULT_SETTINGS.photosMax);
    updateGenerateState();
    el.preview.hidden = true;
    setSaveStatus('Data smazána.', 'ok');
  });
}

function setStatus(text, kind = '') {
  el.status.textContent = text || '';
  el.status.classList.toggle('is-error', kind === 'error');
  el.status.classList.toggle('is-ok', kind === 'ok');
}

function setSaveStatus(text, kind = '') {
  el.saveStatus.textContent = text || '';
  el.saveStatus.classList.toggle('is-error', kind === 'error');
  el.saveStatus.classList.toggle('is-ok', kind === 'ok');
}

function setVerifyStatus(text, kind = '') {
  el.verifyStatus.textContent = text || '';
  el.verifyStatus.classList.toggle('is-error', kind === 'error');
  el.verifyStatus.classList.toggle('is-ok', kind === 'ok');
}

init().catch((err) => {
  console.error('[BazarAsistent] init failed:', err);
  setStatus('Panel se nepodařilo spustit. Zavři ho a otevři znovu.', 'error');
});
