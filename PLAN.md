# PLAN.md – szeletek állapota

A szeletek tartalmát és elfogadási feltételét a `SPEC.md` 11. fejezete adja meg. Itt az állapotot és a szeletenkénti rövid tervet vezeted.

Állapotok: `todo` · `folyamatban` · `kész`. Egyszerre csak egy szelet lehet `folyamatban`.

## R0 – Alapok (működő váz)

| ID | Szelet | Állapot |
| --- | --- | --- |
| S0.1 | Projektváz | kész |
| S0.2 | CI/CD | kész |
| S0.3 | Design rendszer | kész |
| S0.4 | i18n és keret | kész |
| S0.5 | Adatmodell és seed | kész |
| S0.6 | Admin váz | kész |

## R1 – Eladásra kész (ez a legfontosabb)

| ID | Szelet | Állapot |
| --- | --- | --- |
| S1.1 | Kategóriaoldal | kész |
| S1.2 | Termékoldal | kész |
| S1.3 | Főoldal | kész |
| S1.4 | Keresés | kész |
| S1.5 | Kosár | kész |
| S1.6 | Pénztár utánvéttel | kész |
| S1.7 | Kártyás fizetés | kész |
| S1.8 | Tranzakciós e-mailek | kész |
| S1.9 | Vásárlói fiók | kész |
| S1.10 | Admin termékek | kész |
| S1.11 | Admin CSV import/export | kész |
| S1.12 | Admin kategóriák | kész |
| S1.13 | Admin rendelések | kész |
| S1.14 | Admin beállítások | kész |
| S1.15 | Beszállítói továbbítás (Manual + Email adapter) | kész |
| S1.16 | Jogi minimum | kész |
| S1.17 | SEO | kész |
| S1.18 | Élesítés | kész |

## R2 – Marketing és hűség

| ID | Szelet | Állapot |
| --- | --- | --- |
| S2.1 | Akciók | kész |
| S2.2 | Kuponok | kész |
| S2.3 | Mennyiségi kedvezmény | kész |
| S2.4 | Főoldal-szerkesztő és bannerek | kész |
| S2.5 | Hűségprogram | kész |
| S2.6 | Hírlevél | kész |
| S2.7 | Értékelések | kész |
| S2.8 | Termékfeedek | kész |
| S2.9 | Admin vásárlók és visszaküldések | kész |

## R3 – Integráció, riportok, finomhangolás

| ID | Szelet | Állapot |
| --- | --- | --- |
| S3.1 | FeedAdapter | kész |
| S3.2 | Shoprenter API adapter | kész |
| S3.3 | Számlázó adapter | kész |
| S3.4 | Irányítópult | kész |
| S3.5 | Riportok | kész |
| S3.6 | Admin angolul és fordításkezelés | kész |
| S3.7 | Végső minőségi kör | kész |

## R4 – Élesítésre felkészítés

| ID | Szelet | Állapot |
| --- | --- | --- |
| S4.1 | Ellenőrzés és Docker-próba | kész |
| S4.2 | Tartalomszerkesztők | kész |
| S4.3 | Jogi kiegészítések | kész |
| S4.4 | Szállítás a valós folyamathoz | kész |
| S4.5 | Teljesítmény | kész |
| S4.6 | Script-CSP nonce-okkal | kész |
| S4.7 | Élesítési útmutató | kész |

## R5 – Technikai SEO (AI nélkül)

| ID | Szelet | Állapot |
| --- | --- | --- |
| S5.1 | SEO-sablonok és meta | kész |
| S5.2 | Strukturált adatok bővítése | kész |
| S5.3 | Feltérképezés és indexelés | kész |
| S5.4 | Kategória-tartalom és belső linkek | kész |
| S5.5 | Útmutatók (blog) és légitársaság-oldalak | kész |
| S5.6 | SEO-audit motor | kész |
| S5.7 | Valós felhasználói mérés (RUM) | kész |

## R6 – Mérés és Növekedés-irányítópult

| ID | Szelet | Állapot |
| --- | --- | --- |
| S6.1 | Google-kapcsolat | kész |
| S6.2 | Search Console gyűjtő | kész |
| S6.3 | GA4 és saját rendelés-attribúció | kész |
| S6.4 | Sebesség-gyűjtő | kész |
| S6.5 | Növekedés → Áttekintés | kész |
| S6.6 | Anomáliák és napi e-mail (AI nélkül) | kész |
| S6.7 | Merchant API | kész |

## R7 – AI-mag

| ID | Szelet | Állapot |
| --- | --- | --- |
| S7.1 | AI-adapter és költségkontroll | kész |
| S7.2 | Márkahang, glosszárium, prompt-regiszter | kész |
| S7.3 | Minőségkapu | kész |
| S7.4 | Javaslatok-inbox | kész |
| S7.5 | Claude-fordító | kész |

## R8 – SEO-optimalizáló

| ID | Szelet | Állapot |
| --- | --- | --- |
| S8.1 | Lehetőség-felismerő (szabályok) | kész |
| S8.2 | AI-javaslatgenerátor (napi Batch) | kész |
| S8.3 | Alkalmazás és mérés | kész |
| S8.4 | Heti SEO-jelentés | kész |

## R9 – Marketing-stúdió

| ID | Szelet | Állapot |
| --- | --- | --- |
| S9.1 | Marketing-naptár | kész |
| S9.2 | Szegmensek és kampány-objektum | kész |
| S9.3 | E-mail kampány Brevóval | kész |
| S9.4 | Közösségi posztok (Facebook-oldal + Instagram) | kész |
| S9.5 | Stratégia-generátor | kész |
| S9.6 | Tartalomgyár | kész |
| S9.7 | Hirdetések, 1. fázis (javaslat és kreatív) | kész |
| S9.8 | Hirdetések, 2. fázis (vezérlés jóváhagyással) | kész |
| S9.9 | Kampány-riport és visszacsatolás | kész |


## Szeletenkénti tervek

Formátum, amikor egy szeletet elkezdesz:

```
### S0.1 – Projektváz
Állapot: kész
Terv:
- ...
Érintett fájlok: ...
Tesztelés: ...
```

### S0.1 – Projektváz
Állapot: kész
Terv:
- Next.js 16 (App Router) + TS strict + pnpm váz; `app/` a gyökérben, üzleti kód `src/` alatt (`@/*` alias)
- ESLint 9 (flat) + Prettier, Vitest (unit, `src/**/*.test.ts`), Playwright (e2e, `e2e/`)
- `/api/health` (JSON), egyszerű kezdőoldal; a worker belépési pont (`src/worker`) egyelőre csak naplóz
- Dockerfile (standalone build + esbuild-del csomagolt worker), `docker-compose.yml` (app, worker, postgres, caddy), `Caddyfile`
- `.env.example`, `README` indítási leírással
Érintett fájlok: package.json, tsconfig.json, next.config.ts, eslint.config.mjs, vitest.config.ts, playwright.config.ts, Dockerfile, docker-compose.yml, Caddyfile, app/api/health/route.ts, src/worker/index.ts
Tesztelés: unit (health handler), e2e (health + főoldal), `pnpm build`, `docker compose config` statikus validáció (a Docker démon ebben a környezetben nem fut)

### S0.2 – CI/CD
Állapot: kész
Terv:
- `.github/workflows/ci.yml`: quality (format, lint, typecheck, unit; postgres service), e2e-build (build + Playwright), staging-secrets (ellenőrzi a `STAGING_*` titkokat), deploy-staging (csak `main` push + titkok megléte esetén)
- `scripts/deploy.sh`: szerveroldali build + migráció + újraindítás
Érintett fájlok: .github/workflows/ci.yml, scripts/deploy.sh
Tesztelés: YAML-szintaxis ellenőrzés és shell `-n`; a workflow GitHubon nem futtatható ebből a környezetből (push 403)

### S0.3 – Design rendszer
Állapot: kész
Terv:
- `src/design/tokens.ts` generálja a `src/styles/tokens.css`-t a `design-tokens.json`-ból (Tailwind v4 `@theme`, az alap paletta/sugár/árnyék kikapcsolva, tipográfiai `@utility`-k mobil/asztali mérettel); `pnpm tokens` + teszt, hogy a fájl naprakész
- Betűk: Fraunces + Inter `next/font/local` (fontsource fájlok, latin + latin-ext), saját hosztolás
- Komponensek `src/components/ui` (Button, Input, Select, Checkbox, Badge, Chip, Card, Price, Accordion, Sheet, Toast, Skeleton) és `src/components/shop` (ProductCard, Swatch, StockStatus, CountdownChips, FreeShippingBar, CabinCheck, QuantityStepper, PlaceholderImage)
- `src/domain/money.ts`: bani → szöveg (ro/hu/en), kedvezmény %; unit tesztelt
- `/dev/ui` katalógus (production-ban 404), `scripts/screenshots.ts` Playwrighttal
Érintett fájlok: src/design, src/styles, src/components, src/domain/money*, app/dev/ui, scripts/screenshots.ts
Tesztelés: unit (pénzformázás, tokenek frissessége, nyers szín tiltása), e2e (katalógus, accordion, sheet), képernyőképek 390/1440

### S0.4 – i18n és keret
Állapot: kész
Terv:
- next-intl 4: `routing.ts` (ro alap, előtag nélkül; hu/en előtaggal; lefordított útvonalak a `pathnames`-ben), `proxy.ts` (Next 16), `request.ts`, `messages/shop/{ro,hu,en}.json`
- `app/[locale]/layout.tsx` (html lang, NextIntlClientProvider csak a kliens-névterekkel), főoldal váz, `[...path]` catch-all (kategóriák S1.1-től), lefordított 404
- Keret: felső sáv (forgó üzenetek), ragadós fejléc (72 → 56 px), megamenü (hover/fókusz/Esc), mobil teljes képernyős fiók harmonikával, nyelvváltó (ugyanarra az oldalra visz), lábléc, cookie-banner váz, nyelvajánló sáv
- Kategóriafa és statikus oldal slugok adatfájlban (`src/data`), az S0.5 seed ezt használja
- Kulcsteljességi teszt (kulcsok, placeholderek, ș/ț vesszővel)
Érintett fájlok: proxy.ts, src/i18n/*, app/[locale]/*, src/components/layout/*, messages/shop/*, src/data/*
Tesztelés: unit (üzenetkulcsok, consent süti), e2e (3 nyelv, nyelvváltás, megamenü, cookie, mobilmenü)

### S0.5 – Adatmodell és seed
Állapot: kész
Terv:
- Prisma 7 séma a SPEC 7. fejezete szerint (68 tábla): katalógus, `*Translation` táblák, vásárlók, kosár, rendelés (VAT-snapshot, B2B mező nélkül), marketing, tartalom, beállítások, integrációk, admin; pénz mindenhol `Int` (bani / HUF)
- Init migráció + `unaccent`/`pg_trgm` kiterjesztések, rendelésszám 1001-től
- Seed: kategóriafa 3 nyelven, 11 variánscsoport / 24 termék (tulajdonságok, csomagolás, GPSR, ártörténet, SVG helyőrző képek), szállítás/fizetés/kabinméret, oldalak helyőrzővel, 6 rendelés különböző állapotban, 1 admin
- `src/server/db.ts` (lusta Prisma kliens + pg adapter), `/api/health` DB-ellenőrzéssel, `migrate` compose szolgáltatás
Érintett fájlok: prisma/schema.prisma, prisma/migrations, prisma/seed/*, src/server/db.ts, docker-compose.yml, Dockerfile, .github/workflows/ci.yml
Tesztelés: sémaszabály-teszt (pénz Int, nincs B2B mező, fordítási táblák), DB integrációs teszt (migráció + seed + újrafuttathatóság + unaccent/trgm)

### S0.6 – Admin váz
Állapot: kész
- Auth.js (külön admin példány, `/api/admin/auth`, saját cookie), e-mail + jelszó + kötelező TOTP 2FA (első belépéskor kötelező beállítás, 8 helyreállító kód), 5 hibás kísérlet után 15 perc zárolás, replay-védelem
- Szerepkörök: Owner / Operator; az Operator nem éri el a Beállítások, Integrációk, Riportok, Napló területet (menü + közvetlen URL → 403)
- Admin keret: oldalsáv a SPEC 5. fejezete szerinti menüvel, felső sáv, magyar/angol admin nyelv, irányítópult és szekció-helyőrzők; AuditLog írás titokmaszkolással
- Tesztek: unit (TOTP RFC-vektorok, titkosítás, rate limit, audit, jogosultságok), e2e (belépés, 2FA kényszer, Operator tiltás, nyelvváltás)

### S1.1 – Kategóriaoldal
Állapot: kész
- Domain (tesztek előbb): `src/domain/{stock,cabin,catalog-query,catalog-listing}.ts` – készletállapot, kabinméret-egyeztetés (rendezett méretekkel), az URL-paraméterek ki/beolvasása (`culoare`, `material`, `marca`, `pret-min/max`, `stoc`, `cabina`, `sortare`, `pagina`), variánsok összevonása egy kártyára, rendezés, lapozás
- Szerver: `src/server/catalog/{categories,listing}.ts` – kategóriafa és útvonal-feloldás az adatbázisból (nyelvenként, román tartalék), szűrés/rendezés/lapozás Prismával, facet-ek (szín, anyag, márka, ár-tartomány, kabin)
- UI: `[...path]` oldal (morzsamenü + JSON-LD, H1, „mai mult”, alkategória-chipek, szűrő oldalsáv / mobil alsó lap, aktív szűrő-chipek, rendezés, rács, lapozás + „Încarcă mai multe” szerver-akcióval), üres állapot
- Fordítások: `catalog` névtér ro/hu/en; a fejléc menüje is az adatbázisból jön
- Tesztek: unit a domainre, e2e: szűrés URL-be, rendezés, lapozás, load more, mobil lap

### S1.2 – Termékoldal
Állapot: kész
- Domain (tesztek előbb): `delivery` (várható kézbesítés: feladási idő + szállítási napok munkanapokkal, zárási idő, időzóna, ünnepnapok), `omnibus` (legalacsonyabb korábbi ár 30 napra), `variants` (szín/méret váltás megtartott mérettel), `vat` (áfa-megjegyzés módonként, tizedes-string a JSON-LD-hez)
- Szerver: `src/server/settings.ts`, `src/server/catalog/product.ts` (termék slug szerint nyelvi tartalékkal, variánsok, képek, tulajdonságok, kapcsolódó termékek, kabinméretek, szállítási mód)
- UI: `/p/[slug]` – galéria (bélyegképek, hover-nagyítás, teljes képernyős nézet, mobilon görgethető), fejléc, ár + Omnibus + áfa-megjegyzés, variánsválasztó (külön URL), készlet + kézbesítés, mennyiség + „Adaugă în coș” (a kosár S1.5-ben köt be), mobil ragadós sáv, kabin-ellenőrző, lenyílók (Descriere, Specificații, Livrare și retur, Siguranța produsului/GPSR, Recenzii), kapcsolódó és utoljára megnézett termékek, JSON-LD Product + BreadcrumbList, OG, hreflang
- Fordítások: `product` névtér ro/hu/en; nyelvváltó a másik nyelv slugjára visz
- Tesztek: unit a domainre + DB-teszt a betöltőre; e2e: variánsváltás URL-t vált, JSON-LD, kabin-ellenőrző, mobil

### S1.3 – Főoldal
Állapot: kész
- Domain (tesztek előbb): `countdown` (hátralévő idő napra/órára/percre), `home-blocks` (ütemezett, engedélyezett blokkok sorrendben, ismeretlen típus kihagyása)
- Adat: `HomepageBlock` + `Banner` + fordítások a seedből (`prisma/seed/homepage.ts`): hero (2 dia), kategória-csempék, Noutăți, Promoții (visszaszámlálóval), utazási blokk (kabinméretek az adatbázisból), USP-sáv; a hírlevél-blokk típusa megvan, a megjelenítése S2.6-ban
- Szerver: `src/server/home.ts` (blokkok betöltése, termékforrások: új / akciós, csoportonként egy kártya, link-feloldó `category:<key>`)
- UI: `src/components/home/*`, az oldal a blokkokat a megadott sorrendben rendereli; hero dia-váltó (automatikus, szüneteltethető, reduced-motion tiszteletben)
- Tesztek: unit + DB-teszt a betöltőre; e2e: blokkok, hero-váltás, linkek, 3 nyelv; képernyőképek a PDF 7. oldalához

### S1.4 – Keresés
Állapot: kész
- Domain: `src/domain/search.ts` – keresőkifejezés normalizálása (ékezetmentes, kisbetű, max 6 szó), relevancia-sorrend (variáns-csoportonként a legjobb találat); unit teszt előbb.
- Szerver: `src/server/catalog/search.ts` – nyers SQL: `unaccent(lower(...))` + szavankénti `ILIKE` + `pg_trgm` hasonlóság az elgépelésekre; az aktuális nyelv mezői, román tartalék; javaslatok (termék + kategória).
- UI: fejlécben azonnali javaslatok (combobox, billentyűzet, debounce), `/search?q=` találati oldal (rendezés, kategória-szűrő, lapozás, noindex).
- Teszt: unit (normalizálás, rangsor), DB teszt („geanta” → „geantă”), e2e (javaslat, találati oldal, ékezetmentes, üres találat).

### S1.5 – Kosár
Állapot: kész
- Domain: `src/domain/cart.ts` – mennyiség-korlátozás, szállítási díj, ingyenes szállítás sáv, összesítés egész baniban, készlethiány jelzése; unit teszt előbb.
- Szerver: `src/server/cart/` – süti-token (httpOnly) azonosítja a vendégkosarat az adatbázisban (túléli a frissítést); szerver-akciók: hozzáadás, mennyiség, törlés; a darabszámot külön, nem titkos süti viszi a fejlécnek (a layout statikus marad).
- UI: `/cart` oldal (tételek, stepper, törlés, ingyenes szállítás sáv, összesítő áfa-megjegyzéssel, üres állapot), fejléc-jelvény, a termékoldal „Adaugă în coș” gombja bekötve, visszajelzés hozzáadás után.
- Teszt: unit (domain), DB teszt (kosár-műveletek), e2e (hozzáadás, frissítés utáni megmaradás, mennyiség, törlés, ingyenes szállítás sáv, 3 nyelv).
- Későbbre: kupon és hűségpont (S2.x), kívánságlistára mentés (S1.9), gyors hozzáadás a kártyán (TODO), vendég→fiók kosár-összefésülés (S1.9).

### S1.6 – Pénztár utánvéttel
Állapot: kész
- Domain: `src/domain/romania.ts` (42 megye, +40 telefon-normalizálás, irányítószám), `src/domain/checkout.ts` (validáció – nincs céges/CUI mező –, szállítás + utánvét-díj + végösszeg), `vatIncludedBani` az áfa-pillanatképhez; unit teszt előbb.
- Szerver: `src/server/checkout/place-order.ts` – egy tranzakcióban újraellenőrzi a kosarat és a készletet, kiszámolja az összegeket, elmenti a rendelést (tételek, ár- és áfa-pillanatkép, EPR-csomagolás, várható kézbesítés, idővonal-esemény), törli a kosarat; dupla beküldés ellen a kosár törlése zár. Akció: IP+token szerinti rate limit, süti törlése.
- UI: `/finalizare-comanda` egyoldalas űrlap (kapcsolat, cím megyelistával, szállítás, fizetés – csak utánvét, amíg a Stripe (S1.7) nincs, kötelező ÁSZF-jelölő, opcionális hírlevél, egyértelmű gomb), összesítő oldalsáv; `/comanda/[publicId]/confirmare` visszaigazoló oldal.
- Teszt: unit, DB (rendelés létrehozása, pillanatkép, dupla beküldés, készlethiány), e2e 3 nyelven (utánvétes rendelés; nincs céges mező).
- Később: e-mail (S1.8), kártya (S1.7), vásárlói fiók-összekötés (S1.9), beszállítói továbbítás (S1.15), hozzájárulás-napló (S1.16).

### S1.7 – Kártyás fizetés
Állapot: kész
- Domain: `src/domain/payment.ts` – a fizetési eredmény (sikeres/sikertelen) hatása a rendelés állapotára, idempotensen; unit teszt előbb.
- Adapter: `src/server/payments/` – `PaymentProvider` interfész, `StripeProvider` (Payment Element, RON, egész baniban, idempotencia-kulcs, webhook-aláírás ellenőrzés) és `MockProvider` (fejlesztői/e2e mód, ha nincs `STRIPE_SECRET_KEY`; élesben nincs mock). Az aláírás-ellenőrzés offline is tesztelhető (`generateTestHeaderString`).
- Folyamat: a kártyás rendelés `AWAITING_PAYMENT` állapotban jön létre, a visszaigazoló oldalon fizetési panel (Stripe Payment Element vagy teszt-űrlap) jelenik meg; a webhook (`/api/webhooks/stripe`) és az oldal-betöltéskori egyeztetés is `CONFIRMED`/`PAID`-re állít; sikertelen fizetés után újrapróbálható.
- Teszt: unit (domain, provider, aláírás), DB (webhook-kezelés idempotens), e2e (teszt-kártya siker és elutasítás, hibás aláírású webhook 400).

### S1.8 – Tranzakciós e-mailek
Állapot: kész
- Domain: `src/domain/order-email.ts` – tiszta függvény, ami a rendelés pillanatképéből tárgyat, HTML-t és szöveges változatot épít (ro/hu/en, escape-elt); a szövegek a `messages/email/*.json`-ból jönnek. Unit/snapshot teszt előbb mindhárom nyelven.
- Adapter: `src/server/email/` – `EmailTransport` interfész, `SmtpTransport` (nodemailer, ha van `SMTP_HOST`), `MockTransport` (nem élesben; csak rögzít). Nincs React Email (a csomag elavult): sima HTML-sablon, a színek a tokenekből.
- Küldés: `sendOrderEmail(publicId, kind)` – megerősítés (utánvét: leadáskor `after()`-ből; kártya: sikeres fizetéskor), „expediálva” (S1.13-hoz) és „lemondva”; minden küldés `OrderEvent` (EMAIL), a már elküldött levelet nem küldi újra; hiba naplózva, nem dobja el a rendelést.
- Teszt: unit (sablon), DB (esemény + duplikáció-védelem, kártyás fizetés után levél), e2e (utánvétes rendelés → EMAIL esemény, a megfelelő nyelvű tárggyal).

### S1.9 – Vásárlói fiók
Állapot: kész
- Domain: `src/domain/account.ts` – regisztráció, jelszó (min. 10 karakter, nem egyezhet az e-maillel), profil és cím ellenőrzése (a `romania.ts` szabályaival); unit teszt előbb.
- Belépés: második Auth.js példány a vásárlóknak (`/api/account/auth`, külön süti és JWT-só, így az admin-token nem érvényes vásárlóként); regisztráció bcrypt-tel, hozzájárulás-napló (TERMS/PRIVACY), korlátozott próbálkozás; jelszó-visszaállítás egyszeri, hash-elt, 1 órás tokennel és e-mailben küldött linkkel (mindig ugyanaz a válasz, nem árulja el, hogy létezik-e a cím); belépéskor vendégkosár-összefésülés.
- Fiók oldalak (`/cont/...`, `/hu/fiok/...`): áttekintés, rendelések (állapot, követési link, részletek), címek (felvétel/szerkesztés/törlés, alapértelmezett), kedvencek, beállítások (név, telefon, nyelv, hírlevél), GDPR-adatletöltés (JSON) és törlési kérelem. A kedvenc-szív a termékoldalon, „Mută la favorite” a kosárban.
- Pénztár: bejelentkezve előtölti a nevet, telefont, alapértelmezett címet, és a rendelés a fiókhoz kötődik; vendégvásárlás változatlan.
- Teszt: unit (domain), DB (regisztráció, duplikáció, visszaállítás lejárata/egyszeri használata, kosár-összefésülés, export, törlési kérelem), e2e (regisztráció → rendelés → megjelenik a fiókban; védett oldalak átirányítanak; kedvencek; jelszó-visszaállítás).

### S1.10 – Admin termékek
Állapot: kész
- Domain (teszt előbb): `src/domain/margin.ts` – költség HUF-ból bani-ba egész számokkal (árfolyam mikro-RON/HUF), eladási ár az árrésből (,99 kerekítés), tényleges árrés, minimum árrés figyelmeztetés; `src/domain/product-form.ts` – az űrlap ellenőrzése (cikkszám, ár, régi ár > ár, 3 nyelvű név/slug, csomagolás-sorok, GPSR).
- Szerver: `src/server/admin/products.ts` – lista (keresés, állapot, kategória, készlet, rendezés, lapozás), mentés egy tranzakcióban (termék + 3 fordítás + kategóriák + tulajdonságok + csomagolás + variánscsoport), ártörténet árváltozáskor, naplózás (AuditLog), tömeges műveletek (állapot, ár %, kategória, archiválás); a slug egyedisége nyelvenként.
- Képek: feltöltés (jpg/png/webp, bájt-ellenőrzés, 5 MB), sorrend, RO alt-szöveg, törlés; a fájlok `UPLOAD_DIR`-ben, a `/files/...` útvonalon szolgálva.
- UI: `/admin/products` (lista szűrőkkel, tömeges műveletekkel), `/admin/products/new` és `/admin/products/[id]` fülekkel (alap, leírás RO|HU|EN, tulajdonságok, képek, árazás + árrés-kalkulátor, készlet, SEO, beszállító, jogi/GPSR + EPR); HU/EN admin szövegek.
- Teszt: unit (margin, űrlap), DB (mentés, slug-ütközés, ártörténet, tömeges műveletek, lista), e2e (termék felvitele adminból → megjelenik a boltban ro/hu/en nyelven; operátor is eléri).

### S1.11 – Admin CSV import/export
Állapot: kész
- Domain (teszt előbb): `src/domain/csv.ts` – RFC 4180 értelmező (idézőjel, sortörés cellában, BOM, `,` / `;` felismerése) és író (`;`, BOM az Excelnek; képlet-injekció elleni `'` előtag a szöveges cellákban); `src/domain/product-import.ts` – mezőlista (`sku`, `name_ro|hu|en`, `slug_*`, leírások, SEO, ár, kategóriakulcsok `|`-val, csomagolás `anyag:gramm|…`, beszállítói és GPSR mezők …), fejléc → mező automatikus leképezés, sor → `ProductFormInput`.
- Szerver: `src/server/admin/product-import.ts` – `runImport` (próbafuttatás vagy éles): SKU szerint létrehoz/frissít (üres cella a meglévő értéket nem törli), ugyanazt a `validateProductForm` + `saveProduct` útvonalat használja, sorszámos hibalistát ad; `exportProductsCsv` a lista szűrőivel. Limit: 2000 sor, 4 MB.
- UI: `/admin/products/import` (fájl → oszlop-leképezés legördülőkkel → próbafuttatás → import; hibás sorok táblázata), „Import” és „CSV export” gomb a listán, sablon letöltése; route `/api/admin/products/export`.
- Teszt: unit (csv, import-leképezés), DB (20 termékes tesztfájl hibátlan importja, frissítés, hibás sorok listája, próbafuttatás nem ír, export–import körút), e2e (feltöltés → próbafutás → import → a termék a boltban).

### S1.12 – Admin kategóriák és tulajdonságok
Állapot: kész
- Domain (teszt előbb): `src/domain/category-form.ts` – kategória-űrlap ellenőrzése (kulcs, román név kötelező, slug, max. 3 szint), áthelyezés szabályai (nincs ciklus, mélységkorlát), testvérek sorrendjének újraszámolása; `src/domain/attribute-form.ts` – tulajdonság-űrlap (típus, mértékegység csak számhoz, nyelvenkénti név, választólista-értékek egyedi kulccsal, szín hex).
- Szerver: `src/server/admin/categories.ts` (fa termékszámmal, mentés tranzakcióban: fordítások + attribútumkészlet + látszik a menüben/engedélyezett, slug egyedi a testvérek között nyelvenként, áthelyezés/sorrend, törlés csak üresen, kép feltöltés/törlés) és `src/server/admin/attributes.ts` (lista, mentés értékekkel és fordításokkal, sorrend, törlés védelem a seedelt `productField` tulajdonságokra); minden írás `AuditLog`.
- UI: `/admin/categories` (fa: húzd-és-ejtsd + billentyűzettel elérhető fel/le/beljebb/kijjebb gombok), `/admin/categories/new|[id]` (alap, RO|HU|EN név/slug/leírás/SEO, kép, szűrő-attribútumkészlet), `/admin/attributes` + `new|[id]` (típus, értékek nyelvenként, szűrhető, sorrend); HU/EN admin üzenetek.
- Teszt: unit (két domain modul), DB (mentés, slug-ütközés testvérek közt, áthelyezés/ciklus, törlés védelem, attribútumkészlet → a bolt szűrői követik), e2e (kategória felvétele, áthelyezés gombbal, attribútum hozzárendelése → a szűrő megjelenik a boltban; operátor eléri).

### S1.13 – Admin rendelések
Állapot: kész
- Domain (teszt előbb): `src/domain/order-state.ts` – állapotgép (SPEC 5.5): megengedett átmenetek táblázata + őrfeltételek (kártyás rendelés csak kifizetve igazolható vissza, `SHIPPED` követőszám nélkül nem lehetséges, kézbesített/lezárt/lemondott rendelés nem mondható le), `allowedTransitions(order)`, `canTransition`; `decideRefund` (visszatéríthető összeg, `PARTIALLY_REFUNDED`/`REFUNDED`, teljes visszatérítés `RETURN_IN_PROGRESS`-ből → `REFUNDED`); `order-list.ts` – lista-szűrők ellenőrzése (állapot, fizetés, dátum, szöveg), URL-paraméterek.
- Fizetési adapter: `PaymentProvider.refund()` (Stripe `refunds.create`, idempotencia-kulccsal; mock ugyanígy), unit tesztek a hamis klienssel.
- Szerver: `src/server/admin/orders.ts` – lista (szűrés/rendezés/lapozás, a rendelés számára, e-mailre, névre, telefonra keres), részletek időréteggel, `changeOrderStatus` (versenyhelyzet ellen `updateMany where status = régi`, `OrderEvent` + `AuditLog`, időbélyegek), követőszám rögzítése (→ `SHIPPED` + `order_shipped` e-mail, későbbi módosításnál újraküldés), lemondás (`order_cancelled` e-mail), belső megjegyzés, visszatérítés (Stripe adapteren át, részleges is), e-mail újraküldése, CSV export; `src/server/admin/search.ts` – globális keresés (rendelések, termékek, vásárlók).
- UI: `/admin/orders` (szűrősáv, táblázat, lapozás, CSV), `/admin/orders/[id]` (tételek, összegek, címek, fizetés, műveleti panel az engedélyezett átmenetekkel, követőszám űrlap, visszatérítés, megjegyzés, idővonal), felső sáv keresője → `/admin/search`; HU/EN üzenetek. A beszállítónak továbbítás az S1.15, a számla az R3, a visszaküldések/vásárlók az S2.9 része.
- Teszt: unit (állapotgép minden átmenetre, tiltottak; visszatérítés; szűrők; Stripe refund), DB (átmenet + esemény + e-mail, versenyhelyzet, tiltott átmenet nem ír, követőszám, lemondás, visszatérítés mockkal, keresés), e2e (operátor: rendelés megnyitása, igazolás → követőszám → kézbesítve; lemondás; kártyás visszatérítés; keresés).

### S1.14 – Admin beállítások
Állapot: kész
- Domain (teszt előbb): `src/domain/settings-form.ts` – szakaszonkénti ellenőrzés és átalakítás: bolt + eladó adatai (márka, domain, kapcsolat, adószám, EU adószám/EX, EPR), áfa (mód, kulcs %→bps, nyelvenkénti megjegyzés), árazás + árfolyam (árrés, minimum, kerekítés, költségalap, BNR/kézi), szállítási mód (ár, ingyenes küszöb, utánvétdíj, napok, zárási idő, nyelvenkénti név), fizetési mód (be/ki, díj), kabinméret-sor, e-mail (SMTP, feladó, másolat), Stripe-kulcsok, ünnepnapok és „korlátozott készlet” küszöb; `src/domain/bnr.ts` – a BNR napi XML értelmezése (fixture-rel tesztelve).
- Szerver: `src/server/admin/settings.ts` (olvasás/írás, minden írás `AuditLog`, a titkok AES-GCM-mel titkosítva és soha nem mennek vissza a kliensre), `src/server/fx.ts` (BNR-lekérés adapteren át + kézi árfolyam, `getPricingSettings` ezt használja), `src/server/store-settings.ts` (márka/domain/kapcsolat az adminból, env tartalék); az e-mail- és fizetési adapter a beállításokból (adminban megadott SMTP/Stripe) építkezik, env tartalékkal; ünnepnapok és küszöb a szállítási becslésben / készletjelzésben.
- UI: `/admin/settings` (csak Tulajdonos) fülekkel: Bolt és eladó, Áfa, Szállítás és fizetés, Árazás és árfolyam, Kabinméretek, E-mail; HU/EN üzenetek; a titkos mezők „beállítva / csere” jelzéssel.
- Teszt: unit (minden validátor, BNR XML), DB (mentés + audit, titkosítás: nyers érték nincs az adatbázisban és a kliensnek szánt nézetben, **áfa-mód váltása csak az új rendelésekre hat**, ünnepnap eltolja a kézbesítést, kézi árfolyam hat az árrésre, kabinméret CRUD), e2e (tulajdonos módosítja az eladó adatait és a szállítási díjat → látszik a boltban; az operátor nem éri el).

### S1.15 – Beszállítói továbbítás (Manual + Email adapter)
Állapot: kész
- Domain (teszt előbb): `src/domain/supplier.ts` – `ForwardOrderPayload` építése a rendelésből (csak szállítási cím és tételek, számlázási/céges adat nincs), rendelőlap CSV (`;`, BOM, képletvédelem) és szöveges levél, újrapróbálási ütemezés (5 próba, exponenciális: 1 perc → 10 → 1 óra → 6 óra), továbbíthatóság (CONFIRMED, még nincs `supplierForwardedAt`, kártyás csak fizetve), készlet-CSV (SKU;mennyiség) ellenőrzése soronként.
- Szerver: `src/server/suppliers/` – `SupplierAdapter` interfész (SPEC 6.1), `ManualAdapter` (rendelőlap készül, letölthető), `EmailAdapter` (levél a beszállítónak az e-mail adapteren át), `getSupplierAdapter()` az `IntegrationConnection(SUPPLIER)` sorból; `forward.ts` – idempotens továbbítás (`updateMany` zárolás: egyszerre egy futás, `supplierForwardedAt` után soha többé), siker → `FORWARDED` + `supplierExternalId` + idővonal, hiba → `forwardAttempts`, `forwardError`, `nextForwardAt`; 5 hiba után „sikertelen” jelzés az irányítópulton; `stock-import.ts` – CSV-s készletfrissítés (`supplierStock`, `supplierStockSyncedAt`, ismeretlen SKU a jelentésben); `integrations.ts` – kapcsolat mentése/tesztje, futásnapló (`IntegrationRun`/`Log`).
- Worker: `pg-boss` helyett (nincs extra függőség, a Postgres a sor) DB-alapú ütemező `src/worker/`: percenként lekéri a továbbítható rendeléseket (ha az automatikus mód be van kapcsolva), napi BNR-frissítés; a döntés a PROGRESS-ben.
- UI: `/admin/integrations` (csak Tulajdonos): Beszállító kártya (mód: Kézi/E-mail, beszállítói e-mail, automatikus továbbítás be/ki, kapcsolat tesztelése, készlet CSV feltöltés, utolsó futások + hibák); a rendelés oldalán „Továbbítás a beszállítónak” gomb, rendelőlap letöltése, hiba-jelzés; irányítópult jelzés a sikertelen továbbításokról. HU/EN üzenetek.
- Teszt: unit (payload, CSV, backoff, készlet-CSV), DB (fizetett rendelés → e-mail a beszállítónak → FORWARDED; dupla/párhuzamos továbbítás egyszer fut; hibánál újrapróbálás ütemezése, 5. hiba után leáll; kártyás kifizetetlen nem továbbítható; CSV-import), e2e (tulajdonos beállítja az e-mail módot, operátor továbbít egy rendelést, rendelőlap letölthető; operátor nem éri el az Integrációkat).

### S1.16 – Jogi minimum
Állapot: kész
- Domain (teszt előbb): `src/domain/legal.ts` – oldaltörzs-tisztító (csak p/em/strong/br/h2/h3/ul/ol/li/a, biztonságos hivatkozás), hozzájárulás-szabályok (`trackingAllowed`, Consent Mode v2 `consentModeUpdate`, a naplóba kerülő hozzájárulások), elállási űrlap ellenőrzése, letölthető elállási minta; `validateTrackingForm` (GA4 `G-…`, Meta Pixel szám) a `settings-form.ts`-ben.
- Statikus oldalak: `/pagini/[slug]` (hu: `/oldalak`, en: `/pages`) az adatbázisból (`Page`/`PageTranslation`), nyelvenként lefordított slug, hu/en tetején „A román változat az irányadó.”, törzs csak tisztítva jelenik meg; jogi szöveg csak helyőrző („[JOGÁSZ TÖLTI KI]”); kapcsolat-oldal az eladó/kapcsolati adataival; `formular-de-retragere`: online elállási űrlap + letölthető minta.
- Cookie-consent: teljes banner (szükséges / statisztika / marketing, „Beállítások”), a lábléc és a cookie-oldal újranyitja; a döntés cookie-ba és a naplóba (`ConsentLog`: mikor, mire, a banner pontos szövege, nyelv) kerül `/api/consent`-en át; Consent Mode v2 (alapból minden `denied`); GA4 és Meta Pixel csak hozzájárulással és csak ha az admin (Beállítások → Bolt) megadta az azonosítót.
- Hozzájárulás-napló: a pénztár a feltételek elfogadását (és a hírlevelet) is naplózza; lábléc: eladó adatai az adminból (név, cím, adószám, EU/EX azonosító), ANPC-helyőrző.
- Teszt: unit (tisztító, hozzájárulás-szabályok, elállási űrlap, tracking-ID), DB (consent-napló, elállás: e-mail + rendelés-esemény, pénztár-napló), e2e (banner → döntés → napló; **hozzájárulás nélkül nem töltődik követőkód**, elfogadás után igen; statikus oldal 3 nyelven helyőrzővel; elállási űrlap beküldése).

### S1.17 – SEO
Állapot: kész
- Domain (teszt előbb): `src/domain/seo.ts` – hreflang-leképezés (`ro-RO`, `hu-RO`, `en`, `x-default` → román; csak a lefordított nyelvek), „lefordított-e” szabály (név + leírás kell), sitemap- és sitemap-index XML (escape, alternates), `robots.txt` szöveg, átirányítás-ellenőrzés (`validateRedirect`: útvonal, nem admin/api, nem önmagára, nem hurok, 301/302/307/308) és `resolveRedirect` (láncot követ, hurkot jelez).
- Szerver: `src/server/seo/{sitemap,redirects}.ts` (sitemap nyelvenként: ro = minden aktív termék/kategória/oldal; hu/en = csak lefordított), 30 mp-es gyorsítótár az átirányításokra; `app/sitemap.xml` (index), `app/sitemaps/[file]` (`ro.xml|hu.xml|en.xml`), `app/robots.txt`.
- Oldalak: hreflang + canonical a főoldalon, kategóriákon, termékeken, statikus oldalakon (nem lefordított hu/en oldal: canonical a románra + noindex); Open Graph (webhely, nyelv, kép) a layoutban és az oldalakon; kosár/pénztár/fiók/rendelés/keresés noindex; Organization/WebSite JSON-LD a főoldalon.
- Átirányítás-kezelő: `proxy.ts` a `Redirect` táblából (találati szám), admin oldal `/admin/redirects` (lista, új, törlés, hurok/duplikáció elleni védelem, audit; `content` terület), hu/en admin szövegek.
- Teszt: unit (seo.ts), DB (sitemap csak lefordított hu/en alatt, átirányítás mentés/hurok/hit), e2e (sitemap index + nyelvenkénti sitemap, robots, hreflang a terméken, 301 átirányítás a proxyn át, admin átirányítás létrehozása).

### S1.18 – Élesítés
Állapot: kész
- Domain (teszt előbb): `src/domain/backup.ts` (mentésfájl-név és -felismerés, 30 napos megőrzés: melyik törlendő, az utolsó mindig marad) és `src/domain/env-check.ts` (éles `.env` ellenőrzése: kötelező kulcsok, alapértelmezett jelszó/localhost tiltása, kulcs hossza, https APP_URL).
- Mentés: `src/server/backup.ts` (`pg_dump -Fc` a `BACKUP_DIR`-be, lemezre írás ideiglenes néven + átnevezés, megőrzés, lista), worker napi job (az utolsó mentés >24 óra → új), admin Beállítások → új „Mentés” fül (utolsó mentés ideje, fájllista, kézi mentés gomb; csak Tulajdonos); `scripts/restore.sh` + README visszaállítási útmutató; DB-teszt: mentés → visszaállítás üres adatbázisba → sorok egyeznek.
- Docker/Caddy: `backups` kötet az app/worker alatt, a Dockerfile `postgresql-client-16`-ot telepít (PGDG), az app portja csak `127.0.0.1`-re kötve (különben megkerülné a Caddyt), Caddy: `X-Forwarded-For` felülírása a valódi kliens-IP-vel, biztonsági fejlécek; `pnpm check:env` + `scripts/deploy.sh` futtatja; README: új VPS-re telepítés lépésről lépésre, frissítés, mentés/visszaállítás.
- Minőség: `@axe-core/playwright` e2e (főoldal, kategória, termék, kosár, pénztár, belépés – nincs kritikus/súlyos hiba), Lighthouse mobil kör az éles buildre (≥ 85), eredmény a PROGRESS-ben.
- Teszt: unit (backup, env-check), DB (mentés–visszaállítás), e2e (admin mentés fül: kézi mentés; a11y).

### S2.1 – Akciók
Állapot: kész
- Domain (teszt előbb): `src/domain/promotion.ts` – aktív-e (kezdés bezárólag, vége kizárólag), akciós ár (% bázisponttal vagy fix ár, egész számok, csak ha tényleg olcsóbb), a legjobb akció kiválasztása, `saleState` (ár + áthúzott ár + jelvény + visszaszámláló vége), célzás (termék / kategória és alkategóriái / variánscsoport), `effectivePriceHistory` (alapár-előzmény + akcióablakok → a ténylegesen érvényes ár története, egymás utáni azonos árak összevonva) az Omnibus „legalacsonyabb ár az elmúlt 30 napban” számításhoz (a meglévő `lowestPriorPrice`-szal).
- Szerver: `src/server/promotions.ts` (`resolveSalePrices`: az aktív akciók egy lekérdezéssel, kategória-szülők, variánscsoport-kód); bekötés: kártyák (`loadCards`: ár, áthúzott ár, % és akciós jelvény), főoldali „Promoții” blokk (az akciós termékek kerülnek be), termékoldal (ár, jelvény, visszaszámláló, Omnibus), kosár és rendelés (az érvényes akciós ár kerül a pillanatképbe). Az ár szerinti szűrés/rendezés a törzsárat használja (TODO, ld. Nyitott).
- Admin: `/admin/promotions` – lista (állapot: ütemezett / aktív / lejárt), új/szerkesztés/törlés (név és jelvényszöveg nyelvenként, % vagy fix ár, kezdés/vége, visszaszámláló be/ki, célzás: SKU-k, kategóriák, variánscsoport-kódok), validátor `src/domain/promotion-form.ts`, audit.
- Seed: egy ütemezett és egy aktív demó akció. Teszt: unit (promotion, promotion-form), DB (feloldás, kosár/rendelés ára, akció magától indul és lejár az idővel, Omnibus), e2e (admin létrehoz → bolt kártyán/termékoldalon megjelenik jelvénnyel, visszaszámlálóval, áthúzott árral).

- Mit: kuponok (%, fix RON, ingyenes szállítás; minimum kosárérték, érvényesség, összes/vásárlónkénti limit, termék/kategória szűkítés, kombinálhatóság). Sorrend: akciós ár → mennyiségi → kupon → hűségpont → szállítás/utánvét.
- Domain (teszt előbb): `src/domain/coupon.ts` (kód normalizálás, `evaluateCoupon`), `src/domain/pricing.ts` (`discountedTotals`, a sorrend és a plafonok), `src/domain/coupon-form.ts` (admin űrlap-validáció); `checkoutTotals` a `discountedTotals`-ra épül.
- Szerver: `src/server/coupons.ts` (betöltés, használat-számlálás, kosár-kiértékelés), kosár `couponCode` + alkalmazás/eltávolítás action (rate limit), `getCartView` kuponnal, `placeOrder`: újraellenőrzés zárolt kuponsorral, `CouponRedemption`, rendelés pillanatkép; lemondáskor a beváltás visszavonva.
- Felület: kosár kuponmező + összegző sor, pénztár összegző; admin Marketing → Kuponok (lista, szerkesztő, használat); hu/en/ro szövegek.
- Teszt: unit (coupon, pricing, coupon-form), DB (limitek, vásárlónkénti limit, rendelés pillanatkép, kombinálhatóság), e2e (kosár → pénztár kuponnal, admin létrehozás); képernyőképek.

- Mit: kosárérték-alapú (mennyiségi) kedvezmény: sávok lejben + %, a legmagasabb elért sáv az egész kosárra; a termékoldalon táblázat, a kosárban „még X lej a következő sávig" jelzés és sor az összegzőben; admin Marketing → Mennyiségi kedvezmény (sávok szerkesztése, be/ki).
- Domain (teszt előbb): `src/domain/volume-discount.ts` (aktív sávok, `volumeDiscount`, `nextTier`, `validateTierForm`); `applyCouponToTotals` → a mennyiségi kedvezményt is kezeli (`pricing.ts`).
- Szerver: `src/server/volume-discount.ts` (sávok betöltése), `getCartView` + `placeOrder` + `checkoutTotals` bekötés (a kupon a mennyiségi kedvezmény utáni értéken számol, a nem kombinálható kupon tiltva); admin mentés auditálva.
- Felület: termékoldali sávtáblázat, kosár/pénztár sor és jelzés, admin szerkesztő (sorok hozzáadása/törlése); hu/en/ro szövegek.
- Teszt: unit (sávválasztás, határérték, következő sáv, űrlap), DB (kosár, rendelés pillanatkép, kupon-kombináció), e2e (termékoldali táblázat, kosár küszöb átlépése, admin szerkesztés); képernyőképek.

- Mit: főoldal-szerkesztő adminból: blokkok sorrendezése (fel/le), be/ki, ütemezés (kezdés/vége), új blokk/törlés, blokkonként nyelvenkénti (ro/hu/en) szövegek és beállítások; hero-bannerek (kép, link, ütemezés, szövegek nyelvenként); felső sáv üzenetei ütemezéssel (új `TopbarMessage` tábla, migrációval); ha nincs aktív üzenet, marad az alapértelmezett.
- Domain (teszt előbb): `src/domain/home-block-form.ts` (blokktípusonkénti mezőséma, validáció, config/tartalom összeállítás), `src/domain/topbar.ts` (aktív üzenetek ütemezéssel, nyelvi fallback), `moveInOrder` a sorrendezéshez.
- Szerver: `src/server/admin/homepage.ts` (lista, mentés, mozgatás, törlés, banner CRUD, felső sáv CRUD; audit), `src/server/topbar.ts`; `app/[locale]/layout.tsx` az aktív üzeneteket használja; a főoldal-betöltő (`loadHome`) már adatvezérelt.
- Felület: `/admin/homepage` (blokklista), `/admin/homepage/[id]` (séma-vezérelt szerkesztő + bannerek), `/admin/homepage/banners/[id]`, `/admin/homepage/topbar`; hu/en admin szövegek.
- Teszt: unit (séma-validáció, sorrend, ütemezés), DB (mentés → főoldal betöltés, ütemezés, mozgatás, topbar), e2e (blokk áthelyezése látszik a főoldalon, román szöveg szerkesztése, felső sáv üzenet); képernyőképek.

- Domain `src/domain/loyalty.ts` (+tests): config from settings (earn 2%, 1 pt = 0.10 RON, min redeem, max % of cart, 14-day hold, expiry months, registration bonus), earn/redeem maths, FIFO ledger state (pending / available / expired-to-record), order revert rules.
- Server `src/server/loyalty.ts`: idempotent accrue (pending) on order placement/payment, release on delivery + 14 days, expiry, redeem inside the place-order transaction (account row lock), revert on cancel, manual adjustment with reason; worker job releases + expires daily.
- Cart: points box for signed-in customers (`pointsToRedeem` on the cart, discount step 4 in `discountedTotals`), checkout line, order snapshot (`pointsDiscountBani`, `pointsRedeemed`, `pointsEarned`); product page "Câștigi {X} puncte".
- Account: balance + history page (shop i18n); admin `/admin/loyalty`: program settings, accounts list, ledger with manual adjustment, open liability in RON.
- Tests: unit (loyalty domain, pricing), DB (lifecycle incl. cancel/return revert, expiry, race on redeem), e2e (earn -> pending, redeem in cart + checkout, admin adjustment); screenshots S2.5.

- Domain: `src/domain/newsletter.ts` – e-mail normalisation reuse, `nextSubscriptionStep(status)` (new / pending → send confirmation, active → silent no-op, unsubscribed → restart), HMAC-free unsubscribe token helpers live on the server; `isAbandonedCartDue` (delay hours, max age, once per cart, 3-day gap); `newsletterCsv` rows; `NewsletterProvider` adapter interface + storage-only default. Unit tests first.
- Domain: `src/domain/newsletter-email.ts` renders the confirmation and the abandoned-cart e-mail (same frame as the account e-mails, unsubscribe link in the marketing one); messages in `messages/email/{ro,hu,en}.json`.
- Server: `src/server/newsletter.ts` – `requestSubscription` (PENDING + hashed token + confirmation mail, never reveals whether the address exists), `confirmSubscription`, `unsubscribe` (HMAC token per subscriber, no schema change), `syncCustomerOptIn`, `runAbandonedCartPass` (opted-in customers only: active subscriber + signed-in cart); worker job every 15 min.
- Storefront: footer form + homepage `newsletter` block (client form, rate-limited server action, always the same "check your inbox" answer); public pages `/newsletter/confirm` and `/newsletter/unsubscribe` (noindex); registration, checkout and account opt-ins start the same double opt-in flow.
- Admin: `/admin/newsletter` – counts, status filter + search, abandoned-cart delay setting (0 = off), CSV export (`/api/admin/newsletter/export`, audited, formula-safe).
- Tests: unit; DB tests for subscribe/confirm/unsubscribe/abandoned pass; e2e: subscribe in footer → mail → confirm → active → admin list + export; screenshots S2.6.

- Schema (migration): `Order.reviewRequestedAt`, `Review.rewardedAt`, unique `Review.orderItemId` (one review per purchased line). No other change; `Review.reply` and the statuses already exist.
- Domain: `src/domain/review.ts` – form validation, rating summary (average to 1 decimal, count, distribution), request timing (`isReviewRequestDue`: delivered N days ago, once, not older than 60 days), config (`requestDelayDays` 7, `bonusPoints` 0). `review-email.ts` renders the request mail. Unit tests first.
- Server: `signed-token.ts` (HMAC link tokens, newsletter unsubscribe reuses it); `src/server/reviews.ts` – verified-purchase submit (delivered order line + signed token, one per line, guests included), approved lists/summaries/card ratings, moderation (approve/reject/reply, audited, bonus points granted once on approval), `runReviewRequestPass` (worker job every 30 min, claims with `updateMany`).
- Storefront: stars on cards (`loadCards`) and product page (summary + list + shop reply, `aggregateRating` JSON-LD), `/review?token=` write page (ro `/recenzie`, hu `/ertekeles`), "write a review" links on delivered orders in the account.
- Admin: `/admin/reviews` – status filter (pending first), approve / reject / reply, settings (request delay, bonus points); demo reviews in the seed.
- Tests: unit; DB tests (verified purchase only, one per line, moderation, bonus once, request pass once, ratings); e2e: request link → write → moderate → stars on card and product page; screenshots S2.7.

- Domain: `src/domain/feeds.ts` – `FeedProduct`, Google Merchant XML (RSS 2.0, `g:` fields, regular price + `sale_price`), Meta catalog CSV, compari.ro XML, XML/CSV escaping (control characters stripped, descriptions as plain text within the limits), `feedIssues` (missing image/description/brand/identifier, SVG image, long title) – unit tests first, outputs re-parsed with an XML parser and a CSV parser in the tests.
- Server: `src/server/feeds.ts` – loads active products per language (only those translated into that language, like the sitemap), sale prices from the promotions, availability from stock, absolute image URLs, category path; feed token (random, shown in admin, regenerable and audited), per-feed on/off, last-fetch time.
- Route: `app/api/feeds/[file]/route.ts` – `google.xml`, `meta.csv`, `compari.xml`, `?lang=ro|hu|en`, token compared in constant time; wrong token or disabled feed = plain 404; `noindex`, short cache; `/api/feeds` stays out of robots.
- Admin: `/admin/feeds` – per feed: URL per language (with token), on/off, product counts and the list of products with problems; regenerate token.
- Tests: unit; DB tests (inclusion rules, sale price, stock, token, per-language); e2e: token/404 rules, valid XML/CSV, admin page; screenshots S2.8.

### S2.9 – Admin vásárlók és visszaküldések (RMA)
Állapot: kész
- Domain (teszt előbb): `src/domain/rma.ts` – visszaküldés állapotgépe (igényelve → jóváhagyva → megérkezett → visszatérítve; elutasítás), visszaküldhető mennyiség tételenként (a nem elutasított igények levonásával), űrlap-ellenőrzés, javasolt visszatérítés, a pontvisszavonás aránya részleges visszatérítésnél; `src/domain/customer-admin.ts` – összes költés (csak teljesített, nem lemondott rendelések, a visszatérítés levonásával), címkék, lista-szűrők.
- Szerver: `src/server/admin/returns.ts` (igény rögzítése kézbesített rendelésre → rendelés „Visszaküldés folyamatban”; állapotváltás versenyhelyzet ellen feltételes frissítéssel; visszatérítés: kártyánál a fizetési adapteren át, utánvétnél kézi rögzítéssel; a pontok visszavonása teljes visszatérítésnél `reverseOrderPoints`, részlegesnél arányosan; ha nincs nyitott igény, a rendelés visszalép „Kézbesítve”-re; minden írás `OrderEvent` + `AuditLog`), `src/server/admin/customers.ts` (lista szűréssel/lapozással, adatlap, címkék, GDPR export JSON + anonimizálás a hírlevél-sor törlésével).
- UI: `/admin/returns` + `/admin/returns/[id]`, visszaküldés felvétele a rendelés oldalán, `/admin/customers` + `/admin/customers/[id]`, `/api/admin/customers/[id]/export`; HU/EN üzenetek.
- Teszt: unit (két domain modul), DB (teljes lánc: igény → jóváhagyás → megérkezett → visszatérítés mockkal → pontok visszavonva; részleges; COD; túl sok mennyiség; versenyhelyzet; vásárlói lista/költés; anonimizálás), e2e (operátor felvesz egy visszaküldést és végigviszi; vásárlói adatlap, címke, export), képernyőképek.

### S3.1 – FeedAdapter (készlet és ár URL-ről)
Állapot: kész
- Domain (teszt előbb): `src/domain/supplier-feed.ts` – feed-beállítás űrlap-ellenőrzése (formátum CSV/XML, elválasztó, XML elemút, SKU/készlet/ár mezők, nettó/bruttó, időköz, „hiányzó = 0”), URL-ellenőrzés (https/http, éles módban nem lehet belső cím), a feed értelmezése (CSV oszlopnévvel, XML pontozott úttal és `@attribútummal`; sorhibák jelentve, nem végzetesek), esedékesség.
- Szerver: `src/server/suppliers/feed.ts` (FeedAdapter: időkorlátos, méretkorlátos, kézi átirányításkezelésű letöltés; `testConnection`, `fetchStock`, `fetchPrices`; a rendelés-továbbítás a kézi lapra esik vissza), `feed-sync.ts` (letöltés → párosítás beszállítói vagy saját SKU szerint → készlet és beszállítói HUF ár frissítése → futásnapló, párosítatlan és hiányzó SKU-lista); az URL és az opcionális fejléc titkosítva tárolódik, sehol nem jelenik meg (csak a gazdagép).
- UI: Integrációk → Beszállító: új „CSV/XML feed” mód, mezőleképezés, időköz, „Szinkron most” gomb, párosítatlan/hiányzó SKU-k listája; a worker időközönként szinkronizál; HU/EN üzenetek.
- Teszt: unit (értelmezés, ellenőrzés), DB (helyi tesztszerverről: készlet frissül és az elérhetőség változik, ár frissül, párosítatlan lista, hiányzó = 0, hibás feed nem ront, titkosított URL), e2e (feed beállítása, szinkron, lista), képernyőképek.

### S3.2 – Shoprenter API adapter
Állapot: kész
- Terv: domain (`src/domain/shoprenter.ts`, teszt előbb: shopName/konfig ellenőrzés, token-bucket 3/mp, 429 visszalépés, termék/rendelés/állapot/webhook leképezés, mezőleképezés konfigurálható; bizonytalan mezők `TODO(verify-shoprenter-field)`).
- Szerver: `shoprenter.ts` (kliens: token lekérés + lejárat előtti megújítás, kliensoldali token-bucket, 429/401 kezelés; adapter: testConnection, fetchStock, fetchPrices, forwardOrder idempotensen, fetchOrderStatus, handleWebhook), `shoprenter-sync.ts` (készlet/ár szinkron a feed-szinkron párosításával, állapot-visszacsatolás lekérdezéssel + SHIPPED áttérés követőszámmal és e-maillel), `/api/webhooks/shoprenter` (titok ellenőrzése, idempotencia `ProcessedWebhookEvent`).
- Titkok: `encryptedCredentials` egységes `{feed?, shoprenter?}` tároló (régi feed formátum olvasható marad).
- Mock szerver: `test/mocks/shoprenter/server.ts` (token, termékek, rendelés, 429 és 401 injektálás, kérésnapló) – DB teszt, e2e és képernyőkép is ezt használja.
- Admin: „Shoprenter API” mód (bolt neve, client id/secret írható-csak, webhook titok + URL, gyakoriság, mezőleképezés), Kapcsolat tesztelése, Szinkron most; worker: készletszinkron + állapotlekérdezés.
- Tesztek: unit (domain, kliens token/429), DB (mock szerverrel: továbbítás, készlet, állapot→SHIPPED, webhook), e2e (mód mentése, teszt, szinkron); képernyőkép S3.2.

### S3.3 – Számlázó adapter
Állapot: kész
- Terv: domain (`src/domain/invoicing.ts`, teszt előbb: számlatervezet a rendelés pillanatképéből – tételek, kedvezmény-, szállítás-, utánvétdíj-sorok, a sorok összege = a rendelés végösszege; áfa-bontás áfa-módonként, magyar–román megjegyzés az áfa-módhoz; konfig-ellenőrzés).
- Szerver: `InvoicingAdapter` (testConnection, createInvoice, cancelInvoice, getPdf); `NoopAdapter` (kézi számlázás: csak jelöli a rendelést), `SzamlazzHuAdapter` (Agent XML) és `BillingoAdapter` (v3 JSON) vázként, közös mock szerverrel (`tests/mocks/invoicing`); hitelesítő adat titkosítva (`INVOICING` kapcsolat); kiállítás/sztornó idempotensen (foglalás feltételes frissítéssel), idővonal-esemény, napló, PDF-letöltés, a számla e-mailben a vásárlónak (PDF melléklettel, ha van).
- Admin: Integrációk → „Számlázó” kártya (szolgáltató, API kulcs írható-csak, számlablokk/előtag, Kapcsolat tesztelése), rendelés oldalon számla panel (Kiállítás / Sztornó / PDF).
- Adatmodell: `Order.invoiceIssuedAt`, `Order.invoiceCancelledAt` (migráció).
- Tesztek: unit (domain), adapter unit mockkal, DB (kiállítás, kétszeri kiállítás, sztornó, hibás szolgáltató), e2e (beállítás + kiállítás + PDF); képernyőkép S3.3.

### S3.4 – Irányítópult
Állapot: kész
- Terv: domain (`src/domain/dashboard.ts`, teszt előbb): időszakok a bolt időzónájában (ma, 7 nap, 30 nap, idén), KPI-k (bevétel a visszatérítések nélkül, rendelésszám, átlagos kosárérték – egész bani), napi grafikon-sorozat (30 nap, hiányzó napok nullával), **adózási határfigyelő** (EUR/RON/HUF összeg az árfolyammal, százalék tizedre, 80% sárga / 95% piros) és a teendő-számlálók szabályai.
- Szerver: `src/server/admin/dashboard.ts` (rendelések az időszakra, árfolyam a beállított forrásból – BNR vagy kézi –, teendők: megerősített/új, továbbításra váró, sikertelen továbbítás és szinkron-futás, alacsony készlet, moderálásra váró értékelés); határértékek beállításként (`tax.*` kulcsok, alapértékekkel) – nincs beégetve.
- Admin: Irányítópult (KPI-kártyák időszakonként, SVG oszlopdiagram, teendők hivatkozásokkal, határfigyelő sávokkal), Beállítások → Áfa fül: „Adózási határértékek” kártya.
- Tesztek: unit (időszakok DST-nél, KPI, grafikon, határfigyelő százalék és színek), DB (összesítés ismert tesztadatokkal), e2e (irányítópult + határérték mentése); képernyőkép S3.4.

### S3.5 – Riportok
Állapot: kész
- Terv: domain (`src/domain/reports.ts`, teszt előbb): hónap/időszak a bolt időzónájában, **EPR csomagolási riport** (anyagonként gramm → kg, egész számokkal, termékenkénti részletezéssel, a hiányzó csomagolási adat jelzésével), értékesítés termékenként és kategóriánként, árrés (eladás nettó RON vs. beszállítói költség HUF átváltva), hűségpont-kötelezettség, kuponhasználat, havi forgalom halmozva a határokhoz.
- Szerver: `src/server/admin/reports.ts` (betöltők a rendelések pillanatképeiből – az EPR a rendelési tétel csomagolási pillanatképéből, így visszamenőleg is helyes), CSV útvonal `/api/admin/reports/[report]` (owner, auditnapló).
- Admin: Riportok oldal (`/admin/reports`, owner): fülek (Értékesítés, Árrés, EPR, Hűségpontok, Kuponok, Adóhatár havonta), hónap- vagy dátum-szűrő, táblázatok, CSV letöltés.
- Tesztek: unit (EPR kg ismert adathalmazon, kerekítés, hónaphatárok óraátállításnál, értékesítés, árrés, kötelezettség, kuponok), DB (ismert tesztadat → EPR CSV kg-ok), e2e (riportok megnyitása, EPR CSV letöltés, operátor tiltva); képernyőkép S3.5.

- Domain `src/domain/translations.ts` (+ tests): per-type required fields, `missingLocales`, summary per type (HU/EN gaps; RO is the fallback base).
- Server `src/server/admin/translations.ts`: loaders for products, categories, attributes, options, pages, e-mail templates, homepage blocks, banners, announcement/topbar lines, shipping, payment, coupons, promotions; edit links where an admin editor exists.
- `TranslationProvider` interface + `NoopTranslationProvider` in `src/server/translation/` (+ test); no machine-translate button yet.
- UI: `/admin/translations` (type tabs with counts, list of items with missing locales, link to editor), nav item (area `content`), hu/en messages.
- Admin English: unit guard that every literal `t('…')` key in admin code exists in hu+en; e2e walks every admin page in English and finds no raw keys.
- Tests: unit + DB test of loader, e2e (owner sees missing HU/EN of a seeded product; English UI), screenshots S3.6.

- Dependencies: `pnpm audit` (the `effect` ReDoS via Prisma's config → pin a patched version with a `pnpm.overrides` entry), update patch/minor versions, no high/critical advisory left (prod and dev).
- Security review (OWASP top 10): written checklist `docs/security-review.md`; automated guards: every `app/api/admin/**` handler is behind the admin guard, every server action in `src/server/**-actions.ts` calls a guard, raw SQL only with parameters, no `dangerouslySetInnerHTML` outside the sanitiser, security headers e2e; fix what the review finds.
- Accessibility: extend `e2e/a11y.spec.ts` with axe (WCAG 2.1 A/AA, zero violations of any impact) on storefront pages in ro/hu/en and the main admin pages (hu and en).
- Performance: Lighthouse mobile on a production build (home, category, product, cart); fix what keeps Performance below 90 (target ≥ 90 for Performance, SEO, Best Practices); record the numbers.
- R3 closing summary in PROGRESS.md and chat (what the app does, how to run and deploy, Döntésre vár).

### S4.1 – Ellenőrzés és Docker-próba
Állapot: kész
- Teljes e2e futtatása, hibák/flake-ek javítása.
- `Dockerfile`: `prisma generate` a `tools` és `build` szakaszban; `app/[locale]/layout.tsx` dinamikus, hogy a `next build` adatbázis nélkül is lefusson.
- `e2e-smoke/` + `playwright.smoke.config.ts` + `pnpm test:smoke`: egészség, főoldal, termékoldal, kosár → utánvétes rendelés, admin belépés a futó konténerek ellen.
- `docker-compose.ci.yml` + CI `docker-smoke` job: image build, migrate + seed, `up app worker`, `/api/health`, smoke teszt, pg_dump 16 + első mentés ellenőrzése; a `deploy-staging` ettől függ.
- Itt helyben Docker-rel kipróbálva (a sandbox CA-hoz helyi, nem commitolt felülírásokkal).

### S4.2 – Tartalomszerkesztők
Állapot: kész
- Domain `src/domain/content.ts` (+ teszt): üzenetkatalógus lapítása, `{változó}` kinyerés, felülírás-ellenőrzés (csak a bázisszöveg változói használhatók, ICU/rich kulcsok nem szerkeszthetők, hossz), felülírások rákapcsolása a katalógusra, e-mail-sablon → kulcscsoport, oldal-űrlap ellenőrzés.
- Szerver: `src/server/messages.ts` (felülírások gyorsítótárral → `getShopMessages` a `src/i18n/request.ts`-ben; az e-mailnél `loadEmailTranslator` mindig frissen olvas), `src/server/admin/content.ts` + `content-actions.ts` (oldalak, szövegek mentése, e-mail előnézet a valódi renderelőkkel), audit napló.
- Admin: `/admin/content` (hub), `/admin/content/pages[/id]` (RO/HU/EN fülek, HTML-szerkesztő eszköztárral, élő előnézet, SEO mezők, közzététel), `/admin/content/emails[/sablon]` (kulcsonkénti szerkesztés három nyelven, változók, előnézet iframe-ben), `/admin/content/texts` (bolt fix szövegei névtér + keresés szerint, alapértelmezés visszaállítása); hu/en admin üzenetek.
- Fordítások nézet: az oldalak és az e-mail-sablonok szerkesztőre mutatnak, a „Nincs szerkesztő még” jelzés eltűnik.
- Tesztek: unit (domain + e-mail fordító felülírással), DB (mentés + audit), e2e (oldal szerkesztése → a boltban látszik; fix szöveg felülírása → a boltban látszik; e-mail előnézet a szerkesztett tárggyal; operátor jogosultság); képernyőkép S4.2.

### S4.3 – Jogi kiegészítések
Állapot: kész
- Domain `src/domain/withdrawal.ts` (+ teszt): 14 napos határidő a kézbesítéstől, a bejelentés kimenetele rendelésállapot szerint (szállított/kézbesített → „Visszaküldés folyamatban”, korábbi állapot → csak jegyzet, már visszaküldés alatt/lezárt → nincs változás), határidő-túllépés jelzése; a visszaküldési beállítások űrlap-ellenőrzése.
- Beállítások (`/admin/settings/returns`): visszaküldési cím, nyelvenkénti útmutató (GLS nemzetközi visszaküldés), ki viseli a visszaküldés költségét (alap: vásárló, `TODO(owner-decision)`), ANPC SAL kép (250×50, feltöltés) és hivatkozás.
- Elállás feldolgozása (`src/server/legal/withdrawal.ts`): vendég (rendelésszám + e-mail) és fiók (bejelentkezett vásárló) ugyanazon a magon; állapotváltás, idővonal-bejegyzés, visszaigazoló e-mail a vásárló nyelvén (új levél: `withdrawal_received`, szerkeszthető a Tartalom alatt, előnézettel), értesítés az üzletnek.
- Bolt: jól látható „Retragere din contract” gomb a fiók rendeléslapján; a visszaküldési cím és útmutató az elállási és visszaküldési oldalon; SAL-piktogram a láblécben; elállási tájékoztató a pénztárban.
- Tesztek: unit (határidő, kimenetel, űrlap-ellenőrzés, a három nyelv tartalmazza az elállási jogot/14 napot/költségviselőt), e2e (vendég elállása végigfut és az állapot Visszaküldés folyamatban; fiókból; SAL a láblécben; admin beállítás mentése); képernyőkép S4.3.

- Domain `order-tracking.ts`: `resolveTrackingUrl` (explicit http(s) link wins, else GLS link from a configurable template with `{number}`) + `validateTrackingTemplate`; unit tests.
- Setting `shipping.glsTrackingUrl` (Misc tab, default GLS link, TODO(owner-decision)); used by the order_shipped e-mail, account order page and order list; ship form defaults the carrier to GLS.
- Domain `cod-reconciliation.ts`: `summarizeCod` totals (all / with supplier / received) + unit tests on a known dataset.
- Prisma: `Order.codSettlement` (WITH_SUPPLIER default | RECEIVED) and `codReceivedAt`; migration.
- Server `getCodReport(range)` (delivered COD orders by delivery date) + owner-only audited actions to mark one/many orders received or back with the supplier; new "Utánvét" tab in Reports with CSV.
- Tests: unit (domain), DB test for the report on a known dataset, e2e (tracking link in account, report total, marking), screenshots S4.4.

- Mérés: éles build + Lighthouse 12 mobil (szimulált lassú 4G, 4× CPU), 3 futás oldalanként, medián (főoldal, kategória, termék, kosár); alapérték előbb.
- Kisebb betűfájlok: `scripts/subset-fonts.sh` (latin + csak az ă ő ű ș ț bővítés, ~83 kB a ~205 kB helyett), `src/styles/fonts.ts` ezeket tölti; őr-teszt a méretre.
- Kevesebb induló JS: a mobilmenü-fiók (Radix dialog/accordion/keresés) az első koppintásra töltődik; asztali fejlécrészek (menü, keresés, nyelvválasztó) csak asztali méreten, lustán (`React.lazy` + szerveren renderelt hasonmás); nyelvajánló sáv utólag; `inlineCss` ki (a CSS nem kerül kétszer a HTML-be).
- Tesztek: unit (betűméret-őr), meglévő e2e (menü, nyelvváltó) a lusta cseréhez igazítva; teljes e2e; képernyőképek 390/1440 px (docs/progress/S4.5/).
- Mérés újra, eredmény a PROGRESS.md-ben.

- Domain `src/domain/csp.ts`: `buildCsp({ nonce, dev, mediaOrigins })` (script-src with the per-request nonce and `'strict-dynamic'`, no `'unsafe-inline'` for scripts; Stripe, GA4 and Meta Pixel hosts in frame/connect/img; dev adds `'unsafe-eval'` and websockets) + `newNonce()`; unit tests.
- `proxy.ts`: a fresh nonce per request; CSP on the request (so Next puts the nonce on its scripts) and on the response; storefront and admin pages covered, API and static files not; locale routing and redirects unchanged.
- Remove the weak static CSP from `next.config.ts` for pages (kept for the routes the proxy skips); Caddy needs no change (the app sends the header).
- e2e `csp.spec.ts`: header has a nonce and no `'unsafe-inline'` script source; main storefront and admin pages open with no `securitypolicyviolation` and no CSP console errors; an inline script without the nonce is blocked; consent-gated GA4 and the mock card payment still work.
- Quality gate incl. full e2e; PROGRESS.md notes the remaining `style-src 'unsafe-inline'`.

### S4.7 – Élesítési útmutató
Állapot: kész
- `docs/go-live.md`: magyar, nem fejlesztőknek szóló, lépésenkénti útmutató (VPS, `deploy.sh`, .ro domain, HTTPS, Stripe, SMTP, eladói/GPSR/EPR adatok, számlázó, jogi szövegek helye, mentés/visszaállítás, indulás előtti ellenőrzőlista).
- Tényellenőrzés a kódhoz: `check:env` üzenetek, `/api/health`, seed (`SEED_FORCE`), admin fülek, Stripe-mezők (a publikálható kulcs csak `.env`).
- `README.md` és `scripts/deploy.sh` ellentmondás-mentessége; `.env.example` kapja meg a `SEED_ADMIN_*` kulcsokat.
- Tesztelés: docs-only szelet; `pnpm lint && pnpm typecheck && pnpm test`.

### S5.1 – SEO-sablonok és meta
Állapot: kész
- `src/domain/seo-templates.ts` (+teszt): nyelvenkénti title/description sablonok oldaltípusonként (home, category, product, page, guide), változók (`{name} {brand} {category} {price} {store}` + `{excerpt}`), tisztító renderelő, validálás, hossz-jelzés (title 30–60, leírás 120–160), egyedi felülírás > sablon > tartalék sorrend.
- `src/server/seo/templates.ts`: a sablonok a `Setting` `seo.templates` kulcsában (JSON, hiányában az alapértékek, amelyek a mostani működést adják); `ogBase`: `og:locale` ro_RO / hu_HU / en_GB + `og:locale:alternate`, Twitter card.
- Oldalak (főoldal, kategória, termék, oldal) a sablonmotoron át; Beállítások → új „SEO” fül (sablonszerkesztő, élő Google-találat előnézet, hosszjelzés); `SeoSnippet` előnézet a termék-, kategória- és oldalszerkesztőben.
- Teszt: unit a motorra; e2e: egyedi, nem üres title/description a fő oldaltípusokon mindhárom nyelven, og:locale; admin: sablon mentése látszik a boltban.

### S5.2 – Strukturált adatok bővítése
Állapot: kész
- `src/domain/structured-data.ts` (+teszt): tiszta JSON-LD építők (BreadcrumbList, ItemList, Organization logóval és `sameAs`-szal, Offer `shippingDetails`/`hasMerchantReturnPolicy`/`priceValidUntil`, Article) és egy kötelező-mező ellenőrző, amit az e2e is használ.
- Adatok a beállításokból: a legolcsóbb engedélyezett szállítási mód (díj, ingyenes küszöb, kézbesítési napok), 14 napos visszaküldés + költségviselő (Beállítások → Visszaküldés), akció vége (`SaleState.endsAt`, additív).
- Új admin-kártya (Beállítások → Bolt és eladó → „Online jelenlét”): logó-URL és közösségi profilok (`sameAs`), a `Setting` táblában (nincs migráció).
- Oldalak: termék (Offer bővítés), kategória (ItemList), főoldal (Organization), Breadcrumbs marad mindkettőn.
- Teszt: unit az építőkre és a validálásra; e2e: minden JSON-LD blokk érvényes JSON, a típusonkénti kötelező mezők megvannak.

### S5.3 – Feltérképezés és indexelés
Állapot: kész
- `src/domain/seo.ts` + `src/domain/indexing.ts` (+tesztek): kép-sitemap (`image:image`), kategória-listázás indexelési döntése (szűrt/rendezett = `noindex,follow` + canonical a szűretlenre; lapozott oldal önálló canonical), eltávolított termék szabálya, 404-naplózási szűrő, IndexNow-kérés építése.
- Sitemap: termékképek, pontos `lastmod` (kategória: legfrissebb termékéből; főoldal: a legfrissebb módosításból).
- Eltávolított (archivált) termék: a proxy 301-gyel a kategóriára (vagy 410-zel) irányít, beállítható (Beállítások → SEO-sablonok → „Indexelés”); nincs oldal-szintű változás.
- `NotFoundLog` tábla (additív migráció), naplózás a `not-found` oldalról (proxy `x-pathname` fejléc), új admin menücsoport „Növekedés” → SEO → 404-ek listája egy kattintásos 301-gyel (új `growth` jogosultsági terület).
- IndexNow: adapter (valós + mock), kulcsfájl a gyökérben (`/{kulcs}.txt` rewrite), ping termék/kategória/oldal mentésekor; kulcs nélkül „nincs bekötve”.
- Teszt: unit a domain-részekre és az adapterre; e2e: szűrt URL noindex, sitemap képekkel, archivált termék 301, 404-lista → átirányítás létrehozása.

- Additív migráció: `CategoryTranslation.categoryBottomText` (lenyitható alsó SEO-szöveg), `CategoryTranslation.popularSearches text[]`, `Category.relatedCategoryIds text[]`; a lista feletti bevezető a meglévő `description` mező marad (nincs duplikált mező)
- `src/domain/internal-links.ts` (teszt előbb): kapcsolódó kategóriák feloldása (letiltott/hiányzó kihagyva), népszerű keresések tisztítása, termékoldali „Ebben a kategóriában még” linkek (testvér + kapcsolódó, max 6)
- `category-form.ts` + admin szerkesztő: új mezők nyelvenként (alsó szöveg, népszerű keresések soronként) és kapcsolódó kategóriák kijelölése; mentés validációval
- Kategóriaoldal: bevezető felül, alul `<details>` alsó szöveg, „Kapcsolódó kategóriák” és „Népszerű keresések” blokk; termékoldal: „Ebben a kategóriában még” blokk; üres blokk nem jelenik meg
- Üzenetek ro/hu/en shop + hu/en admin; E2E: szövegek mindhárom nyelven, üres blokk nincs; regresszió: category, product, admin-taxonomy, i18n

- Additív migráció: `Guide` + `GuideTranslation` (slug, cím, kivonat, törzs HTML, SEO, cover, szerző, kapcsolódó termékek/kategóriák, `aiGenerated`), `AirlineCabinSize.updatedAt`
- Domain (teszt előbb): `guides.ts` (űrlap-validáció, SKU-lista), `airline-pages.ts` (légitársaság-csoportosítás, teljes adatú sorok, méretbe illő termékek a legnagyobb engedményre, slug minták nyelvenként)
- Útvonalak: `/ghiduri`, `/ghiduri/[slug]` (hu `/utmutatok`, en `/guides`), Article + BreadcrumbList JSON-LD, hreflang csak lefordított nyelveken, sitemap és IndexNow ping; légitársaság-oldal ugyanazon az útvonalon (`bagaj-de-mana-{airline}` / `kezipoggyasz-` / `cabin-baggage-`), beállítással kapcsolható (alapból ki, amíg a tulajdonos nem ellenőrizte az adatokat)
- Admin (Növekedés → Útmutatók): lista, szerkesztő nyelvi fülekkel (meglévő HTML-eszköztár), kapcsolódó termékek SKU-listával, kapcsolódó kategóriák, közzététel; mentés/törlés naplózva
- Üzenetek ro/hu/en + hu/en admin; E2E: útmutató és légitársaság-oldal mindhárom nyelven, vázlat 404, a méretbe illő lista helyes

- Additív migráció: `SeoAuditRun` (állapot, oldalszám, pontszám, eredmények JSON-ban; az utolsó 30 futás marad); beállítások `seo.audit.enabled` (alapból be, csak saját oldalt jár be) és `seo.audit.maxPages`
- Domain (teszt előbb, szabályonként): `seo-audit-parse.ts` (HTML → title, description, robots, canonical, hreflang, H1-szám, alt nélküli képek, belső linkek) és `seo-audit.ts` (oldalszabályok + oldalközi: duplikáció, hreflang-kölcsönösség, törött/átirányított belső link, nem fordított indexelhető oldal; súlyosság és oldalankénti pontszám)
- Szerver: `AuditFetcher` adapter (HTTP + mock), bejárás a saját sitemapből (forgó szakasz, max N oldal, sebességkorlát), belső link-ellenőrzés korláttal, futás mentése; admin gomb a kérés host-ján, worker éjszaka (UTC 1–4, naponta egyszer)
- Admin: SEO → Audit fül (összpontszám, szabályonkénti összesítő, legrosszabb oldalak, Futtatás most, be/ki és oldalszám-korlát)
- Teszt: unit minden szabályra + bejáró mock fetcherrel; e2e: a seed-adatokon a futás befejeződik és hibalistát ad; regresszió: admin-auth, a11y, indexing

- `web-vitals` lusta betöltéssel (`RumReporter` kliens-sziget: az oldal betöltése és tétlen idő után importálja a könyvtárat, `sendBeacon`-nel küld) — a Lighthouse mobil ≥ 90 nem romolhat (mérés előtte/utána, a 4 kulcsoldalon)
- Domain (teszt előbb): `rum.ts` — minta-validáció, oldaltípus az útvonalból, vödrök (élek metrikánként), p75 a vödrökből, besorolás (jó / javítandó / gyenge)
- Additív migráció `RumBucket` (nap × metrika × oldaltípus × eszköz × vödör → darab); `/api/rum` IP-nkénti rate limit, szigorú validáció, név nélküli adat (nincs süti, azonosító, IP tárolás); 90 napos megőrzés a workerben
- Admin: SEO → Sebesség fül (p75 oldaltípus × eszköz, 7/28 nap, minta-darabszám, jó/gyenge színezés, napi LCP-trend)
- Teszt: unit p75/vödör/validáció; e2e: az oldal elküldi a mérést, az API érvényteleneket elutasít és korlátoz; Lighthouse mobil a 4 oldalon összevetve

- Domain (teszt előbb): `src/domain/growth/google.ts` — OAuth-URL építés (offline, prompt=consent, scope-ok), token-válasz értelmezése, lejárat/megújítás, hiányzó scope-ok, property-kiválasztás validálása, kapcsolat-állapot
- Additív migráció: `IntegrationType` új értéke `GOOGLE`; a kliens-azonosító/titok és a refresh token egy titkosított blobban (`encryptSecret`), a kiválasztott GSC-oldal / GA4 / Merchant ID a `config`-ban; env tartalék (`GOOGLE_OAUTH_CLIENT_ID/SECRET`)
- Adapter: `src/server/connectors/google/` — `GoogleApi` interfész, valós (fetch) és mock megvalósítás (`GOOGLE_OAUTH_MOCK=1`, éles módban figyelmen kívül marad); aláírt, admin-hoz kötött, lejáró `state`
- Admin: Integrációk → Google kártya (kliens-azonosító/titok write-only, Kapcsolás, property-választó, Kapcsolat tesztelése, Leválasztás); callback `/api/google/callback`; `docs/growth/google-setup.md`
- Teszt: unit a domainre és a mock-adapterre; e2e mockkal: kliens mentése → kapcsolás → property választás → „Kapcsolat rendben”; titok sehol nem látszik

- Domain (teszt előbb): `src/domain/growth/gsc.ts` — nyelv az URL-ből (ro alap, /hu, /en), sor-normalizálás (CTR ×10000, pozíció ×100, útvonal az URL-ből), gyűjtési ablak (16 hónapos visszatöltés oldalról-napra, 3 napos átfedés, napi korlát egy futásra), kvóta-hiba felismerése
- Additív migráció `SearchQueryDaily` (date × page × query × country × device egyedi, indexek: date; page+date; query+date); a gyűjtő a napot törli-és-újraírja, így az ismételt futás nem duplikál
- Adapter `src/server/connectors/gsc/`: `GscApi` interfész, valós (`searchAnalytics.query`, lapozás) és mock (determinisztikus fixture, szimulálható kvóta-hiba); gyűjtő `src/server/growth/gsc.ts` tároló-interfésszel (a logika memóriabeli tárolóval tesztelhető): napi sorkorlát, kvóta-hibánál megáll és a kurzorról folytat
- Worker: napi gyűjtés Bukarest szerint 03:00 után (egyszer naponta, a „Google” kapcsolat és a kiválasztott GSC-oldal megléte esetén); Integrációk → Google kártyán „Gyűjtés most” és az utolsó gyűjtés állapota
- Teszt: unit (domain, gyűjtő mock adapterrel és memóriás tárolóval: visszatöltés, átfedés, nincs duplikáció, kvóta → folytatás); e2e mockkal: gyűjtés most → a tábla feltöltődik, kétszeri futás után ugyanannyi sor

- Domain (teszt előbb): `src/domain/growth/attribution.ts` — csatorna-besorolás (organic, paid, email, social, direct, referral) UTM-ből, kattintás-azonosítóból és hivatkozó domainből; UTM-értékek tisztítása; az első érintés kiolvasása az URL-ből; a böngészőtől kapott adat szigorú validálása
- Additív migráció: `Order.utmSource/utmMedium/utmCampaign/channel` (nullable) és `MetricDaily` (date × source × metric × dimsKey egyedi, `value` BigInt); az első érintés süti nélkül, sessionStorage-ban (`AttributionCapture` a layoutban), a pénztár elküldi, a szerver újra tisztítja és besorolja, a rendelés elmenti
- GA4: `src/domain/growth/ga4.ts` (sorok → mérőszámok, bevétel bani-ban, ablak), adapter `src/server/connectors/ga4/` (`runReport`, valós + mock + hibák), gyűjtő tároló-interfésszel (nap-csere, nincs duplikáció, 3 napos átfedés, 90 napos visszatöltés), napi worker-job, „Gyűjtés most” az Integrációk → Google kártyán
- Teszt: unit (besorolás minden ágra, validálás, GA4 normalizálás, gyűjtő mockkal); e2e: UTM-es belépés → rendelés → a rendelés elmenti az UTM-et és a csatornát; GA4 gyűjtés mockkal

- Domain (teszt előbb): `src/domain/growth/speed.ts` — CrUX-válasz értelmezése (p75: LCP, INP, CLS ×1000, FCP, TTFB; hiányzó metrika/„nincs adat” kezelése), PSI-válasz értelmezése (pontszámok 0–100, LCP/TBT ms, CLS ×1000), `MetricDaily`-sorok építése, RUM–CrUX összevetés (eltérés %, besorolás)
- API-kulcs (CrUX + PageSpeed, ugyanaz a Google Cloud kulcs): az Integrációk → Google kártyán write-only mező (titkosítva a kapcsolat blobjában), env tartalék `GOOGLE_PSI_API_KEY`; kulcs nélkül „nincs bekötve”
- Adapter `src/server/connectors/crux/` és `psi/` (valós + mock + hibák), gyűjtő tároló-interfésszel: CrUX naponta (origin + 3 kulcsoldal, PHONE/DESKTOP), PSI hetente (4 kulcsoldal × mobil/asztali); nap-csere a `MetricDaily`-ben (source `crux` / `psi`), worker-jobok, „Gyűjtés most” gombok
- Admin SEO → Sebesség fül: „Összevetés” blokk (saját RUM p75 mobil vs CrUX phone, PSI lab-pontszámok a kulcsoldalakra)
- Teszt: unit (értelmezők fixture-rel, sorépítés, összevetés, gyűjtők mockkal); e2e mockkal: kulcs mentése → gyűjtés → Sebesség fül megmutatja az összevetést

- Mit: Növekedés → Áttekintés (`/admin/growth`): KPI-kártyák (organikus kattintás, megjelenés, CTR, átlagpozíció, munkamenet, konverziós arány, bevétel csatornánként, CWV p75) az előző időszakkal, nyelvi szűrő (összes/ro/hu/en), időszak (7/28/90 nap), napi kattintás-grafikon annotációkkal (akciók kezdete), top lekérdezések/oldalak, „Mai teendők”, CSV export.
- Fájlok: `src/domain/growth/overview.ts` (+teszt: időszakok, összegzés, delta, top lista, konverzió, csatornák), `src/server/growth/overview.ts` (SQL-összesítés), `src/components/admin/growth/*`, `app/admin/(panel)/growth/page.tsx`, `app/api/admin/growth/export/route.ts`, nav (`growthOverview`), hu/en üzenetek.
- Teszt: unit – a számok egyeznek a forrás-sorok összegével; e2e – fixture sorokból a kártyák és a CSV; a11y az új oldalra.
- Nem része: napi AI-összefoglaló (R7), függő jóváhagyások (S7.4).

- Mit: anomália-szabályok és reggeli összefoglaló e-mail (AI nélkül): szabályok a `src/domain/growth/anomalies.ts`-ben (organikus kattintás −30% 7 nap vs előző 7 min. küszöbbel, indexelt oldalak csökkenése, CWV-romlás, Merchant-hibák, feed-hiba, kampány ROAS < küszöb), magyar e-mail a `src/domain/growth/digest-email.ts`-ben.
- Fájlok: domain + unit teszt minden szabályra; `src/server/growth/digest.ts` (bemenet-betöltés, küldés a meglévő `resolveMail`-lel, napi 07:00 után egyszer, alapból KI – a tulajdonos kapcsolja be), worker-job; admin `/admin/growth/digest`: anomáliák, e-mail előnézet (iframe srcDoc), be/ki kapcsoló, „Küldés nekem most”.
- Adatforrás-hiány: az indexelt oldalak, Merchant-hibák és kampány-ROAS forrása később jön (S6.7, R8); a szabály addig „nincs adat”-tal csendben kimarad.
- Teszt: unit szabályonként + e-mail; e2e: oldal, előnézet, kapcsoló, tesztküldés (mock transport).

- Mit: Merchant API v1 termékállapotok és diagnosztika beolvasása (napi gyűjtés, `MetricDaily` source `merchant`, a hibás termékek listája pillanatképként), SEO → Merchant fül hibalistával termékre linkelve, Google-kártyán „Gyűjtés most”; a Google-feed AI-jelölése (`structured_title`, `structured_description`, `digital_source_type=trained_algorithmic_media`) az AI-írt mezőknél.
- Migráció (additív): `ProductTranslation.nameAi`, `descriptionAi` Boolean alapérték false.
- Fájlok: `src/domain/growth/merchant.ts` (+teszt: válasz értelmezése, állapot-összegzés), `src/domain/feeds.ts` (+teszt: jelölés a XML-ben), `src/server/connectors/merchant/` (valós + mock + fixture), `src/server/growth/merchant-*.ts`, worker-job, admin tab + kártya, hu/en üzenetek.
- Teszt: fixture-alapú unit; e2e (mock): gyűjtés → Merchant fül listája, ismételt futás nem duplikál; a Digest `merchantErrors` forrása ugyanez (`productErrors`).
- Nem része: az AI-jelölő kapcsoló a termékszerkesztőben (R7: az AI-író állítja be).

- Domain `src/domain/growth/ai-cost.ts` (+ test): integer price table (micro-USD per million tokens), `costMicroUsd` from `usage` (input, output, cache read, cache write separately; batch discount), budget state (ok / warn 80% / exhausted 100%), task kinds, default routes and the model router with overrides.
- Server `src/server/ai/`: `AiProvider` interface, real Anthropic adapter (official SDK, `messages.parse` + `zodOutputFormat`, Batch API, cache_control on the stable prefix, retries), mock provider (no network, simulated usage), `runAi` (input-hash dedupe, budget gate, 429/529 to batch, `AiJob` log with cost) and `collectBatches` (poll, match by `custom_id`).
- Migration (additive): `IntegrationType.ANTHROPIC`, `AiJob` table; prices, routes, budget and the write-only API key in Settings / the Anthropic connection.
- Admin: AI settings page (budget, models per task, prices, key) and cost report (day / task / model) under Growth; Anthropic card on Integrations; worker job polls batches and sends the 80% warning once a month.
- Tests: unit (cost, budget, router, runner with the mock incl. batch flow end to end, adapter request shape with an injected fake client); e2e: settings save + report page with seeded jobs. No real call anywhere.

- Domain `src/domain/growth/brand-voice.ts` (+ test): `BrandVoice` type with per-language defaults (tone, address form, do/don't, banned phrases, AI-cliché lists), shared glossary rows (ro/hu/en), `parseBrandVoice`/`parseGlossary` (garbage-safe), `listFromText`, `renderVoiceBlock`/`renderGlossaryBlock`/`renderExamplesBlock` (deterministic), `selectExamples` (newest edits first, then approved examples), `isMeaningfulEdit`.
- Server: `BrandVoice` and `EditFeedback` tables (additive migration); `src/server/ai/brand-voice.ts` (load/save, glossary in Setting `ai.glossary`, `recordEditFeedback`, `loadExamples`); `src/server/ai/prompt.ts` (`assemblePrefix` = system → voice → glossary → examples, `makeTask`) and the versioned prompt registry `src/server/ai/prompts/<task>.v<N>.ts` (+ index).
- Admin: Brand voice page (editor per language, glossary, approved examples per channel, recent edit feedback), owner edits, operator views; link from the AI page.
- Tests: unit for selector, rendering, parsing, edit detection and the byte-identical cached prefix across two requests; e2e: edit and save voice + glossary, banned phrases normalised, persists.

- Domain `src/domain/growth/quality-checks.ts` (+ test per checker): field limits (Google title 60, meta 120-160, RSA 30/90, e-mail subject 60, preheader 100, IG 2200), ro diacritics (cedilla forbidden), banned phrases and AI cliches, price/percent claims against DB facts with the Omnibus 30-day reference, own-domain links and UTM, personal data, invented attributes (measures, materials, colours must be in the product facts), `decideGate` (scores < 4 => fix round => needs_changes), `fixFeedback`.
- Server `src/server/ai/quality-gate.ts`: deterministic checkers, then the Haiku editor (registry prompt `quality_check` v1, structured scores 1-5), at most ONE fix round with the generating model (injected `rewrite`), still failing => `needs_changes` with the reasons; optional injected link probe (own domain only); no provider => deterministic only, editor marked skipped.
- Tests: unit for every checker; gate with the mock provider: clean pass, deterministic fail then fixed, editor score < 4 then fixed, still bad => needs_changes, editor skipped when not connected, editor cost booked in AiJob.
- No UI in this slice (callers come in S8.2/S9.x); admin shows the gate result later in the content factory.

- Domain `src/domain/growth/recommendations.ts` (+ test): type registry (area, risk, autopilot area, auto-apply flag), status state machine (new -> approved -> applied -> measured, reject needs a reason, revert, expire), autopilot levels with the HARD bans (level 3 only for low-risk types; e-mail, social, ads, price, discount, legal never auto-apply), `measureAt` = +28 days.
- Prisma (additive): `Recommendation` table + enums; migration; Setting `ai.autopilot`.
- Server `src/server/growth/recommendations.ts`: create (autopilot may auto-apply), approve / edit-and-approve, reject, revert (refuses when the live value changed since), expire; appliers for SEO meta, alt text and 404 redirect that save `before` and can undo; audit rows; `daily_summary` prompt + worker job.
- Admin: `/admin/growth/recommendations` (filters, cards with before/after, approve / edit / reject with reason / undo, bulk approve low-risk, Results tab), autopilot form on the AI page (level 3 disabled where not allowed, enforced server-side), "Mai teendők" pending count, applied recommendations as chart annotations, daily AI summary on the overview.
- Tests: unit (state machine, bans, appliers with a fake store), e2e: create recommendation -> approve -> value live in DB -> undo -> restored; level 3 refused for e-mail on the server; operator cannot approve.

- Domain `src/domain/growth/translate-protect.ts` (+ test): HTML tags and `{{variables}}` are swapped for numbered tokens before the model sees the text and restored afterwards; a result that loses, duplicates or invents a token is refused (tag and variable preservation is a hard rule, not a hope). Plus the draft state machine (pending -> ready -> approved | rejected, failed) and `uniqueSlug`.
- Prisma (additive): `TranslationDraft` (entity, locale, source snapshot, translated fields, status, issues, aiJobId). A draft is invisible to the shop until a person approves it.
- Server: prompt `translation` v1 (glossary of the two languages in the cached prefix, structured output), `ClaudeTranslationProvider` on the existing `TranslationProvider` interface (availability follows the AI connection), `requestProductTranslations` (sync "now" or Batch), `fillTranslationDrafts` in the worker tick after `collectBatches`, deterministic checks on every draft (cedilla, banned phrases, personal data), approve writes the `ProductTranslation` with the AI marks (`nameAi`, `descriptionAi`) and a unique slug.
- Admin: Translations page gets "Request Claude translations" (batch / now) for the missing hu/en of products; `/admin/translations/drafts` lists drafts with source/translation side by side, edit, approve (owner) and reject.
- Tests: unit (protection round trip incl. nested/inline tags, variables, tampered output refused, slug), provider with the mock (batch path through `collectBatches`), e2e with the mock: missing hu translation -> draft -> approve -> the Hungarian product page shows it.

- Mit: lehetőség-felismerő a Search Console adatokból és a bolt adataiból; minden lehetőségnek stabil kulcsa, bizonyítéka és becsült extra kattintása van.
- Szabályok (tiszta függvények, `src/domain/growth/opportunities.ts`): CTR-hiány (a várt CTR-görbe a saját adatból tanul, kezdetben alapérték-tábla), „majdnem első oldal” (átlagpozíció 5–20), kannibalizáció (egy lekérdezésre több saját URL), gyenge/hiányzó meta, hiányzó fordítás forgalmas oldalon, hiányzó alt, 404 → átirányítás-jelölt.
- Szerver: `src/server/growth/opportunities.ts` betölti az aggregált adatot (GSC 28 nap, termék/kategória meta, képek, `NotFoundLog`), és kiszámolja a listát; a szabályokkal közvetlenül megoldható típusokból (404 → 301, hiányzó alt a terméknévből) `Recommendation` lesz, a többi az S8.2 AI-javaslatgenerátor bemenete.
- Admin: Növekedés → Lehetőségek (csak olvasható lista bizonyítékkal, szabály szerinti szűrés).
- Teszt: unit minden szabályra rögzített adatokon (határértékek, görbe tanulás, kannibalizáció, átirányítás-jelölt hasonlóság), a materializálás memóriás tárral (nincs duplikáció); e2e a Lehetőségek oldalra GSC fixture-rel; képernyőképek S8.1.

### S8.3 – Alkalmazás és mérés
Állapot: kész
- Domain `src/domain/growth/measurement.ts` (+teszt): azonos hosszú előtte/utána ablak, oldalcsoport (termék/kategória/egyéb + nyelv), szezonkorrekció (az oldal változása osztva a csoport átlagának változásával), ítélet: javult / semleges / romlott (kevés adatnál semleges `low_data`), visszaállítási javaslat romlásnál, tanulság-szöveg tényekből, max 20 aktív `LearningNote` területenként.
- Szerver `src/server/growth/measurement.ts`: esedékes (`applied`, `measureAt` lejárt) javaslatok mérése a `SearchQueryDaily`-ből, `outcome` JSON mentése, állapot `measured`; az alkalmazás után `updatedAt` frissítés (sitemap `lastmod`), `revalidatePath`, IndexNow ping (kulcs nélkül nincs bekötve).
- `learning_note` prompt (Haiku, szinkron): tényekből egy mondatos tanulság; mock-tesztelt; a `LearningNote` az S8.2 prompt-prefixbe kerül.
- Worker: napi `measureJob` a `aiJob` mellett; admin: Eredmények fülön az eredmény + „visszaállítás javasolt” jelzés.
- Teszt: unit (mérés, szezonkorrekció, ítélet, tanulság-limit, szerver memóriatárolóval), e2e: alkalmaz → `measureAt` a múltba → „Mérés most” → eredmény az Eredmények fülön.

### S8.4 – Heti SEO-jelentés
Állapot: kész
- Domain `src/domain/growth/weekly-report.ts` (+teszt): hét kulcsa (hétfő, Bucharest), a prompt tényei (csak összesített számok: KPI-k, alkalmazott típusok darabszáma, mért eredmények darabszáma), top 5 teendő a rangsorolt lehetőségekből (linkekkel), a jelentés e-mail (HTML + szöveg, magyarul, az admin-katalógusból).
- Prompt `weekly-report.v1` (`weekly_report`, Sonnet, magyarul, 4–6 mondat: mi változott, mit alkalmaztunk, mi lett az eredménye); mockolható; a modell nem kap oldalt, nevet, címet.
- Szerver `src/server/growth/weekly-report.ts`: tények betöltése (áttekintő KPI-k, a héten alkalmazott/mért javaslatok, tanulságok), `generateWeeklyReport` (Setting `growth.weeklyReport` – a legutóbbi jelentés, AI nélkül is számokkal), `sendWeeklyReport` (tulajdonosoknak, a napi összefoglaló kapcsolójához kötve), worker `weeklyReportJob` (hétfő 08:00 után, hetente egyszer).
- Admin: Növekedés → Heti SEO-jelentés oldal (szöveg, számok, top 5 teendő linkekkel, „Jelentés készítése most”).
- Teszt: unit (hétkulcs, tények, teendők, e-mail, szerver memóriás tárral + mock AI), e2e: „Jelentés készítése most” → a szöveg és a top-teendő megjelenik; a prompt tényei között nincs cím/név.

### S9.1 – Marketing-naptár
Állapot: kész
- Domain `src/domain/growth/calendar.ts` (+teszt): ortodox és nyugati húsvét számítása (Meeus-algoritmus, több évre ellenőrizve), az évre számolt román ünnepek és vásárlási alkalmak (újév, Dragobete, Mărțișor, nőnap, húsvéthoz kötött napok, május 1., gyereknap, nyári szezon, iskolakezdés, Black Friday = november 4. péntekje, Szent András, nemzeti ünnep, karácsony), kapcsolható magyar ünnepek, saját események; hónap- és hétrács.
- Prisma (additív): `CalendarEvent` (saját események: dátum, vég, fajta, kulcs, nevek JSON, megjegyzés).
- Szerver: események betöltése egy időszakra (számolt + saját), saját esemény felvétele/törlése (audit), a magyar ünnepek kapcsolója (Setting `calendar.hungarian`).
- Admin: Növekedés → Marketing-naptár (hónap/hét nézet, lapozás, kapcsoló, „Saját esemény”), nav és üzenetek hu/en.
- Teszt: unit (húsvét 2024–2030, Black Friday, évi lista, hónap- és hétrács, űrlap-ellenőrzés); e2e: a 2026. áprilisi hónap mutatja a húsvétot (ápr. 12.), saját esemény felvétele és törlése. A drag & drop átütemezés a piszkozatokkal együtt az S9.6-ban jön.

### S9.2 – Szegmensek és kampány-objektum
Állapot: kész
- Domain `src/domain/growth/segments.ts` (+teszt): `Contact` (a kapcsolat összesített képe: feliratkozás-állapot, vevő, rendelések, kosárelhagyás), **hozzájárulási szűrő** (`consentBasis`: megerősített dupla opt-in, vagy a 506/2004 12(2) szerinti meglévő-vevő kivétel – csak ha be van kapcsolva, tárgyi hasonlóság, 24 hónapon belüli vásárlás és nincs leiratkozás; leiratkozott, anonimizált és cím nélküli soha), szabály-egyezés (forrás, nyelv, kategória-érdeklődés, utolsó vásárlás, rendelésszám, összérték, RFM-csoport), `buildSegment` (jogosult méret + kizárási okok darabszáma, személyes adat nélkül).
- Domain `src/domain/growth/campaign.ts` (+teszt): kampány-űrlap ellenőrzése (név, cél, időszak, csatornák, keret bani-ban egész számként), UTM-kampánynév (slug), állapotgép (terv → fut → kész / törölt).
- Prisma (additív): `Segment`, `SegmentSnapshot`, `Campaign`.
- Szerver: kapcsolatok összeállítása a feliratkozókból és vevőkből (rendelések SQL-ben összesítve, csak statisztika), szegmens mentés/előnézet/pillanatkép, kampány CRUD (audit).
- Admin: Növekedés → Szegmensek (szabály-szerkesztő, élő méret és kizárási okok, pillanatkép), Kampányok (lista, új kampány, állapot).
- Teszt: unit a hozzájárulásra (hozzájárulás nélküli vásárló csak a 12(2) feltételeivel, leiratkozott soha, a szűrő nem kapcsolható ki), a szabályokra, az RFM-re; e2e: szegmens létrehozása fixture-feliratkozókkal (a leiratkozott nem számít), kampány létrehozása UTM-névvel.

### S9.3 – E-mail kampány Brevóval
Állapot: kész
- Mit: e-mail csatorna a kampányhoz: AI-piszkozat (3 tárgyváltozat ≤60, preheader ≤100, bevezető, valós termékblokkok), minőségkapu, tesztküldés a tulajdonosnak (saját SMTP), jóváhagyás → Brevo lista-szinkron (csak jogosult címzettek, nyelv szerint) + kampány létrehozás + ütemezés, statisztika visszaolvasása, leiratkozás-szinkron Brevóból, napi küldési keret figyelése.
- Fájlok: `src/domain/growth/email-campaign.ts` (állapotgép, keret, render, statisztika), `src/server/growth/brevo.ts` (adapter + mock + kulcs), `src/server/ai/prompts/email-campaign.v1.ts`, `src/server/growth/email-campaign.ts` (szolgáltatás), Prisma `EmailSend` + `IntegrationType.BREVO` (additív), admin oldal `/admin/growth/campaigns/[id]/email`, Integrációk kártya, worker napi szinkron.
- Teszt: unit (domain + mock-lánc: piszkozat → teszt → jóváhagyás → ütemezve → statisztika; jóváhagyás nélkül nincs Brevo-hívás; keret túllépése; leiratkozás-szinkron), e2e (piszkozat → szerkesztés → jóváhagyás mock Brevóval).
- Szabály: nincs valós Brevo-hívás tesztben; kulcs nélkül „nincs bekötve".

### S9.4 – Közösségi posztok (Facebook-oldal + Instagram)
Állapot: kész
- Mit: poszt-piszkozat AI-szöveggel nyelvenként és platformonként, szerveroldali képsablon (sharp: termékfotó + keret + valós ár; százalék/„legalacsonyabb ár” csak Omnibus-szabály szerint), tulajdonosi jóváhagyás → ütemezett közzététel a worker által (Meta Graph API mögött adapter + mock), publikálási limit ellenőrzése (limitnél vár), eredmények visszaolvasása.
- Fájlok: `src/domain/growth/social.ts` (állapotgép, felirat-korlátok, akciócímke, SVG-sablon, limit-döntés), `src/server/growth/meta.ts` (adapter + mock + kulcs), `src/server/ai/prompts/social-post.v1.ts`, `src/server/growth/social.ts` (szolgáltatás), Prisma `SocialPost` + `IntegrationType.META`, admin `/admin/growth/social`, Meta-kártya az Integrációkban, worker `socialJob`.
- Teszt: unit (domain, mock-lánc: piszkozat → jóváhagyás → ütemezve → worker → published; jóváhagyás nélkül nincs közzététel; limitnél vár; 3 hiba után failed), élő adapter fixture; e2e: piszkozat → jóváhagyás → ütemezés.
- Szabály: nincs valós Meta-hívás tesztben; kulcs nélkül „nincs bekötve"; nincs AI-termékfotó (csak a valódi fotó + sablon).

### S9.5 – Stratégia-generátor
Állapot: kész
- Mit: havi `MarketingPlan` (AI-javaslat Opus 5.5-tel, az útvonal beállítható) → szerkesztés → tulajdonosi jóváhagyás → vázlat-kampányok (`Campaign.planId`) és tartalomötletek (`ContentDraft`).
- Fájlok: `src/domain/growth/strategy.ts` (állapotgép, szabályellenőrzés, bontás kampányokra és ötletekre), `src/server/ai/prompts/strategy-plan.v1.ts`, `src/server/growth/strategy.ts`, `/admin/growth/strategy`, worker `strategyJob` (csak bekapcsolva).
- Teszt: domain és szolgáltatás unit (mock AI lánc: terv → kampányok → ötletek), e2e a teljes folyamatra.

### S9.6 – Tartalomgyár
Állapot: kész
- Mit: közös tartalomlista és naptár (húzással átütemezés), az útmutatók írása AI-piszkozattal (varázsló, SEO-ötletből), szerkesztő verziókkal és megjegyzésekkel, jóváhagyás (nem publikált útmutató), tulajdonosi ütemezés, tömeges jóváhagyás csak alacsony kockázatúra.
- Fájlok: `src/domain/growth/content.ts`, `src/server/growth/content.ts`, `src/server/ai/prompts/guide-draft.v1.ts`, `src/server/admin/factory-actions.ts`, `/admin/growth/content` (+ `[id]`), worker `contentJob`.
- Teszt: domain és szolgáltatás unit (mock AI lánc), e2e a teljes folyamatra és a naptári húzásra.

### S9.7 – Hirdetések, 1. fázis (javaslat és kreatív)
Állapot: kész
- Mit: `AdProposal` (Google keresési, Performance Max, Meta): kategóriánkénti hirdetéscsoport, kulcsszavak a GSC-ből és a katalógusból, negatív kulcsszavak (többnyelvű alaplista), RSA-szövegek (≤30 / ≤90 karakter), Meta-szövegek; szerkesztés, tulajdonosi jóváhagyás; Google Ads Editor CSV (minden Paused) és másolható blokkok; UTM-es cél-URL-ek.
- Fájlok: `src/domain/growth/ads.ts`, `src/server/ai/prompts/ad-creative.v1.ts`, `src/server/growth/ads.ts`, `src/server/admin/ads-actions.ts`, `/admin/growth/ads` (+ `[id]`), `/api/admin/growth/ads/[id]/export`.
- Teszt: domain unit (karakterkorlátok, exportformátum, kulcsszavak), szolgáltatás unit (mock AI), e2e a teljes folyamatra.
- Az olvasó (teljesítmény) adapter és a kapcsolat az S9.8-ban készül (ugyanaz a Google Ads / Meta adapter, írási műveletekkel együtt).

### S9.8 – Hirdetések, 2. fázis (vezérlés jóváhagyással)
Állapot: kész
- Mit: Google Ads és Meta adapter (olvasás: kampányok, költés/kattintás/konverzió → `MetricDaily` „ads”; írás: szüneteltetés/indítás, napi keret, kulcsszó/negatív kulcsszó) csak `AdOperation` javaslatként; a tulajdonos jóváhagyása után fut le (nem jóváhagyott soha); napi keret legfeljebb ±20%/nap (a nap eleji alapból), havi költés-plafon (plafon nélkül költés nem nőhet), vészleállító gomb (csak szüneteltetés marad engedélyezett); a plafon elérésekor a worker szüneteltet.
- Fájlok: `src/domain/growth/ads-control.ts`, `src/server/growth/ads-platform.ts` (google/meta élő + mock), `src/server/growth/ads-control.ts`, `src/server/admin/ads-control-actions.ts`, `/admin/growth/ads/control`, worker `adsJob`, `IntegrationType.ADS`, `AdOperation`.
- Teszt: domain unit (plafon, ±20%, állapotgép), adapter unit hamis fetch-csel (kérések alakja), szolgáltatás unit mockkal (jóváhagyott lefut, jóvá nem hagyott nem), e2e.
- Kulcs nélkül „nincs bekötve”; valós Google Ads/Meta hívás tesztben nincs.

### S9.9 – Kampány-riport és visszacsatolás
Állapot: kész

- Domain (`src/domain/growth/campaign-report.ts`, unit teszt előbb): csatorna-besorolás (e-mail, social, Google-hirdetés, Meta-hirdetés), bevétel rendelésekből (UTM-kampány; nem számít: törölt, visszatérített, fizetésre váró; a visszatérítés levonva), hirdetési költség a platform-kampány nevéből a saját `Campaign`-re képezve (UTM-slug egyezés / előtag), ROAS (`roasPercent`), csatornák összevetése, hozzá nem rendelhető sorok külön.
- Szerver (`src/server/growth/campaign-report.ts`): hónap rendelései + `MetricDaily` `ads` költség (a kampánynév a `dims`-ben, a gyűjtő most már menti) → riport; havi AI-értékelés (`campaign_review` feladat, csak összesített számokkal, személyes adat nélkül) → `LearningNote` `strategy` területen, amit a következő havi stratégia prompt már betölt; a worker a hónap első napjaiban magától is elkészíti, ha a havi stratégia automatizmus be van kapcsolva.
- Admin: `/admin/growth/campaign-report` (hónapválasztó, csatorna-összevetés, kampányonkénti sorok, hozzá nem rendelt rész, értékelés + gomb), nav „Kampányriport”, hu/en üzenetek.
- Teszt: domain unit (ROAS, bevétel, hozzárendelés), szolgáltatás unit (mock AI, tanulság mentése, felülírás), e2e (fixture rendelések + költség → helyes számok), képernyőképek 390/1440.
