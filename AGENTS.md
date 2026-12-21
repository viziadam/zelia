# AGENTS.md – munkaszabályok és munkamódszer

## Mit építünk
Romániai, háromnyelvű (román, magyar, angol) táska- és utazási webshopot, UNAS-szerű adminnal és cserélhető beszállítói integrációval.

| Fájl | Mire való |
| --- | --- |
| `SPEC.md` | A teljes követelmény. A 11. fejezet a kiadások (R0–R3) és a szeletek sorrendje |
| `design-terv.pdf` | Vizuális terv: színek, betűk, komponensek, oldaltervek, admin |
| `design-tokens.json` | Tokenek; a Tailwind téma ebből készül |
| `PLAN.md` | A szeletek állapota és a szeletenkénti rövid terv. Te vezeted |
| `PROGRESS.md` | Fejlesztési napló és „Döntésre vár” lista. Te vezeted |
| `docs/growth/SPEC-GROWTH.md` | A növekedési modul (SEO, mérés, AI, marketing) követelménye; az R5–R9 kiadásokra ez az irányadó, a `SPEC.md`-t egészíti ki |

Munkamenet elején mindig olvasd el az `AGENTS.md`-t, a `PLAN.md`-t és a `PROGRESS.md` végét, és onnan folytasd, ahol a munka abbamaradt.

## Munkamódszer
Egyedül dolgozol a projekten. A cél: **a lehető leghamarabb eladásra kész, profi, átlátható alkalmazás, folyamatosan látható haladással.**

1. **Függőleges szeletek, rögzített sorrendben.** A `SPEC.md` 11. fejezetének sorrendjét kövesd: R0 → R1 → R2 → R3. Egyszerre egy szeleten dolgozz. A soron következőhöz nem kell jóváhagyás.
2. **Trunk-based fejlesztés.** Közvetlenül a `main` ágra dolgozol kis, önálló commitokkal, és a `main` mindig működő állapotban marad. Commit-üzenet: `S1.2: <rövid leírás>` (angolul).
3. **Szeletenkénti ciklus:**
   1. **Terv:** 3–8 soros terv a `PLAN.md`-ben (mit, mely fájlok, hogyan teszteled); az állapot legyen „folyamatban”.
   2. **Teszt előbb:** az üzleti logikára (árazás, kedvezmények, áfa, pontok, kézbesítési dátum, állapotgépek) előbb unit tesztet írsz.
   3. **Megvalósítás:** a legegyszerűbb megoldás, ami teljesíti a `SPEC.md`-t. Olyat ne építs előre, ami nem az aktuális szelet része.
   4. **Minőségkapu:** `pnpm lint && pnpm typecheck && pnpm test` és az érintett e2e tesztek. Pirossal nem léphetsz tovább.
   5. **Önellenőrzés:** nézd át a saját diffedet hibákra, biztonsági résekre, felesleges bonyolításra, hiányzó fordításra, és javítsd, amit találsz.
   6. **Vizuális ellenőrzés:** Playwright képernyőkép az érintett oldalakról 390 px és 1440 px szélességen, román nyelven. Mentés: `docs/progress/<szelet-id>/`. Vesd össze a `design-terv.pdf` megfelelő oldalával, és javítsd az eltéréseket.
   7. **Napló:** a `PROGRESS.md` végére 3–6 soros bejegyzés a lenti formában; a `PLAN.md`-ben az állapot „kész”.
   8. **Tovább:** azonnal indul a következő szelet.
4. **Kiadás vége:** az R0, R1, R2 és R3 végén részletesebb összefoglaló a `PROGRESS.md`-ben és a chatben (mit tud az alkalmazás, hogyan indítható és telepíthető, mi vár döntésre), utána megállás nélkül folytatod.
5. **Megállni csak akkor szabad,** ha olyan akadályba ütközöl, amit magad nem tudsz megoldani. Ilyenkor pontosan írd le, mi a probléma, és mire van szükséged.
6. **Nyitott kérdésnél nem állsz meg:** a legegyszerűbb, beállítható megoldást választod, `TODO(owner-decision): …` kommentet írsz, és felveszed a `PROGRESS.md` „Döntésre vár” listájára.
7. **Ismétlődő hiba:** ha ugyanazt a hibát kétszer elkövetted, írj egy rövid szabályt ennek a fájlnak a „Tanulságok” részébe.

### PROGRESS.md bejegyzés formája
```
## S1.2 – Termékoldal (2026-12-14)
- Kész: galéria, variánsválasztó, készlet + kézbesítési dátum, lenyílók, JSON-LD
- Tesztek: 14 unit, 3 e2e – zöld
- Megnézhető: docs/progress/S1.2/ (és a staging URL, ha van)
- Nyitott: TODO(owner-decision) a kabinméretekről → Döntésre vár
```

## Nyelvek
- Kód, azonosítók, kommentek, commitok: **angol**.
- Storefront: **román (alap), magyar, angol**: `messages/shop/{ro,hu,en}.json`, azonos kulcsokkal. Román ékezetek: ă, â, î, **ș, ț vesszővel** (nem cedillával).
- Admin: **magyar (alap), angol**: `messages/admin/{hu,en}.json`.
- A komponensekben nem lehet beégetett felhasználói szöveg, csak fordítási kulcs.
- Az adatbázis fordítható mezői `*Translation` táblákban vannak; ha nincs fordítás, a román jelenik meg.

## Kötelező szabályok
- **Éles adatbázis védelme (R5–R9):** az éles bolt a `main` ágról fut; minden migráció additív legyen (új tábla/oszlop alapértékkel, nincs törlés/átnevezés/adatvesztés), és a meglévő működést nem törheti el. Az új külső modulok kulcs nélkül „nincs bekötve” állapotban indulnak. Valós külső (AI, Google, Meta, Brevo) hívás tesztben soha nem lehet, csak mock és fixture.
- Pénz egész számként (RON → bani, HUF → forint), float soha.
- Céges vásárlás (B2B, CUI, cégnév) nem kerülhet a pénztárba.
- Az áfa-mód és az áfakulcs beállításból jön, és a rendelés pillanatképet ment róla.
- Az üzleti logika a `src/domain` alatt van, keretrendszer-függetlenül, unit tesztekkel.
- Külső szolgáltatás (Stripe, SMTP, beszállító, számlázó) csak adapteren keresztül érhető el; mindegyikhez mock és teszt tartozik. Hozzáférést nem kérsz, teszt kulcsokkal és mockkal dolgozol.
- Titkos adat nem kerülhet logba, kliensoldalra vagy a repóba.
- Színek, betűméretek, térközök csak a tokenekből generált Tailwind témából; egységes komponenskönyvtár, nincs oldalankénti egyedi stílus.
- A zellia.hu-ról nem másolsz képet, szöveget, színt vagy ikont. A szerkezet követhető, a megjelenés saját.
- Jogi szöveget nem írsz, csak helyőrzőt („[JOGÁSZ TÖLTI KI]”).

## Parancsok (az S0.1-ben hozod létre őket)
```
pnpm dev            # fejlesztői szerver
pnpm worker         # háttérfeladatok (pg-boss)
pnpm db:migrate     # adatbázis-migráció
pnpm db:seed        # bemutató adatok
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e
pnpm screenshots    # Playwright képernyőképek a docs/progress mappába
docker compose up   # teljes stack
```

## Tanulságok
- Tailwind: ne tegyél ugyanarra az elemre alap `display` utilityt (pl. `inline-flex`) és `hidden`-t; a CSS-sorrend határozza meg a nyertest. Az alap kerüljön a feltételes osztályba (`inline-flex lg:hidden`, `hidden lg:inline-flex`).
- Böngészős (hover/kattintás) e2e tesztben a hidratálás előtti eseményt `expect(...).toPass()`-szal próbáld újra, ne `sleep`-pel.
- E2E-ben a megosztott `pg.Pool`-t ne zárd le `afterAll`-ban (`db.end()`): a worker egy spec tesztjeit több körben is futtathatja, és a második kör „pool after end” hibával elbukik; a folyamat kilépése úgyis lezárja.
- E2E-ben a belépés gombnyomása után várd meg az átirányítást (`toHaveURL`), mielőtt `goto`-t hívsz; különben a navigáció megszakítja a még futó belépést.
- Hidratálás előtti kattintás elvész: minden űrlap-/gombkattintást, amely után hatást vársz, a `e2e/support/hydration.ts` `clickUntil`-jával (vagy `toPass()`-szal) ismételj, de csak ismételhető (idempotens) műveletnél; a `toPass()` blokkba soha ne tegyél olyan kattintást, ami minden ismétléskor újabb állapotváltozást okoz (pl. sorrendben feljebb mozgatás).
- `toPass()` blokkban a `click()`-nek legyen rövid `{ timeout: 2000 }`-ja: ha a gomb közben eltűnt (a művelet megtörtént), a timeout nélküli kattintás a teljes teszt-időkorlátig vár, és a retry soha nem fut le.
- Naplózó műveletnél (pl. hozzájárulás-napló) a `clickUntil` újrakattintása duplikált sort hagyhat: a tesztben egyedi értékekre (`new Set`) hasonlíts, ne pontos sorszámra; lassú külső betöltésre (`expect.poll`) adj 15 mp-es időkorlátot.
- Ha egy e2e spec globális állapotot (Setting kulcsok, token) módosít, vagy `afterAll`-ban takarít, tedd `test.describe.configure({ mode: 'serial' })` alá: a `fullyParallel` miatt egy másik worker takarítása beleszólna a futó teszt állapotába (`feeds.spec.ts`).
- Lighthouse mobil (szimulált lassú 4G): a betűfájlok és a scriptek ugyanazon a keskeny csövön osztoznak, ezért a betűk mérete közvetlenül rontja az LCP-t (S4.5: 205 → 83 kB betű = +10–15 pont). Új betűt/alcsomagot csak a `scripts/subset-fonts.sh`-n keresztül, kicsire szabva vegyél fel; a csak asztalon használt, lusta betöltésű komponenseknél (`React.lazy` + `Suspense`) a szerveren renderelt hasonmás marad látható, e2e-ben pedig a hover/kattintás a csere előtt elvész: húzd el az egeret és próbáld újra (`toPass`).
- A `proxy.ts` matcherébe ne tegyél „prefetch kihagyása” feltételt: a next-intl nyelvi átirányítása (`/` → `/ro`) a prefetch-kérésekre is kell, különben azok sosem kapnak választ (a fejlesztői szerver nem prefetch-el, ezért csak az éles buildben derül ki: `pnpm test:smoke` a `networkidle`-t is várja).
- E2E: a `getByLabel('X')` részszövegre is illeszkedik: ha egy új mező címkéje tartalmazza egy régi címkéjét (pl. „Google API-kulcs” és „API-kulcs”), a régi tesztben `{ exact: true }` kell. Az Integrációk oldalon minden kulcs-mező címkéje egyedi legyen (pl. „Anthropic API-kulcs”, „Google API-kulcs”), különben a régi „API-kulcs” tesztek újra ütköznek. Két spec, amely ugyanazt a globális sort/táblát (pl. a Google-kapcsolatot, `SearchQueryDaily`, `MetricDaily`) törli vagy írja, ugyanabban a soros (`serial`) fájlban legyen, különben a párhuzamos worker beleszól a másik állapotába.
- Háttérparancsnál (`nohup … &`) a változót (pl. `S=…`) ugyanabban a parancsban, külön sorban állítsd be, és a használata előtt ellenőrizd (`test -n "$S"`): egy üres változó a fájlt a gyökérbe (`/x.log`) írja. Kétszer is megtörtént.
- Shell-parancsban a több soros szöveget (pl. Markdown visszaidézőjelekkel) idézőjeles heredoc-kal (`<<'EOF'`) vagy az Írás eszközzel add át: egy idézőjel nélküli heredoc a visszaidézőjelek közti szöveget parancsként futtatja (egyszer a `pnpm worker` is elindult így).
- A projekt gyökerében lévő Bash-parancsot ne szerkeszd úgy, hogy `rm -rf` jellegű szöveget tartalmazó fájlt heredoc-ból írsz; fájlt az Írás eszközzel hozz létre.
- Prisma: soha ne futtasd a `prisma format`-ot (az egész sémát újraformázza, hatalmas diffet ad); a sémát kézzel szerkeszd, és a `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` jelezze, hogy nincs eltérés.
- Minőségkapu naplója: a `g.log` csak a lint és a typecheck sikere után íródik felül, ezért egy régi `g.log` félrevezet; nézd meg a `pgrep`-et és az időbélyeget, és a futás elején töröld a naplót.
- Közös `toCsv` kerülése hirdetési szövegnél: a `-`, `+`, `=` kezdetű cellákat `'`-vel előzi meg (képletvédelem), ami elrontaná a hirdetési szöveget; ott a saját `csvText` (vessző, BOM) kell.
- E2E fixture neve nem kezdődhet `E2E `-vel, mert egy másik spec takarítása (`E2E %`) törölné; a saját sorokra egyedi előtag (pl. `r99`) kell, és a takarítás csak azt törli.
- Az `admin-auth` spec a belépés-korlátozás miatt zavarja a párhuzamos belépéseket: külön futtasd.
- Fájlt az Írás eszközzel vagy `test ! -e` védelemmel hozz létre: egy meglévő fájl felülírása észrevétlen maradhat.
- Fejlesztői mock állapot (pl. `ADS_MOCK`) legyen `globalThis`-on: a Next dev szerver az oldalakhoz és a server action-ökhöz külön példányt tölthet be a modulból.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
