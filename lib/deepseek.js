/**
 * Tenký wrapper nad DeepSeek Chat Completions API.
 * - OpenAI-kompatibilní formát, model deepseek-flash (umí vision).
 * - Timeout 60 s, jeden retry na 429/5xx.
 * - Odpověď musí být JSON (response_format json_object).
 */

import { buildRequestBody } from './prompt.js';
import { findSection, findCategory } from './categories.js';
import { titleLimit } from './sites.js';

export const API_URL = 'https://api.deepseek.com/chat/completions';
export const MODEL = 'deepseek-flash';

const TIMEOUT_MS = 60_000;
const RETRY_DELAY_MS = 1200;

export class DeepSeekError extends Error {
  constructor(message, { code = 'api_error', status = 0, retryable = false } = {}) {
    super(message);
    this.name = 'DeepSeekError';
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

function describeHttpError(status, payload) {
  const apiMessage = payload?.error?.message || payload?.message || '';
  if (status === 401) return new DeepSeekError('Neplatný API klíč. Zkontroluj ho v nastavení.', { code: 'unauthorized', status });
  if (status === 402) return new DeepSeekError('Na DeepSeek účtu není kredit. Dobij ho a zkus znovu.', { code: 'payment_required', status });
  if (status === 429) return new DeepSeekError('DeepSeek hlásí příliš mnoho požadavků. Zkus to za chvíli.', { code: 'rate_limited', status, retryable: true });
  if (status >= 500) return new DeepSeekError('DeepSeek je teď nedostupný. Zkus to znovu.', { code: 'upstream', status, retryable: true });
  return new DeepSeekError(apiMessage || `DeepSeek vrátil chybu ${status}.`, { code: 'api_error', status });
}

async function requestOnce(apiKey, body, externalSignal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timeout')), TIMEOUT_MS);
  const forwardAbort = () => controller.abort(new Error('cancelled'));
  externalSignal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const raw = await response.text();
    let payload = null;
    if (raw) {
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = null;
      }
    }

    if (!response.ok) throw describeHttpError(response.status, payload);
    if (!payload) throw new DeepSeekError('DeepSeek vrátil nečitelnou odpověď.', { code: 'bad_response' });
    return payload;
  } catch (err) {
    if (err instanceof DeepSeekError) throw err;
    if (err?.name === 'AbortError') {
      const timedOut = controller.signal.reason?.message === 'timeout';
      throw new DeepSeekError(
        timedOut ? 'DeepSeek neodpověděl do 60 sekund. Zkus to znovu.' : 'Požadavek byl zrušen.',
        { code: timedOut ? 'timeout' : 'cancelled', retryable: timedOut },
      );
    }
    throw new DeepSeekError('Nepodařilo se spojit s DeepSeek. Zkontroluj připojení k internetu.', { code: 'network' });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', forwardAbort);
  }
}

export async function callChat({ apiKey, body, signal }) {
  if (!apiKey) throw new DeepSeekError('Chybí API klíč. Nastav ho v záložce Nastavení.', { code: 'missing_key' });

  try {
    return await requestOnce(apiKey, body, signal);
  } catch (err) {
    if (!(err instanceof DeepSeekError) || !err.retryable) throw err;
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return requestOnce(apiKey, body, signal);
  }
}

export function extractJson(payload) {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    const reason = payload?.choices?.[0]?.finish_reason;
    throw new DeepSeekError(
      reason === 'length'
        ? 'Odpověď byla příliš dlouhá a nedokončila se. Zkus to znovu.'
        : 'Model nevrátil text. Zkus to znovu.',
      { code: 'empty_response' },
    );
  }

  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  try {
    return JSON.parse(cleaned);
  } catch {
    throw new DeepSeekError('Model nevrátil platný JSON. Zkus to znovu.', { code: 'invalid_json' });
  }
}

function asText(value, maxLength = 0) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/\s+/g, ' ').trim();
  return maxLength > 0 ? text.slice(0, maxLength) : text;
}

// Téma záruky se v inzerátu nesmí objevit vůbec – ani jako "záruka neuvedena".
const WARRANTY_RE = /záruk|záru[čc]|garanc|garantuj|reklamac/i;

// Rozsah prodeje musí být v popisu vždy, aby bylo jasné, co kupující dostane.
const SALE_SCOPE_SENTENCE = 'Součástí prodeje jsou věci zachycené na fotkách.';
const SALE_SCOPE_RE = /součástí prodeje[^.\n]*(fotk|fotograf|zachycen|vyobrazen)|(vše|všechno)[^.\n]*na fotk/i;

// U produktů má v popisu vždy zaznít upozornění na technické parametry.
const PRODUCT_DISCLAIMER = '* parametry nemusí být přesné a je dobré si ověřit u výrobce';
const PRODUCT_DISCLAIMER_RE = /parametry nemusí být přesné a je dobré si ověřit u výrobce/i;
const PRODUCT_DISCLAIMER_STRIP_RE = /\*?\s*parametry nemusí být přesné a je dobré si ověřit u výrobce\.?/gi;
const NON_PRODUCT_SECTIONS = new Set(['Práce', 'Reality', 'Služby', 'Vstupenky', 'Zvířata']);

/** Odstraní segmenty o záruce podle čárek a konců vět, zbytek zachová. */
function removeWarrantyClauses(line) {
  const parts = String(line || '').split(/([,;.!?]\s*)/);
  let out = '';

  for (let index = 0; index < parts.length; index += 2) {
    const segment = parts[index] || '';
    const delimiter = parts[index + 1] || '';
    if (!WARRANTY_RE.test(segment)) out += segment + delimiter;
  }

  return out
    .replace(/^[\s,;.!?]+/, '')
    .replace(/[\s,;]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Odstraní věty a řádky o záruce; prázdné řádky navíc srovná. */
function stripWarranty(text) {
  const lines = String(text || '').split(/\r?\n/);
  const kept = [];

  for (const line of lines) {
    if (!WARRANTY_RE.test(line)) {
      kept.push(line);
      continue;
    }
    const cleaned = removeWarrantyClauses(line);
    if (cleaned) kept.push(cleaned);
  }

  return kept
    .join('\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function withoutWarranty(items) {
  return items.filter((item) => !WARRANTY_RE.test(String(item || '')));
}

/** Pro jednořádkové texty (titulek): odstraní jen část o záruce, zbytek zachová. */
function stripWarrantyInline(text) {
  const raw = String(text || '');
  const parts = raw.split(/\s*[|–—•·]\s*|\s*,\s*|\s+-\s+/).filter(Boolean);
  const kept = parts.filter((part) => !WARRANTY_RE.test(part));
  const joined = kept.join(' ').trim();
  if (joined) return joined;

  return raw
    .replace(/\b(bez\s+)?(záruk\w*|záru[čc]n\w*|garanc\w*|garantuj\w*|reklamac\w*)\b/gi, '')
    .replace(/\bbez\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanLabel(value, maxLength) {
  const text = asNullableText(value, maxLength);
  if (!text) return null;
  return WARRANTY_RE.test(text) ? stripWarrantyInline(text) || null : text;
}

function asNullableText(value, maxLength = 0) {
  const text = asText(value, maxLength);
  return text || null;
}

function asPrice(value) {
  const number = typeof value === 'string' ? Number(value.replace(/[^\d.-]/g, '')) : value;
  return Number.isInteger(number) && number > 0 ? number : null;
}

function asPriceRange(value) {
  if (!Array.isArray(value) || value.length < 2) return null;
  const numbers = value.map(asPrice).filter((n) => n !== null);
  if (numbers.length < 2) return null;
  return numbers.slice(0, 2).sort((a, b) => a - b);
}

function asTextArray(value, maxItems = 8) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => asText(item, 80))
    .filter(Boolean)
    .slice(0, maxItems);
}

function asUncertain(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === 'string') return { field: asText(item, 60), why: '' };
      return { field: asText(item?.field, 60), why: asText(item?.why, 160) };
    })
    .filter((item) => item.field)
    .slice(0, 12);
}

/** Převede odpověď modelu na bezpečný objekt pro UI. */
export function normalizeListing(raw, { site = 'bazos' } = {}) {
  if (!raw || typeof raw !== 'object') {
    throw new DeepSeekError('Model nevrátil očekávaná data.', { code: 'invalid_shape' });
  }

  const isVinted = site === 'vinted';
  const isAukro = site === 'aukro';
  const title = stripWarrantyInline(asText(raw.title)).slice(0, titleLimit(site));
  const description = stripWarranty(typeof raw.description === 'string' ? raw.description : '');

  if (!title || !description) {
    throw new DeepSeekError('Model nevrátil titulek nebo popis. Zkus to znovu.', { code: 'invalid_shape' });
  }

  // Pojistka: rozsah prodeje musí v popisu vždy zaznít.
  let descriptionWithScope = SALE_SCOPE_RE.test(description)
    ? description
    : `${description}\n\n${SALE_SCOPE_SENTENCE}`;

  const warnings = withoutWarranty(asTextArray(raw.warnings, 8));
  let sectionLabel = null;
  let categoryLabel = null;

  // Rubriky a kategorie řeší jen Bazos; Vinted i Aukro je vybírají ručně.
  if (!isVinted && !isAukro) {
    const rawSection = asNullableText(raw.section_label, 60);
    sectionLabel = rawSection ? findSection(rawSection) : null;

    const rawCategory = asNullableText(raw.category_label, 120);
    categoryLabel = sectionLabel && rawCategory ? findCategory(sectionLabel, rawCategory) : null;

    if (rawSection && !sectionLabel) {
      warnings.push(`Rubrika „${rawSection}“ na Bazosu neexistuje – vyber ji z nabídky.`);
    }
    if (rawCategory && sectionLabel && !categoryLabel) {
      warnings.push(`Kategorie „${rawCategory}“ v rubrice ${sectionLabel} na Bazosu není – vyber ji z nabídky.`);
    }
    if (rawCategory && !sectionLabel) {
      warnings.push('Rubriku i kategorii vyber z nabídky – model je netrefil.');
    }
  }

  // U produktů upozornění přidej, u služeb/realit/vstupenek/zvířat ho naopak odstraň.
  const isProduct = isVinted || isAukro || !sectionLabel || !NON_PRODUCT_SECTIONS.has(sectionLabel);
  if (isProduct) {
    if (!PRODUCT_DISCLAIMER_RE.test(descriptionWithScope)) {
      descriptionWithScope = `${descriptionWithScope}\n\n${PRODUCT_DISCLAIMER}`;
    }
  } else {
    descriptionWithScope = descriptionWithScope
      .replace(PRODUCT_DISCLAIMER_STRIP_RE, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  return {
    title,
    description: descriptionWithScope,
    sectionLabel,
    categoryLabel,
    price: asPrice(raw.price_czk),
    priceRange: asPriceRange(raw.price_range_czk),
    priceNote: stripWarranty(asNullableText(raw.price_note, 400)).slice(0, 200) || null,
    condition: cleanLabel(raw.condition, 60),
    keywords: withoutWarranty(asTextArray(raw.keywords)),
    uncertain: asUncertain(raw.uncertain).filter(
      (item) => !WARRANTY_RE.test(`${item.field} ${item.why}`),
    ),
    warnings,
  };
}

export async function writeListing({ apiKey, photos, note, template, site = 'bazos', signal }) {
  if (!Array.isArray(photos) || photos.length === 0) {
    throw new DeepSeekError('Nejdřív přidej aspoň jednu fotku.', { code: 'no_photos' });
  }

  const body = buildRequestBody({ photos, note, template, site });
  const payload = await callChat({ apiKey, body, signal });
  return normalizeListing(extractJson(payload), { site });
}

export async function verifyKey(apiKey) {
  if (!apiKey.trim()) throw new DeepSeekError('Zadej API klíč.', { code: 'missing_key' });
  const body = {
    model: MODEL,
    messages: [{ role: 'user', content: 'Odpověz jediným slovem: OK' }],
    thinking: { type: 'disabled' },
    max_tokens: 8,
  };
  const payload = await callChat({ apiKey, body });
  const text = payload?.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) {
    throw new DeepSeekError('Klíč vypadá platně, ale odpověď přišla prázdná.', { code: 'empty_response' });
  }
  return true;
}
