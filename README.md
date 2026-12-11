# Bazar Asistent – Bazos.cz, Vinted.cz a Aukro.cz

Chrome rozšíření (Manifest V3), které z nahraných fotek vygeneruje český inzerát a **vyplní** formulář na Bazos.cz („Přidat inzerát“), Vinted.cz („Nabídnout předmět“) nebo Aukro.cz („Vystavit nabídku“). Odeslání zůstává na tobě – rozšíření nikdy neklikne na „Odeslat“, „Vystavit“, „Přejít ke kontrole a rekapitulaci“ ani „Uložit návrh“.

Text i rozpoznání fotek dělá jediný model DeepSeek `deepseek-flash` (umí vision). Cena za jeden inzerát je řádově zlomek centu.

## Instalace

1. Otevři `chrome://extensions`.
2. Zapni **Vývojářský režim** (vpravo nahoře).
3. Klikni na **Načíst rozbalené** a vyber složku, kam jsi projekt naklonoval nebo rozbalil.
4. Klikni na ikonu rozšíření – otevře se side panel (Chrome 114+).

Žádný build ani `npm install` není potřeba.

Když panel po přidání Vinted nebo Aukra pořád nabízí jen Bazos: zkontroluj, že je v `chrome://extensions` načtená tato složka, klikni na **Znovu načíst**, zavři a znovu otevři side panel a obnov kartu daného webu. Nový content script se do už otevřené karty nevloží, dokud ji neobnovíš. V **Details → Site access** musí být povolený přístup na `vinted.cz` a `aukro.cz` (nejlépe „On all sites“).

## Nastavení

1. V panelu přejdi na záložku **Nastavení**.
2. Vlož **DeepSeek API klíč** (z `platform.deepseek.com`) a klikni na **Ověřit klíč**.
3. Vyplň jméno, telefon a PSČ – použijí se při každém inzerátu.
4. Volitelně nastav počet fotek (max 10) a šablonu popisu.
5. Klikni na **Uložit nastavení**.

Heslo inzerátu (`heslobazar`) je ve výchozím stavu vypnuté – ukládat heslo do prohlížeče je zbytečné riziko. Jméno, telefon, PSČ a heslo inzerátu se používají jen na Bazosu; Vinted a Aukro je nepotřebují.

## Použití

1. Na Bazos.cz otevři **Přidat inzerát** a dokonči SMS ověření telefonu (bez něj formulář není vidět). Na Vinted se přihlas a otevři **Nabídnout předmět**. Na Aukru se přihlas a otevři **Vystavit nabídku** (`aukro.cz/vystavit/rozsireny`).
2. Otevři side panel rozšíření a přetáhni 1–10 fotek.
3. Volitelně napiš **Upřesnění** (značka, velikost, vady) – co z fotky nepoznáš.
4. Klikni na **Vygenerovat inzerát**.
5. Zkontroluj a uprav titulek, popis, cenu, rubriku a kategorii. Zvýrazněné „nejisté“ údaje model nedomýšlel.
6. Klikni na **Vyplnit Bazos** / **Vyplnit Vinted** / **Vyplnit Aukro**.
7. Zkontroluj formulář a odešli ho ručně.
8. Pro další inzerát klikni na **Vyprázdnit** – smaže fotky, poznámku i náhled a panel je připravený znovu. Nastavení se nemění.

Panel pozná web podle odpovědi content scriptu na kartě. Tlačítko se přejmenuje na **Vyplnit Bazos**, **Vyplnit Vinted** nebo **Vyplnit Aukro** a podle toho se upraví i náhled (limit titulku, skrytí rubriky a kategorie, cena dohodou). Při přepnutí karty se režim znovu zjistí.

## Vinted

Pro Vinted rozšíření podporuje jen `vinted.cz` (česká verze, měna Kč). Pracuje na stránce **Nabídnout předmět** po přihlášení.

**Vyplní se:**
- titulek – max 80 znaků,
- popis – 2–5 souvislých vět, osobnější tón, bez odrážek a nadpisů,
- cena – do pole se vloží jen číslice (`1200`), Vinted si částku sám naformátuje,
- fotky – vloží se přes skrytý `input[type=file]` a událost `change`.

**Zůstává ruční:**
- kategorie (React combobox, pole je `readonly`),
- po výběru kategorie se odkrývají značka, velikost a stav – ty se nevyplňují,
- doprava, balíkové možnosti a další podrobnosti.

Panel na Vinted pole rubriky a kategorie skryje a zobrazí hlášku, že je potřeba vybrat je ručně. Model pro Vinted vrací `section_label` a `category_label` jako `null`, takže se kategorie ani nehádá. Titulek, popis a cena se nastavují nativním setterem a dispatchují `input`/`change`, aby je React převzal. Cena se po vložení přečte zpět; když v poli nejsou číslice, panel tě vyzve k ručnímu zadání.

Stejně jako u Bazosu platí zákaz zmínky o záruce a **nic se neodesílá** – žádné klikání na „Vystavit“ ani „Uložit návrh“, žádné `.submit()`.

## Aukro

Pro Aukro rozšíření podporuje jen `aukro.cz` (česká verze, měna Kč). Pracuje na stránce **Vystavit nabídku** (`aukro.cz/vystavit/rozsireny`) po přihlášení.

**Vyplní se:**
- typ nabídky **„pouze kup teď – nabídka bez přihazování“**,
- titulek – max 70 znaků,
- popis – 3–6 vět úvodu a seznam parametrů v Quill editoru,
- cena – povinná, „cena dohodou“ se u Aukra nepoužívá,
- délka inzerátu **30 dní**,
- **„Automaticky prodlužovat do vyprodání všech položek“**,
- **„Umožnit kupujícímu nabídnout Vám cenu“**,
- doprava **„Zásilkovna přes Aukro“** – otevře se dialog, zaškrtne se Zásilkovna a potvrdí „Hotovo“,
- fotky – stejně jako u Vinted přes `input[type=file]` a událost `change`.

**Zůstává ruční:**
- kategorie – na Aukru se vybírá v dynamickém Angular dialogu „Vybrat kategorii“,
- počet kusů,
- místo prodeje a propagace.

Formulář se pozná podle stabilní kotvy `.c-product-add__fill-form__product-info` a pole titulku, ne podle cenového pole – to se v DOM objeví až po přepnutí na „pouze kup teď“. Kdyby se přesto objevila hláška „formulář nenalezen“, pravděpodobně jsi na jednoduchém vystavení (`/jednoduche-vystaveni`); otevři `aukro.cz/vystavit/rozsireny`. Diagnostiku najdeš v konzoli stránky pod `[BazarAsistent] Aukro`.

Panel na Aukru skryje pole rubriky a kategorie i „cenu dohodou“, vynutí pevnou cenu a zobrazí hlášku, co se vyplní a co je potřeba dokončit ručně. Model pro Aukro vrací `section_label` a `category_label` jako `null`, takže se kategorie ani nehádá. Pokud dialog dopravy nepůjde dokončit, panel tě vyzve k ručnímu výběru Zásilkovny.

Stejně jako u ostatních webů platí zákaz zmínky o záruce a **nic se neodesílá** – adaptér nikdy neklikne na „Přejít ke kontrole a rekapitulaci“ ani nevolá `.submit()`.

## Jak to funguje

- Fotky se v panelu zmenší na max. 1280 px, převedou na JPEG a odešlou do DeepSeek API jako base64.
- Model vrátí striktní JSON: titulek (max 50 znaků na Bazosu, 80 na Vinted, 70 na Aukru), popis, cenu s rozpětím, rubriku, kategorii, klíčová slova, `uncertain` a `warnings`. Limit titulku drží společná konstanta, aby se nerozjel mezi promptem, validací a panelem.
- **Rubriky a kategorie jsou dané seznamem.** Na Bazosu prompt obsahuje všechny reálné rubriky i jejich kategorie a odpověď se proti seznamu validuje. Vymyšlená kategorie (např. „Diagnostika“ v Autě) se zahodí a panel tě vyzve k výběru z nabídky. Pro Vinted i Aukro se seznam kategorií do promptu vůbec neposílá.
- Na Bazosu se do formuláře vybírá jen z položek, které v DOM skutečně existují, a to s přísnou shodou (žádné „podobné“ hádání). Na Vinted se vyplňují jen textová pole a cena, na Aukru navíc typ nabídky, délka, prodlužování a doprava.
- **Záruka se nikdy neuvádí** – ani „záruka neuvedena“, ani „bez záruky“. Je to zakázané v promptu a navíc pojistka v kódu takové věty z titulku, popisu, klíčových slov i varování odstraní.
- **Bez meta-vět o fotkách, ale s jasným rozsahem prodeje.** Model nepíše „na fotce je vidět…“, „z fotky nelze poznat…“ ani „bližší informace nemám“. Naopak vždy uvede větu „Součástí prodeje jsou věci zachycené na fotkách.“ Pokud ji vynechá, kód ji do popisu doplní. Věta znamená, že součástí prodeje je přesně to, co je na fotkách – chybějící krabici, návod nebo příslušenství kupující nemá očekávat. Stav a viditelné vady (oděrky, škrábance, opotřebení) model popisuje přímo a konkrétně. Vágní frázi typu „běžné známky používání“ doplňuje upřesněním, co je opotřebené a co naopak chybí (např. „bez škrábanců, děr, prasklin a dalšího poškození“), pokud to fotky potvrzují. Popis je věcný a prodejní, např. „Součástí je žárovka i originální krabička, stav odpovídá běžnému použití – bez oděrek, prasklin a dalšího poškození.“
- **Technické parametry s upozorněním.** U produktů model vypíše známé technické parametry (model, rozměry, výkon, materiál, kapacita…) a na konec popisu přidá „* parametry nemusí být přesné a je dobré si ověřit u výrobce“. U služeb, práce, realit, vstupenek a zvířat se upozornění nepřidává.
- Rozšíření vyplní pole formuláře, spáruje rubriku a kategorii s reálnými položkami v DOM a přiloží fotky.
- **Nic se neodesílá.** Žádné `.submit()`, žádný klik na odesílací tlačítko.

## Struktura

```
manifest.json        MV3, oprávnění storage/sidePanel, host api.deepseek.com + *.bazos.cz + *.vinted.cz + *.aukro.cz
icons/               ikony rozšíření (fialové pozadí, 16/32/48/128 px)
background.js        volání DeepSeek, drží API klíč mimo stránku
sidepanel.html/.css/.js  UI panelu (fotky, náhled, nastavení, přepínání webu)
lib/settings.js      nastavení v chrome.storage.local
lib/image.js         zmenšení fotek a převod na data URL
lib/sites.js         společné limity titulku pro jednotlivé weby
lib/prompt.js        system prompty pro Bazos, Vinted a Aukro
lib/categories.js    reálné rubriky a kategorie Bazosu (snapshot mapy kategorií)
lib/deepseek.js      API wrapper, retry, normalizace odpovědi podle webu
content/bazos.js     adaptér formuláře Bazosu (pole, rubrika/kategorie, fotky)
content/vinted.js    adaptér formuláře Vinted (titulek, popis, cena, fotky)
content/aukro.js     adaptér formuláře Aukro (typ nabídky, cena, délka, doprava, fotky)
```

## Známá omezení a rizika

- **Změna rubriky může obnovit stránku.** Panel na to umí navázat (počká na znovunačtení a vyplnění dokončí), ale pokud se stránka přesune jinam, panel tě na to upozorní. Kdyby se to chovalo nečekaně, vypni v náhledu „Vybrat rubriku a kategorii automaticky“.
- **Placené rubriky** (Služby, Práce) potřebují poukázku – rozšíření na to jen upozorní, nevyplňuje.
- **Cena nad 50 000 Kč** vyžaduje na Bazosu ověřený telefon shodný s inzerátem.
- **Kategorie** se vybírají z reálného seznamu Bazosu (`mapa-kategorie.php`), ne z volného textu. Rubrika i kategorie jsou v panelu rozbalovací seznamy, takže se nedá vyplnit neexistující možnost. Když se seznam na Bazosu mezitím změní, panel po vyplnění nabídne skutečné kategorie z formuláře.
- **Vinted – kategorie ručně:** kategorie je React combobox s `readonly` polem, proto se nevyplňuje. Po jejím výběru Vinted odkryje další pole (značka, velikost, stav), která zůstávají ruční.
- **Vinted – cena:** do pole se posílají jen číslice a Vinted si je naformátuje sám. Když se hodnota nepřečte zpět jako číslo, panel tě vyzve k ručnímu zadání.
- **Vinted – selektory:** hashované CSS třídy Vintedu se mezi buildy mění, proto adaptér používá jen `id`, `name` a `data-testid`. Když Vinted formulář přesměruje (např. na přihlášení), panel zobrazí srozumitelnou hlášku.
- **Aukro – dynamická kategorie:** kategorie se vybírá v Angular dialogu „Vybrat kategorii“ a adaptér ji nevyplňuje. Panel na to upozorní a kategorii nechá na tobě.
- **Aukro – Quill editor:** popis se vkládá přes `execCommand('insertText')`; když ho editor nepřevezme, adaptér zkusí `innerHTML` s událostí `input` a jinak tě vyzve ke zkopírování popisu z panelu.
- **Aukro – dialog dopravy:** Zásilkovna se vybírá v překryvném CDK dialogu. Adaptér po „Hotovo“ ověří, že se dialog zavřel a v sekci dopravy je „Zásilkovna“; jinak tě vyzve k ručnímu výběru.
- **Aukro – duplicitní `name`:** checkbox `reexposeTypeEnumIdTwo` je v DOM dvakrát s jiným významem, proto se prodlužování vybírá podle textu, nikdy jen podle `name`.
- **Aukro – nic se neodesílá:** adaptér nikdy neklikne na „Přejít ke kontrole a rekapitulaci“ ani nevolá `.submit()`.
- **AI může něco splést.** Proto existují `uncertain` a `warnings` a proto se nikdy neodesílá automaticky.
- **Fotky** se nikam neukládají, drží se jen v paměti panelu. Do DeepSeek API se posílají kvůli rozpoznání.
- **Podmínky Bazosu:** rozšíření nedělá hromadné postování ani obcházení ověření. Odesílání zůstává ruční.

## Bezpečnost a soukromí

- **V projektu není žádný API klíč.** Klíč si každý vloží sám v panelu a ukládá se jen lokálně do `chrome.storage.local` prohlížeče.
- **Klíč se nikdy nedostane do obsahu stránky.** DeepSeek volá pouze background service worker; content script ani webová stránka klíč nevidí.
- **Fotky se neukládají.** Drží se jen v paměti panelu a po zavření panelu zmizí.
- **Fotky odesílá třetí straně.** Kvůli rozpoznání se posílají do DeepSeek API (`api.deepseek.com`); zpracovává je podle svých podmínek. Neházej tam nic, co nechceš sdílet.
- **Do formuláře se vkládá jen text**, nikdy HTML – ochrana proti XSS.
- **Žádný společný backend.** Neexistuje server, který by za tebe platil volání nebo sbíral data; každý uživatel používá vlastní klíč a vlastní kredit.
- **Heslo inzerátu** je ve výchozím stavu vypnuté a ukládá se jen lokálně, pokud si ho sám zapneš.

## Právní upozornění

- Projekt je **osobní pomůcka**, ne oficiální nástroj. Používáš ho na vlastní riziko a bez záruky funkčnosti.
- **Inzeráty se vždy odesílají ručně.** Nástroj neodesílá formuláře, nedělá hromadné postování ani neobchází SMS ověření telefonu.
- Automatizované vyplňování formulářů může být v rozporu s **podmínkami Bazos.cz, Vinted.cz nebo Aukro.cz**. Odpovědnost za způsob použití nese uživatel, ne autor kódu.
- Projekt **není spojený** s Bazos.cz, Vinted.cz, Aukro.cz ani s DeepSeek; názvy jsou použity pouze k popisu, co nástroj dělá.
- Rozšíření není publikované v Chrome Web Store. Instaluje se ručně přes „Načíst rozbalené“.

## Rychlý test po instalaci

1. Bez klíče: „Vygenerovat“ zobrazí výzvu k nastavení a nic nespadne.
2. „Ověřit klíč“ s platným klíčem → „Klíč funguje.“
3. 3 fotky + poznámka → titulek max 50 znaků na Bazosu / 80 na Vinted / 70 na Aukru, český popis, cena s rozpětím.
4. 1 fotka oblečení bez poznámky → velikost je v „Model si není jistý“, ne v popisu jako fakt.
5. Vyplnění na Bazosu → rubrika, kategorie, cena, PSČ, jméno, telefon sedí a fotky se přiloží.
6. Vyplnění na Vinted → titulek, popis a cena sedí, fotky se přiloží, kategorie zůstane prázdná a panel to připomene.
7. Vyplnění na Aukru → „pouze kup teď“, titulek max 70 znaků, popis, cena, 30 dní, prodlužování, nabídnout cenu a Zásilkovna přes Aukro sedí; fotky se přiloží a kategorie zůstane ruční.
8. Potvrď, že se formulář neodeslal sám a že se nekliklo na „Vystavit“, „Uložit návrh“ ani „Přejít ke kontrole a rekapitulaci“.
