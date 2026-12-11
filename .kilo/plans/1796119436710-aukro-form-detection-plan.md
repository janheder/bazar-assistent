# Aukro: oprava detekce formuláře „Vystavit nabídku“

## Symptom

Na `https://aukro.cz/vystavit/rozsireny` panel při vyplnění vrátí:
„Na této stránce není formulář „Vystavit nabídku“. Přihlas se na Aukro a otevři stránku vystavení nabídky.“

Hláška pochází z `content/aukro.js` (řádek ~207), tedy content script na stránce **běží** – jen mu selhala detekce formuláře.

## Kořenová příčina (ověřeno proti `aukro-form.html`)

Aktuální detekce:

```js
const titleInput  = () => document.querySelector('#offer-expose-item-name input[type="text"]');
const priceInput  = () => document.querySelector('[data-testid="buyNowPrice"] input[type="number"]');
const buyNowRadio = () => document.querySelector('input[name="mat-radio-group-1"][value="1"]');
const formReady   = () => Boolean(titleInput() && (priceInput() || buyNowRadio()));
```

Problémy:

1. **`name="mat-radio-group-1"` je generovaný Angular Material** a mezi načteními se mění (`mat-radio-group-2`, …). V zachyceném HTML má hodnotu `mat-radio-group-1` jen náhodou. Když se číslo liší, `buyNowRadio()` vrátí `null`.
2. **Blok s cenou existuje jen při zvoleném „pouze kup teď“.** Ve výchozím stavu je často zvolená „aukce“, takže `[data-testid="buyNowPrice"]` v DOM vůbec není → `priceInput()` je `null`.
3. Tím pádem je `formReady()` false, i když je formulář kompletní (titulek `#offer-expose-item-name input` na stránce je).
4. Detekce navíc **nečeká** na asynchronní render Angularu – při brzkém volání selže i na správné stránce.

Odpověď na dotaz: detekce se teď neptá na `c-product-add__fill-form__product-info`, ale na titulek + cenu/radio. Třída `c-product-add__fill-form__product-info` je přitom stabilní kotva (je i v zachyceném HTML) a je správné na ni detekci postavit.

## Ověřené selektory z `aukro-form.html`

| Prvek | Selektor |
|---|---|
| Kořen formuláře | `.c-product-add__fill-form__product-info` (uvnitř `auk-product-info`) |
| Titulek | `#offer-expose-item-name input[type="text"]` (maxlength 70 z DOM) |
| Popis (Quill) | `quill-editor .ql-editor[contenteditable="true"]` |
| Radio „pouze kup teď“ | `mat-radio-group mat-radio-button` s textem „pouze kup teď“; input `name="mat-radio-group-N" value="1"` (N je dynamické) |
| Cena | `[data-scrollid="buyNowPrice"] input[type="number"]` (data-scrollid je stabilnější než data-testid) |
| Délka | `[data-scrollid="itemDuration"] select` (option texty „3 dny“ … „30 dní“) |
| Fotky | `auk-photos-picker input[type="file"][multiple]` |
| Prodlužování | checkbox v `auk-aukro-checkbox` s `.title` = „Automaticky prodlužovat do vyprodání všech položek“ |
| Nabídnout cenu | `input[name="showBestOffer"]` |
| Přidat dopravu | `#shipping-options-add` |
| Zásilkovna v dialogu | `#shipping-options-dialog-aukro-zasilkovna-input` |
| Potvrzení dialogu | `button[name="shipping-options-dialog-done"]` |

Selektory pro dopravu jsou potvrzené i v `aukro-shipping.html` – ty měnit netřeba.

## Rozhodnutí

- Detekci postavit na **kořeni formuláře**, ne na ceně ani na dynamickém `name` radio skupiny.
- `ready` v `ping` má znamenat „jsem na stránce vystavení a našel jsem formulář“, ne „našel jsem i cenu“.
- Při vyplňování nejdřív přepnout na „pouze kup teď“ (tím se cena vyrenderuje) a **teprve pak** čekat na pole ceny.
- Přidat čekání na render (Angular) před odmítnutím stránky.
- Rozlišit jednoduché vystavení (`/jednoduche-vystaveni`, případně `/vystavit` bez `/rozsireny`) a vrátit konkrétní hlášku místo obecné.

## Úkoly pro implementaci (`content/aukro.js`)

### T1 – Stabilní detekce
```js
const formRoot  = () => document.querySelector('.c-product-add__fill-form__product-info')
                   || document.querySelector('auk-product-info');
const titleInput = () => document.querySelector('#offer-expose-item-name input[type="text"]')
                   || document.querySelector('.c-product-add__fill-form__product-info input.enter-name');
const formReady = () => Boolean(formRoot() && titleInput());
```
`ping` vrací `{ ok: true, site: 'aukro', ready: formReady() }`.

### T2 – Čekání na render ve `fill()`
Před kontrolou:
```js
const ready = formReady() || await waitFor(() => formReady(), 8000);
if (!ready) return { ok: false, message: <chytrá hláška> };
```
Chytrá hláška rozliší:
- URL obsahuje `/jednoduche-vystaveni` → „Jsi na jednoduchém vystavení. Otevři aukro.cz/vystavit/rozsireny.“
- jinak → stávající text + doplnit „Zkontroluj, že jsi přihlášený a formulář je vidět.“

### T3 – Radio „pouze kup teď“ podle textu
```js
function buyNowRadio() {
  for (const button of document.querySelectorAll('auk-auction-type mat-radio-button')) {
    if (normalizeText(button.textContent).includes('kup ted')) {
      return button.querySelector('input[type="radio"]');
    }
  }
  return document.querySelector('auk-auction-type input[type="radio"][value="1"]');
}
```
Zachovat chování: kliknout jen když není zaškrtnuté, pak ověřit `checked` a zapsat do reportu.

### T4 – Cena přes `data-scrollid`
```js
const priceInput = () => document.querySelector('[data-scrollid="buyNowPrice"] input[type="number"]')
                  || document.querySelector('[data-testid="buyNowPrice"] input[type="number"]');
```
Po přepnutí na „kup teď“ zvýšit čekání z 3 s na 5 s.

### T5 – Neměnit, jen ověřit
- Popis, fotky, délka, prodlužování, `showBestOffer`, doprava – selektory odpovídají zachycenému DOM, nechat beze změny.
- Po vložení popisu dál ověřovat readback (`descriptionApplied`).

### T6 – Diagnostika při selhání
Do odpovědi `fill` při nenalezení formuláře přidat do `console.warn` (ne do UI) stav:
`{ href, hasRoot, hasTitle, hasPrice, hasProductInfo }` – příští ladění bez hádat.

## Rizika a obrany

| Riziko | Obrana |
|---|---|
| Angular přejmenuje radio skupinu | výběr podle textu „pouze kup teď“, ne podle `name` |
| Cena není v DOM, dokud není zvolen kup teď | nejdřív radio, potom `waitFor(priceInput)` |
| Formulář se renderuje pozdě | `waitFor(formReady, 8000)` |
| Uživatel je na jednoduchém vystavení | specifická hláška s odkazem na `/vystavit/rozsireny` |
| Změna tříd/hashů | kotva `c-product-add__fill-form__product-info`, `data-scrollid`, `id`, `name` – ne hashované třídy |
| Regrese Vinted/Bazos | mění se jen `content/aukro.js`, ostatní adaptéry beze změny |

## Ověření (ruční checklist)

1. Otevřít `aukro.cz/vystavit/rozsireny` po přihlášení → v panelu se rozpozná **Aukro** (ne chyba detekce), i když je默认 zvolená „aukce“.
2. Kliknout „Vyplnit Aukro“ → přepne na „pouze kup teď“, vyplní titulek, popis, cenu, 30 dní, prodlužování, nabídnout cenu a Zásilkovnu.
3. Ověřit, že se nekliklo na „Přejít ke kontrole a rekapitulaci“.
4. Refresh stránky a hned kliknout Vyplnit (test včasného renderu) → do 8 s se vyplní, nebo přijde srozumitelná hláška.
5. Otevřít `/jednoduche-vystaveni` → hláška odkazuje na rozšířené vystavení.
6. Regrese: Bazos a Vinted vyplnění beze změny.
7. Ping během načítání stránky nesmí hlásit „není formulář“, pokud je kořen formuláře v DOM.

## Mimo rozsah

- Podpora jednoduchého vystavení (`/jednoduche-vystaveni`) – jen se na ni upozorní.
- Automatické vyplňování kategorie (dialog „Vybrat kategorii“).
- Změny v Bazos/Vinted adaptérech.
