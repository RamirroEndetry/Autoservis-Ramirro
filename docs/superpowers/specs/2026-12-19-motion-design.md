# Nový vzhled oken a přechodů – návrh (schváleno 19. 12. 2026)

**Záměr:** modernější vzhled a plynulé přechody, které ukazují, odkud okno přišlo. Barvy, hvězdné pozadí a přístrojový štít zůstávají.

**Přístupy:** 1. rozvinutí z tlačítka – **vybráno**; 2. panel ze strany – úzký pro Prášky a Půjčky; 3. boční menu místo oken – největší změna ovládání.

**Chování**
- Okno vyroste z tlačítka, na které se kliklo, a při zavření se do něj vrátí (420/260 ms). Bez známého tlačítka se jen prolne. Na mobilu vyjede zdola.
- Zavření platí ihned (`hidden`), animace je jen obraz navíc; okno jde během ní znovu otevřít.
- Podtržení záložek a zvýraznění vozidla přejíždí mezi položkami, obsah záložky najede ze směru pohybu.
- Přepínače, šipka u rozbalovacích polí, ukazatel zásoby prášků, jednotné hlavičky oken s ikonou.
- Mobil: spodní lišta s hlavními tlačítky.
- Opravy: logo v Garáži, štítky přes celou šířku, řádek v Nastavení, poskočení stránky po zmizení posuvníku.
- `prefers-reduced-motion`: pouze krátké prolnutí.

**Není cílem:** změna dat, synchronizace nebo přihlašovací obrazovky.
**Technika:** `js/motion.js` (Web Animations API, bez knihoven) volané z `UI.openModal/closeModal`, `App.switchTab` a `App.renderSwitcher`; styly na konci `style.css`.
