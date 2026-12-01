/**
 * Prompt pro DeepSeek. Model dostane fotky + volitelnou poznámku a musí
 * vrátit striktní JSON. Nic si nesmí vymýšlet – neznámé věci patří do uncertain[].
 */

export const BAZOS_SECTIONS = [
  'Auto',
  'Děti',
  'Dům a zahrada',
  'Elektro',
  'Foto',
  'Hudba',
  'Knihy',
  'Mobily',
  'Motorky',
  'Nábytek',
  'Oblečení',
  'PC',
  'Práce',
  'Reality',
  'Služby',
  'Sport',
  'Stroje',
  'Vstupenky',
  'Zvířata',
  'Ostatní',
];

export const SYSTEM_PROMPT = `Jsi zkušený český prodejce, který připravuje inzeráty na Bazos.cz.

Z fotografií (a případné poznámky od prodejce) vytvoř jeden inzerát. Odpověz POUZE validním JSON objektem, nic před ním ani za ním.

Pravidla:
- Piš česky, spisovně, věcně, bez vulgárností, bez CAPS LOCK, bez zbytečných superlativů a bez vykřičníků.
- title: max 50 znaků. Konkrétní: typ věci + značka + model + klíčový parametr, který je z fotky nebo poznámky jistý. Žádný telefon, e-mail, URL, žádné "!!!", žádné zbožové fráze typu "super nabídka".
- description: 3–6 vět úvodu a potom seznam parametrů, každý na novém řádku začínající "- ". Uveď jen to, co je jisté (stav, rozměry, velikost, materiál, barva, vady). Prostý text, žádné HTML a žádné markdown nadpisy.
- Záruka se NIKDY neuvádí. Ani "záruka neuvedena", ani "bez záruky", ani "zákonná záruka", ani "garance", ani náznak typu "prodávám bez záruky". Téma záruky úplně vynech – v titulku, popisu, klíčových slovech i ve warnings. Nezmiňuj ani reklamace.
- Co z fotografií ani z poznámky nelze spolehlivě určit, NIKDY nevymýšlej. Vynech to z popisu a zapiš do uncertain jako {"field": "...", "why": "..."}.
- condition: jeden z: "nové", "použité - jako nové", "použité - velmi dobrý stav", "použité - dobrý stav", "použité - opotřebené", "na díly".
- price_czk: celé číslo v Kč, reálná cena použité věci na českém bazaru. price_range_czk: [minimum, maximum] seřazené vzestupně. price_note: max jedna věta odůvodnění.
- section_label: přesně jeden název z tohoto seznamu rubrik: ${BAZOS_SECTIONS.join(', ')}.
- category_label: nejvhodnější název kategorie na Bazosu (běžný český název, např. "Mobily a telefony").
- keywords: max 8 krátkých výrazů, podle kterých by to člověk hledal.
- warnings: na co si dát pozor (chybějící údaje, placená rubrika, poškození).
- Pokud na fotkách není žádná prodejná věc, vrať title "Nelze rozpoznat" a do warnings napiš, že fotky nejsou vhodné.

Povinné klíče JSON: title, description, section_label, category_label, price_czk, price_range_czk, price_note, condition, keywords, uncertain, warnings.
Používej pouze tyto klíče. Hodnoty, které neznáš, dej null.`;

export function buildUserText({ note = '', photoCount = 0, template = '' } = {}) {
  const lines = [
    `Cíl: inzerát na Bazos.cz (Česká republika), měna Kč.`,
    `Počet přiložených fotek: ${photoCount}.`,
  ];

  if (note && note.trim()) {
    lines.push('', 'Poznámka od prodejce (považuj ji za pravdivou, ale nepřidávej z ní nic, co v ní není):', note.trim());
  } else {
    lines.push('', 'Prodejce nedodal žádnou poznámku. Vycházej pouze z fotek a nejisté údaje zapiš do uncertain.');
  }

  if (template && template.trim()) {
    lines.push('', 'Požadovaný styl popisu (dodrž ho, ale nepřidávej nesmysly):', template.trim());
  }

  lines.push('', 'Vrať jen JSON podle zadání.');
  return lines.join('\n');
}

export function buildRequestBody({ photos = [], note = '', template = '', model = 'deepseek-flash' } = {}) {
  const content = [{ type: 'text', text: buildUserText({ note, photoCount: photos.length, template }) }];
  for (const url of photos) {
    content.push({ type: 'image_url', image_url: { url, detail: 'original' } });
  }

  return {
    model,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content },
    ],
    thinking: { type: 'disabled' },
    response_format: { type: 'json_object' },
    temperature: 0.3,
    max_tokens: 1500,
  };
}
