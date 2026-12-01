/**
 * Rychlý smoke test čistých funkcí (bez prohlížeče).
 * Spuštění: node test/smoke.mjs
 */

import { normalizeListing } from '../lib/deepseek.js';
import { buildRequestBody, BAZOS_SECTIONS } from '../lib/prompt.js';
import { findSection, findCategory, BAZOS_CATEGORIES } from '../lib/categories.js';

let failed = 0;

function check(name, condition) {
  if (condition) {
    console.log(`ok   ${name}`);
  } else {
    failed += 1;
    console.error(`FAIL ${name}`);
  }
}

// --- normalizeListing ---
const listing = normalizeListing({
  title: '  iPhone 13 128 GB  ' + 'x'.repeat(80),
  description: 'Popis.\n- stav: dobrý',
  section_label: 'Elektro',
  category_label: 'Mobily a telefony',
  price_czk: '1200',
  price_range_czk: [1500, 900],
  price_note: 'Podle stavu.',
  condition: 'použité - dobrý stav',
  keywords: ['iphone', '13', '', 'x'.repeat(100)],
  uncertain: ['velikost', { field: 'baterie', why: 'není vidět' }, {}],
  warnings: ['chybí info o baterii'],
  unknown_key: 'ignorovat',
});

check('titulek zkrácen na 50 znaků', listing.title.length === 50);
check('titulek bez okolních mezer', !listing.title.startsWith(' '));
check('cena převedena na číslo', listing.price === 1200);
check('rozpětí seřazeno', JSON.stringify(listing.priceRange) === '[900,1500]');
check('neznámý klíč zahozen', !('unknown_key' in listing));
check('uncertain má 2 položky', listing.uncertain.length === 2);
check('uncertain string → field', listing.uncertain[0].field === 'velikost');
check('prázdný keyword odfiltrován', listing.keywords.length === 3 && listing.keywords.every(Boolean));
check('keyword zkrácen na 80 znaků', listing.keywords[2].length === 80);
check('popis doplní rozsah prodeje', listing.description.includes('Součástí prodeje jsou věci zachycené na fotkách.'));
check(
  'popis produktu obsahuje upozornění na parametry',
  listing.description.includes('* parametry nemusí být přesné a je dobré si ověřit u výrobce'),
);

const scopeOnce = normalizeListing({
  title: 'Věc',
  description: 'Popis.\nSoučástí prodeje jsou věci zachycené na fotkách.',
});
check(
  'existující rozsah prodeje se nezdvojí',
  (scopeOnce.description.match(/Součástí prodeje jsou věci zachycené na fotkách\./g) || []).length === 1,
);

const disclaimerOnce = normalizeListing({
  title: 'Žárovka',
  description: 'Prodám žárovku.\n\n* parametry nemusí být přesné a je dobré si ověřit u výrobce',
  section_label: 'Elektro',
});
check(
  'upozornění na parametry se nezdvojí',
  (disclaimerOnce.description.match(/parametry nemusí být přesné/gi) || []).length === 1,
);

const reality = normalizeListing({
  title: 'Byt 2+kk',
  description: 'Prodám byt.\n\n* parametry nemusí být přesné a je dobré si ověřit u výrobce',
  section_label: 'Reality',
});
check('reality bez upozornění na parametry', !/parametry nemusí být přesné/i.test(reality.description));

const coerce = normalizeListing({ title: 'T', description: 'D', price_czk: -5, price_range_czk: [0, 0], uncertain: null });
check('neplatná cena → null', coerce.price === null);
check('neplatné rozpětí → null', coerce.priceRange === null);
check('uncertain null → []', Array.isArray(coerce.uncertain) && coerce.uncertain.length === 0);

let threw = false;
try {
  normalizeListing({ title: '', description: '' });
} catch {
  threw = true;
}
check('prázdný titulek vyhodí chybu', threw);

// --- záruka se nesmí nikde objevit ---
const noWarranty = normalizeListing({
  title: 'iPhone 13 – bez záruky',
  description: 'Prodám iPhone 13.\n- stav: dobrý\n- baterie 88 %, záruka neuvedena.\nZáruka neuvedena.',
  condition: 'použité - dobrý stav',
  keywords: ['iphone', 'záruka', 'garance'],
  warnings: ['Záruka neuvedena', 'Chybí info o baterii'],
});

check('titulek bez zmínky o záruce', noWarranty.title === 'iPhone 13');
check('popis neobsahuje záruku', !/záruk|garanc|reklamac/i.test(noWarranty.description));
check('popis zachová ostatní řádky', noWarranty.description.includes('Prodám iPhone 13.'));
check('věta o záruce odstraněna i uvnitř řádku', noWarranty.description.includes('baterie 88 %'));
check('podmínka zůstala beze změny', noWarranty.condition === 'použité - dobrý stav');
check('klíčová slova bez záruky', noWarranty.keywords.length === 1 && noWarranty.keywords[0] === 'iphone');
check('varování bez záruky', noWarranty.warnings.length === 1 && noWarranty.warnings[0].includes('baterii'));

let warrantyOnlyThrew = false;
try {
  normalizeListing({ title: 'Věc', description: 'Záruka neuvedena.' });
} catch {
  warrantyOnlyThrew = true;
}
check('popis složený jen ze záruky vyhodí chybu', warrantyOnlyThrew);

// --- rubriky a kategorie proti reálnému seznamu ---
check('rubrika se najde i bez diakritiky', findSection('elektro') === 'Elektro');
check('kategorie bez diakritiky se najde', findCategory('Auto', 'prislusenstvi') === 'Příslušenství');
check('každá rubrika má kategorie', Object.values(BAZOS_CATEGORIES).every((list) => list.length > 0));

const catOk = normalizeListing({
  title: 'Diagnostika OBD',
  description: 'Popis.',
  section_label: 'Auto',
  category_label: 'Příslušenství',
});
check('platná kategorie zůstane', catOk.categoryLabel === 'Příslušenství');
check('platná kategorie bez varování', !catOk.warnings.some((w) => w.includes('Kategorie')));

const catBad = normalizeListing({
  title: 'Diagnostika OBD',
  description: 'Popis.',
  section_label: 'Auto',
  category_label: 'Diagnostika',
});
check('vymyšlená kategorie → null', catBad.categoryLabel === null);
check('vymyšlená kategorie → varování', catBad.warnings.some((w) => w.includes('Diagnostika') && w.includes('není')));

const sectionBad = normalizeListing({
  title: 'Věc',
  description: 'Popis.',
  section_label: 'Auto-moto',
  category_label: 'Příslušenství',
});
check('neznámá rubrika → null', sectionBad.sectionLabel === null);
check('neznámá rubrika → varování', sectionBad.warnings.some((w) => w.includes('neexistuje')));

const catElsewhere = normalizeListing({
  title: 'Televize',
  description: 'Popis.',
  section_label: 'Elektro',
  category_label: 'Příslušenství',
});
check('kategorie z jiné rubriky se nepřijme', catElsewhere.categoryLabel === null);

// --- buildRequestBody ---
const photos = ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB'];
const body = buildRequestBody({ photos, note: 'Nová, nepoužitá', template: '' });
const content = body.messages[1].content;

check('model je deepseek-flash', body.model === 'deepseek-flash');
check('thinking vypnuto', body.thinking?.type === 'disabled');
check('vynucený JSON', body.response_format?.type === 'json_object');
check('1 textový blok', content.filter((part) => part.type === 'text').length === 1);
check('2 obrázkové bloky', content.filter((part) => part.type === 'image_url').length === 2);
check('poznámka v textu', content[0].text.includes('Nová, nepoužitá'));
check('počet fotek v textu', content[0].text.includes('Počet přiložených fotek: 2'));
check('všechny rubriky v system promptu', BAZOS_SECTIONS.every((name) => body.messages[0].content.includes(name)));
check('prompt obsahuje seznam kategorií', body.messages[0].content.includes('Platné kategorie podle rubrik'));
check('prompt obsahuje konkrétní kategorii', body.messages[0].content.includes('Příslušenství'));
check(
  'prompt zakazuje meta-věty o fotkách',
  body.messages[0].content.includes('Nepiš věty o fotkách') &&
    body.messages[0].content.includes('Součástí je žárovka i originální krabička'),
);
check(
  'prompt vyžaduje rozsah prodeje',
  body.messages[0].content.includes('Součástí prodeje jsou věci zachycené na fotkách'),
);
check(
  'prompt povoluje popis stavu a vad',
  body.messages[0].content.includes('viditelné vady') && body.messages[0].content.includes('oděrky'),
);
check(
  'prompt vyžaduje konkrétní popis stavu',
  body.messages[0].content.includes('běžné známky používání') && body.messages[0].content.includes('bez škrábanců'),
);
check(
  'prompt vyžaduje upozornění na parametry',
  body.messages[0].content.includes('* parametry nemusí být přesné a je dobré si ověřit u výrobce'),
);

// --- Vinted ---
const vintedBody = buildRequestBody({ photos, note: 'Nová', site: 'vinted' });
const vintedSystem = vintedBody.messages[0].content;

check('vinted prompt míří na Vinted', vintedSystem.includes('Vinted.cz'));
check('vinted prompt má limit 80 znaků', vintedSystem.includes('max 80 znaků'));
check('vinted prompt neobsahuje seznam kategorií', !vintedSystem.includes('Platné kategorie podle rubrik'));
check('vinted prompt zakazuje záruku', /Záruka se NIKDY neuvádí/.test(vintedSystem));
check(
  'vinted prompt zakazuje meta-věty o fotkách',
  vintedSystem.includes('Nepiš věty o fotkách') &&
    vintedSystem.includes('Součástí je žárovka i originální krabička'),
);
check(
  'vinted prompt vyžaduje rozsah prodeje',
  vintedSystem.includes('Součástí prodeje jsou věci zachycené na fotkách'),
);
check(
  'vinted prompt povoluje popis stavu a vad',
  vintedSystem.includes('viditelné vady') && vintedSystem.includes('oděrky'),
);
check(
  'vinted prompt vyžaduje konkrétní popis stavu',
  vintedSystem.includes('běžné známky používání') && vintedSystem.includes('bez škrábanců'),
);
check(
  'vinted prompt vyžaduje upozornění na parametry',
  vintedSystem.includes('* parametry nemusí být přesné a je dobré si ověřit u výrobce'),
);
check('vinted user text míří na Vinted', vintedBody.messages[1].content[0].text.includes('Vinted.cz'));

const vintedListing = normalizeListing(
  {
    title: 'V'.repeat(100),
    description: 'Prodám bundu.\nZáruka neuvedena.\nNosím ji jen párkrát.',
    section_label: 'Děti',
    category_label: 'Hračky',
    price_czk: 300,
    warnings: ['Záruka neuvedena', 'Chybí velikost'],
  },
  { site: 'vinted' },
);

check('vinted titulek zkrácen na 80 znaků', vintedListing.title.length === 80);
check('vinted rubrika je null', vintedListing.sectionLabel === null);
check('vinted kategorie je null', vintedListing.categoryLabel === null);
check('vinted bez varování o kategorii', !vintedListing.warnings.some((w) => /kategor|rubrik/i.test(w)));
check('vinted popis bez záruky', !/záruk|garanc|reklamac/i.test(vintedListing.description));
check('vinted popis zachová ostatní věty', vintedListing.description.includes('Prodám bundu.'));
check(
  'vinted popis obsahuje upozornění na parametry',
  vintedListing.description.includes('* parametry nemusí být přesné a je dobré si ověřit u výrobce'),
);

// --- Aukro ---
const aukroBody = buildRequestBody({ photos, note: 'Nová', site: 'aukro' });
const aukroSystem = aukroBody.messages[0].content;

check('aukro prompt míří na Aukro', aukroSystem.includes('Aukro.cz'));
check('aukro prompt má limit 70 znaků', aukroSystem.includes('max 70 znaků'));
check('aukro prompt neobsahuje seznam kategorií', !aukroSystem.includes('Platné kategorie podle rubrik'));
check('aukro user text míří na Aukro', aukroBody.messages[1].content[0].text.includes('Aukro.cz'));

const aukroListing = normalizeListing(
  {
    title: 'A'.repeat(100),
    description: 'Prodám věc.\n- stav: dobrý',
    section_label: 'Elektro',
    category_label: 'Mobily a telefony',
    price_czk: 500,
    warnings: ['Chybí popis'],
  },
  { site: 'aukro' },
);

check('aukro titulek zkrácen na 70 znaků', aukroListing.title.length === 70);
check('aukro rubrika je null', aukroListing.sectionLabel === null);
check('aukro kategorie je null', aukroListing.categoryLabel === null);
check('aukro bez varování o kategorii', !aukroListing.warnings.some((w) => /kategor|rubrik/i.test(w)));
check(
  'aukro popis obsahuje upozornění na parametry',
  aukroListing.description.includes('* parametry nemusí být přesné a je dobré si ověřit u výrobce'),
);

if (failed) {
  console.error(`\n${failed} testů selhalo.`);
  process.exit(1);
}
console.log('\nVšechny smoke testy prošly.');
