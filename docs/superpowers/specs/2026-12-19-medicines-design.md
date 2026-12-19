# Odpočet prášků – návrh (schváleno 19. 12. 2026)

**Záměr:** vidět, kdy který lék dojde, a včas si říct o recept nebo dojít do lékárny.

**Přístupy**
1. Zabudovaný katalog z otevřených dat SÚKL + ruční zadání – **vybráno**; balení se doplní, funguje i bez spojení se SÚKL, nové léky až po aktualizaci katalogu.
2. Živý dotaz na API SÚKL – nejde, server neposílá CORS hlavičky.
3. Jen ruční zadání – zbytečné opisování; zůstává pro doplňky stravy.

**Chování**
- Tlačítko Prášky v hlavičce s počtem léků, které brzy dojdou.
- Lék: název, druh, obsah balení, zásoba, nejbližší dávka, kolikrát denně, kusů na dávku (po čtvrtinách), jednou za X dní, poznámka.
- Zásoba se odečítá sama. „Zbývá“ je stav před dnešní dávkou. Nové balení se přičte ke skutečnému zbytku.
- Upozornění N dní předem (výchozí 7), pouze v otevřené aplikaci.
- Data v `settings.medicines`, tedy v soukromé synchronizaci i zálohách; schéma databáze se nemění.

**Není cílem:** push zprávy, rady k dávkování, více osob, potvrzování jednotlivých dávek.
