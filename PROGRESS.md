# PROGRESS.md – fejlesztési napló

A szeletek bejegyzései időrendben kerülnek ide (formátum: `AGENTS.md`). A kiadások végén részletes összefoglaló jön.

## Döntésre vár
A tulajdonos döntésére váró kérdések. Minden tételnél: mi a kérdés, mit választottál ideiglenesen, hol állítható.

- Bolt neve, logója, domainje – ideiglenesen `{{BRAND}}` / `{{DOMAIN}}` (env)
- Ág-stratégia – az AGENTS.md trunk-based `main`-t ír, de a környezet kijelölt fejlesztői ága `claude/compassionate-meitner-btuyqv`; ide commitolok és pusholok minden szelet után (PR #1 nyitva a `main` felé), a merge a tulajdonos döntése
- GPSR gyártói adatok, eladói cégadatok, légitársasági kabinméretek – a seedben helyőrző; adminból szerkeszthető lesz (S1.10, S1.14)
- Staging szerver – amíg nincs `STAGING_*` titok, a telepítő job kihagyódik; a haladás a `docs/progress` képernyőképein látható
- Stripe-hozzáférés – ideiglenesen offline mock (csak nem éles módban); élesben `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` kell (S1.14-től adminból)
- Feladó e-mail cím/domain (`MAIL_FROM`) és SMTP-szolgáltató – ideiglenesen `no-reply@localhost` és offline mock küldő (csak nem éles módban); élesben `SMTP_HOST/PORT/USER/PASS`, `MAIL_FROM` kell (SPF/DKIM a domainen; S1.14-től adminból)
- Utánvét díja és ingyenes szállítás küszöbe – ideiglenesen 9,99 lei és 300 lei (szállítási mód a seedben; adminból: S1.14)
- Árrés-számoló költségalapja – ideiglenesen a bruttó beszállítói ár (az egyéni vállalkozó nem vonhat le áfát); a nettóra váltás a `pricing.costBasis` beállítással (S1.14 admin), alapérték 45% árrés / 20% minimum / …,99 kerekítés
- Árfolyam-forrás – ideiglenesen BNR napi árfolyam (kézi érték is választható: Beállítások → Árazás és árfolyam); MNB nincs bekötve
- Ünnepnapok listája – üres; a román/magyar munkaszüneti napokat az admin Beállítások → Szállítás és fizetés alatt kell megadni
- Beszállítói összekötés végleges módja – ideiglenesen Kézi (alap) és E-mail adapter, Integrációk oldalon váltható; rendelőlap CSV-ben (PDF nincs); háttérfeladatok pg-boss helyett DB-alapú ütemezővel
- Jogi minimum – a jogi szövegek helyőrzők („[JOGÁSZ TÖLTI KI]”), a jogász tölti ki; az elállási értesítések a bolt kapcsolati e-mail címére mennek (Beállítások → Bolt; tartalék: `CONTACT_EMAIL` env); GA4/Meta Pixel azonosító ugyanott (Követőkódok kártya), üresen nincs követő; ANPC-hivatkozás helyőrző
- Éles indítás adatai – ideiglenesen a bemutató seed (`SEED_FORCE=1`, törli az adatbázist, demo termékekkel és rendelésekkel) hozza létre az alapbeállításokat és az első admint; külön „üres, csak alapadatos” éles bootstrap nincs (TODO(owner-decision))
- Átirányítás-kezelő – csak kézi felvitel (nincs CSV-import, nincs automatikus 301 slug-változáskor)
- Hűségprogram értékei – ideiglenesen 2% gyűjtés, 1 pont = 0,10 lej, min. 100 pont, a kosár max. 50%-a, 14 nap várakozás a kézbesítés után, 12 hónap lejárat, regisztrációs bónusz 0; mind adminból állítható (Hűségprogram). Születésnapi bónusz nincs (nincs születésnap-mező)
- Hírlevél – az elhagyott kosár emlékeztető 24 óra tétlenség után megy ki, csak aktív (megerősített) feliratkozó, bejelentkezett vásárlónak, kosaranként egyszer; adminból állítható (0 = ki). A küldő cím/domain (SPF/DKIM) és a külső hírlevél-szolgáltató (pl. Brevo) még nyitott
- Értékelések – a kérő e-mail 7 nappal a kézbesítés után megy ki (rendelésenként egyszer), az értékelés jóváhagyásért 0 bónuszpont jár; mindkettő adminból állítható (Értékelések). Az értékelések a termék összes változatán közösek
- Termékfeedek – a compari.ro XML elemnevei saját feltevésen alapulnak, a partneri specifikációval ellenőrizni kell; a terméken még nincs vonalkód (GTIN), ezért a Google feedben `identifier_exists=no` szerepel, ha nincs gyártói cikkszám; a feedcímek kulcsa az adminban újragenerálható
- Visszaküldések (RMA) – ideiglenesen csak az admin rögzíti az igényt (nincs vásárlói űrlap, nincs állapot-e-mail a vásárlónak); a szállítási díj visszatérítése az operátor döntése (a javasolt összeg csak a visszaküldött darabok értéke, szerkeszthető); a hűségpontok a visszatérített rész arányában vonódnak vissza
- **S3.1 – Feed ár-szinkron:** a feedből érkező beszállítói forint ár csak a termék beszállítói ár mezőjét frissíti, az eladási árat nem számolja újra (az árazási szabályokat az owner hagyja jóvá); a „hiányzó termék készlete 0” alapból ki van kapcsolva. `TODO(owner-decision)`
- **S3.2 – Shoprenter API:** a Zellia (beszállító) létrehozza az egyedi API klienst a saját Shoprenter boltjában és átadja a `client_id`/`client_secret` párost; a webhookot (`order_confirm`, `order_status_change`) a Shoprenterben kell beállítani az Integrációk oldalon megjelenő címmel. Addig a mock szerver és a `TODO(verify-shoprenter-field)` jelölések érvényesek (termék/rendelés/webhook mezőnevek, webhook-aláírás), a leképezés részben konfigurálható. `TODO(verify-shoprenter-field)`
- **S3.3 – Számlázó:** a számlázó szolgáltató kiválasztása (Számlázz.hu vagy Billingo, vagy marad a kézi) és az API-kulcs megadása az owner dolga; a számlát egyelőre az operátor gombbal állítja ki (automatikus kiállítás pl. feladáskor nincs, a kapcsoló később adható hozzá). A RON-számla kiállítása magyar eladótól (devizanem, MNB-árfolyam az áfa-alaphoz), az OSS áfakódok és a magyar áfa-megjegyzések szövege a könyvelővel egyeztetendő; a mezőnevek élő fióknál ellenőrzendők (`TODO(verify-szamlazz-field)`, `TODO(verify-billingo-field)`). `TODO(owner-decision)`
- **S3.4 – Adózási határfigyelő:** a figyelő az idei forgalmat egyetlen (legfrissebb) árfolyammal váltja át, és csak e webshop eladásait látja – az eladó más uniós vagy magyar forgalmát nem; ha az adózás szempontjából fontos, kézzel hozzáadható „egyéb forgalom” tétel vagy napi árfolyamos számítás lehet a következő lépés. A határértékek (10 000 EUR, 395 000 RON, 100 000 EUR, 19 368 000 Ft) a Beállítások → Áfa oldalon szerkeszthetők; a 2026-os értékeket a könyvelővel érdemes megerősíteni. `TODO(owner-decision)`
- **S3.5 – Riportok:** az árrés-riport a rendeléskor mentett beszállítói nettó HUF árat a *jelenlegi* árfolyammal váltja át (a rendelés napi árfolyamát nem rögzítjük), ezért a régi hónapok árrése az árfolyammal együtt mozog; ha pontos, rendelés-időpontos árrés kell, az árfolyamot a rendelésre is menteni kell. Az EPR-riport a feladás időpontja szerint számol és a termék csomagolási adatai alapján; a hivatalos bejelentés anyagkategóriáit és a számítás szabályait a román EPR képviselővel kell egyeztetni. `TODO(owner-decision)`
- **S3.6 – Tartalomszerkesztők:** a statikus oldalak, e-mail-sablonok és a storefront-szövegek (`MessageOverride`) admin szerkesztője a SPEC 5.10-ben szerepel, de egyik szeletben sem; a Fordítások nézet jelzi a hiányt, de szerkesztő híján nem tud hivatkozni. Javaslat: külön szelet (R3 után), vagy jelöld ki, melyik R-be kerüljön. (`TODO(owner-decision)`)
- **S3.7 – Teljesítmény és CSP:** a Lighthouse mobil teljesítmény 84–91 között ingadozik (a küszöb 90); a maradék a keretrendszer alap-JavaScriptje. Ha szigorúan ≥ 90 kell: lusta betöltés (menü, süti-sáv, keresés) vagy statikus főoldal egy következő szeletben. A teljes script-CSP nonce-okat igényel (követőkódok, Stripe) – ideiglenesen csak framing/base/form/object direktívák. (`TODO(owner-decision)`)
- GitHub Actions: a fiók számlázási okból zárolt („The job was not started because your account is locked due to a billing issue”), ezért egyik CI job sem fut. Teendő: GitHub → Settings → Billing feloldása, majd a PR #2 workflow-jainak újrafuttatása. Addig a Docker-folyamat helyben igazolt (5/5 smoke).
- Visszaküldés (S4.3): a visszaküldés költségét ki viseli (ideiglenesen a vásárló, Beállítások → Visszaküldés és SAL) és a visszaküldési cím (ideiglenesen üres; alapértelmezésként a beszállító magyarországi címét kell megadni). A pénztár, az oldalak és a levél rövid tájékoztató mondatait jogásszal át kell nézetni.
- ANPC SAL piktogram (S4.3): kép nélkül szöveges hivatkozás látszik az ANPC SAL oldalára; a hivatalos képet (250×50 px) a tulajdonos tölti fel a Beállításokban.
- GLS követőlink pontos címe – ideiglenesen `https://gls-group.com/EU/en/parcel-tracking?match={number}` (nem élesben ellenőrzött); Beállítások → Szállítás → „GLS csomagkövetési link” (`{number}` = követőszám). A beszállítói szinkron minden szállítmányt GLS-ként rögzít (TODO(owner-decision))
- **R5–R9 tulajdonosi teendők (SPEC-GROWTH 10. fejezet; a fejlesztés nem vár rájuk, mockkal halad):** (1) Anthropic API-kulcs (platform.claude.com) és a havi AI-keret jóváhagyása (alap 20 USD); (2) Search Console: a zellia.ro domain-tulajdon igazolása (DNS TXT) és a sitemap beküldése; (3) Google Cloud projekt + OAuth kliens (útmutató: `docs/growth/google-setup.md`, az S6.1-ben készül); (4) GA4 property és mérési azonosító (a meglévő követőkód-beállításba); (5) Google Merchant Center fiók és a meglévő Google-feed beküldése; (6) Meta: Facebook-oldal, Instagram professional fiók, Meta app (saját fiókra Standard Access elég); (7) Google Ads fiók és API-hozzáférés (ha hirdetni akar; a kulcsszótervezőhöz Basic kell); (8) Brevo: marketing-küldéshez az ingyenes napi 300 levél kevés lehet, csomagváltás a forgalom szerint; (9) márkahang alapdöntések: megszólítás nyelvenként (ideiglenesen ro: tu, hu: tegezés, en: you) és 3–6 saját példaszöveg.
- **R5–R9 jogi (jogász):** a Brevo, a Meta, a Google és az Anthropic adatfeldolgozóként kerüljön az adatkezelési tájékoztatóba; a marketing e-mailek hozzájárulási szövegei (Legea 506/2004) jogászi átnézést kérnek.
- **Légitársaság-oldalak (R5/S5.5):** kapcsold be a Növekedés → Útmutatók oldalon, miután ellenőrizted a Beállítások → Kabinméretek adatait (a seed mintasorai csak helyőrzők). `TODO(owner-decision)`
- Valós felhasználói mérés (S5.7) – névtelen, sütimentes, csak számlálókat tárol (nincs azonosító, nincs IP), ezért hozzájárulás nélkül fut; az adatvédelmi tájékoztatóba kerülő mondatot a jogász írja meg (`[JOGÁSZ TÖLTI KI]`)
- Rendelés-attribúció (S6.3) – az első érintést (UTM-értékek, hivatkozó domain) a böngésző süti nélkül, sessionStorage-ban őrzi a munkamenet végéig, és a rendeléssel együtt menti; azonosítót nem tartalmaz. A jogi besorolást és az adatvédelmi tájékoztató mondatát a jogász adja meg (`[JOGÁSZ TÖLTI KI]`)
- **Google Cloud API-kulcs (S6.4):** a CrUX és a PageSpeed Insights API-t engedélyezni kell a Google Cloud projektben, és a kulcsot az Integrációk → Sebesség-adatok mezőben kell megadni (vagy `GOOGLE_PSI_API_KEY`); kulcs nélkül a gyűjtő nincs bekötve.
- **Reggeli összefoglaló e-mail (S6.6):** alapból ki van kapcsolva; a tulajdonos a Növekedés → Áttekintés → Reggeli összefoglaló oldalon kapcsolja be (előtte a „Próbaküldés nekem” gombbal nézze meg). A küldő cím és a címzettek (aktív tulajdonosok) a meglévő e-mail-beállításokból jönnek; a küszöbök (−30% kattintás stb.) a `ANOMALY_DEFAULTS`-ban vannak.
- **Google Merchant Center fiók (S6.7):** a Merchant-kapcsolathoz Merchant Center fiók kell, amelyhez a tulajdonos Google-fiókja hozzáfér (Google-kapcsolat → Merchant Center-fiók választó); a termékfeed beküldése és a fiók ellenőrzése a tulajdonos dolga. Az AI-jelölés csak akkor kerül a feedbe, ha az AI-író (R7) a `nameAi`/`descriptionAi` jelzőt beállítja.
- Anthropic API-kulcs és havi AI-keret (S7.1): az AI-funkciók (R7–R9) csak kulccsal futnak (Integrációk → Anthropic, vagy `ANTHROPIC_API_KEY`); a havi keret alapértéke 20 USD (80%-nál e-mail, 100%-nál leállás), az AI-beállítások oldalon állítható. Az árlista és a modell-útválasztás alapértékei a SPEC-GROWTH 6. fejezetéből valók, a szolgáltató árlistájával időnként egyeztetni kell.
- Román megszólítás és márkahang-alapértékek (S7.2): a román szövegek alapból tegeznek („tu”), a magyar tegez, az angol „you”; a tiltott kifejezések listája üres. Az alapértékek a `/admin/growth/ai/voice` oldalon módosíthatók; `TODO(owner-decision)` a `src/domain/growth/brand-voice.ts`-ben.
- Autopilot-értesítés (S7.4): az automatikusan alkalmazott javaslatokról az inbox „Eredmények” fülje és a „Mai teendők” szól, külön e-mail nincs; ha kell, az S8.3-ban bekötjük a reggeli összefoglalóba. `TODO(owner-decision)`: kérsz e-mail értesítést is?
- A szabályból készülő javaslatok (404 → átirányítás, hiányzó alt) címe és indoklása magyarul tárolódik, az angol admin is ezt látja (S8.1). Ha kell, nyelvfüggő megjelenítésre cserélhető. `TODO(owner-decision)`
- **Heti SEO-jelentés e-mail (S8.4):** a heti jelentést ugyanaz a kapcsoló küldi e-mailben, mint a napi összefoglalót (Növekedés → Napi összefoglaló), külön kapcsoló nincs. Kell-e külön be-/kikapcsolás, vagy más időpont (most hétfő 08:00 után)? `TODO(owner-decision)`
- **Marketing e-mail: meglévő vevői kivétel (S9.2):** a szegmensek alapból csak a megerősített (double opt-in) feliratkozókat számolják. A „meglévő vevői kivétel” (Legea 506/2004, 12. cikk (2)) kapcsolója a Szegmensek oldalon alapból ki van kapcsolva, 24 hónapos vásárlási ablakkal; bekapcsolás előtt jogász erősítse meg a feltételeket (hasonló termékek, leiratkozás minden levélben). → TODO(owner-decision)
- **Brevo marketing e-mail (S9.3):** a Brevo-fiók és API-kulcs (Integrációk → Brevo), a küldő domain hitelesítése a Brevóban (SPF/DKIM/DMARC), a csomag napi küldési kerete (alap 300, az Integrációknál állítható), valamint az eladó adatai (név, cím, CUI a Beállításokban) – ezek kerülnek minden kampánylevél láblécébe; a Brevo adatfeldolgozóként kerüljön az adatkezelési tájékoztatóba (jogász). → TODO(owner-decision)
- **Meta (Facebook-oldal + Instagram) bekötése (S9.4):** Meta-fejlesztői app, a Facebook-oldal és egy Instagram professzionális fiók (az oldalhoz kötve) kell; hosszú élettartamú oldal-token az Integrációk → Meta kártyán, ügyféladat-hozzáféréshez Standard Access. Az Instagram napi közzétételi limitje fölött a poszt vár. A posztképen még nincs logó (`TODO(owner-decision)`), a hashtag-szám és a hang a márkahang-beállításból jön; a Meta adatfeldolgozóként kerüljön az adatkezelési tájékoztatóba ([JOGÁSZ TÖLTI KI]).
- **Havi stratégia automatikus készítése (S9.5):** alapból ki van kapcsolva (AI-költséggel jár, havi 1 Opus-kérés, 1 USD alatt); a tulajdonos a Havi stratégia oldalon kapcsolhatja be. A terv jóváhagyása csak vázlat-kampányokat és tartalomötleteket hoz létre; kiküldeni vagy pénzt költeni továbbra is külön jóváhagyás után lehet.
- **S9.7 – Hirdetések, 1. fázis:** (1) A Google Ads Editor CSV oszlopnevei és a licitstratégia-alapértelmezés (keresési: „Maximize clicks”, PMax: „Maximize conversion value”) legjobb tudás szerinti; az első importnál ellenőrizd, és jelezd, ha az Editor más oszlopot vár. (2) Napi keret-alap: 50 RON, megengedett sáv 5–1000 RON; a valódi keretet a platformon állítod. (3) A negatív kulcsszavak alaplistája (ro/hu/en) általános: nézd át nyelvenként. (4) Meta-alapértelmezés: Románia, 25–55 év, cél „értékesítés”, gomb „Vásárlás” – javaslatonként szerkeszthető. (5) A hirdetésszövegekre csak a determinisztikus ellenőrzés fut (ár, százalék/Omnibus, tulajdonság, tiltott kifejezés, hosszkorlát), a szerkesztő-AI nem (költség).
- Hirdetések vezérlése (S9.8): a Google Ads API eléréséhez fejlesztői token kell (Google Ads → API Center, alap hozzáférés jóváhagyása napokat vehet igénybe), a Google-kapcsolatot újra kell engedélyezni a Google Ads jogosultsággal (`/admin/growth/ads/control` → „Google Ads jogosultság megadása”), a Meta hirdetési tokennek `ads_read`/`ads_management` jogosultság és hirdetési fiók kell; a fiók pénzneme RON legyen. Az adapterek éles fiókkal nem próbáltak: először tesztfiókon próbáld ki. API-verziók: `GOOGLE_ADS_API_VERSION` (alap v21), `META_GRAPH_VERSION` (alap v21.0); időnként frissítendők.
- Hirdetések vezérlése (S9.8): havi költési plafon alapból nincs (ilyenkor költést emelő változtatás tiltott); a plafon elérésekor a worker automatikusan szünetel minden kampányt; a ±20%-os napi keretlépés és a 5–1000 RON napi keret határai alapértékek (`src/domain/growth/ads-control.ts`).
- Kampányriport (S9.9): az e-mail- és közösségi-poszt csatornának nincs mért költsége (Brevo-csomag, munkaidő), ezért ROAS csak a hirdetéseknél van; ha a költséget is be akarod számolni, add meg havi összegét. A bevétel áfával együtt, a rendelés pillanatnyi összegéből számít; a kampányhoz rendelés a `utm_campaign` név egyezésén (vagy `név-` előtagján) múlik, ezért a hirdetési platformon a kampány neve a shop kampányának UTM-nevével kezdődjön.

## Napló


## S0.1 – Projektváz (2026-12-11)
- Kész: Next.js 16 váz (TS strict, pnpm, ESLint 9 flat, Prettier, Vitest, Playwright), `/api/health`, worker belépési pont (esbuild-csomag), Dockerfile + Compose (postgres, app, worker; caddy a `proxy` profilban), `.env.example`, README
- Tesztek: 1 unit, 2 e2e – zöld; `pnpm build` zöld; `docker compose config` valid (Docker démon nincs a környezetben, az image build nem futtatható itt)
- Megnézhető: `docs/design/` a design-terv oldalai PNG-ben
- Nyitott: a munka a kijelölt `claude/compassionate-meitner-btuyqv` ágon halad (nem közvetlenül `main`-en) → Döntésre vár

## S0.2 – CI/CD (2026-12-11)
- Kész: CI (format-check, lint, typecheck, unit, build + e2e Postgres szolgáltatással), staging telepítő job titkok nélkül kihagyódik (külön `staging-secrets` job a kapu), `scripts/deploy.sh`
- Tesztek: workflow YAML parse és `sh -n` rendben; a tényleges futás GitHubon még nem ellenőrzött (a push a hiányzó GitHub-hozzáférés miatt 403)
- Megnézhető: `.github/workflows/ci.yml`
- Nyitott: GitHub App telepítése/újracsatlakozás a pushhoz; staging szerver és `STAGING_*` titkok → Döntésre vár (már fent)

## S0.3 – Design rendszer (2026-12-11)
- Kész: tokenekből generált Tailwind téma (nincs alap paletta), Fraunces/Inter latin-ext saját hosztolással, 12 UI + 8 bolti komponens, pénzformázó (1.249,99 lei / 1 249,99 lej / RON 1,249.99), `/dev/ui` katalógus, `pnpm screenshots <szelet>`
- Tesztek: 10 unit, 3 e2e – zöld; `pnpm build` zöld, `/dev/ui` éles módban 404
- Megnézhető: docs/progress/S0.3/ (dev-ui-390.png, dev-ui-1440.png) – a PDF 6. oldalával egyezik; az ékezetek (ș, ț) vesszősek
- Nyitott: a ProductCard jelenleg sima `<a>`-t használ, S0.4-ben nyelvfüggő Linkre cserélem

## S0.4 – i18n és keret (2026-12-11)
- Kész: háromnyelvű keret (RO előtag nélkül, `/hu`, `/en`), lefordított útvonalak (`/cos`, `/hu/kosar`, `/en/cart`…), fejléc + megamenü + mobilmenü + nyelvváltó + felső sáv + lábléc + cookie-banner váz + nyelvajánló sáv
- Tesztek: 21 unit (köztük kulcsteljesség), 10 e2e – zöld; `pnpm build` zöld
- Megnézhető: docs/progress/S0.4/ (home-{ro,hu,en}-{390,1440}.png) – a PDF 7. oldal fejléc/lábléc részével egyezik
- Nyitott: a `/cos`, `/promotii` stb. oldalak a saját szeletükben készülnek (most 404 a keretben); a lábléc cégadatai és az ANPC link helyőrző → S1.14/S1.16; hírlevél űrlap a láblécben S2.6-ban

## S0.5 – Adatmodell és seed (2026-12-11)
- Kész: teljes séma + init migráció, seed (17 kategória × 3 nyelv, 24 termék, 6 rendelés, admin), `pnpm db:migrate|db:seed|db:reset`, health DB-ellenőrzéssel, compose `migrate` szolgáltatás
- Tesztek: 34 unit/integrációs (köztük DB-teszt a `shop_test` adatbázison), 10 e2e – zöld
- Megnézhető: `pnpm db:seed` után az adatok; admin: admin@example.com / `SEED_ADMIN_PASSWORD` (alap: ChangeMe!2026 – élesben cserélni)
- Nyitott: TODO(owner-decision) GPSR gyártó-adatok, eladó adatai, kabinméretek (placeholder légitársaságok) → Döntésre vár

## S0.6 – Admin váz (2026-12-11)
- Kész: admin belépés (jelszó + TOTP, kötelező 2FA-beállítás QR-kóddal és helyreállító kódokkal, zárolás, replay-védelem), Owner/Operator szerepkörök, admin keret (oldalsáv, felső sáv, HU/EN váltó), AuditLog
- Tesztek: 51 unit, 6 admin e2e (+ a korábbiak) – zöld
- Megnézhető: docs/progress/S0.6/ (admin-login, admin-dashboard, admin-section-stub); helyben: `.env`-ben `AUTH_SECRET` és `APP_ENCRYPTION_KEY` (`openssl rand -base64 32`), `pnpm db:seed`, belépés admin@example.com / ChangeMe!2026 → 2FA beállítás
- Nyitott: az admin szekciók helyőrzők (saját szeletükben készülnek); globális admin keresés S1.13-ban

## R0 – Alapok: kiadás-összefoglaló (2026-12-11)
**Mit tud most az alkalmazás**
- Next.js 16 + TypeScript + Tailwind v4 váz, a téma a `design-tokens.json`-ból generálódik (`pnpm tokens`); egységes komponenskönyvtár (`/dev/ui`, élesben 404).
- Háromnyelvű bolti keret (RO előtag nélkül, `/hu`, `/en`): fejléc, megamenü, mobilmenü, nyelvváltó, lábléc, cookie-banner váz. Fordítási kulcsteljesség és ș/ț-ellenőrzés tesztelve.
- Teljes adatmodell (68 tábla, minden pénz egész szám), migrációk, seed (17 kategória × 3 nyelv, 24 termék, 6 rendelés, admin).
- Admin váz: belépés jelszóval + kötelező TOTP 2FA (helyreállító kódok, zárolás), Owner/Operator szerepkör, HU/EN admin, AuditLog.
- `GET /api/health` (DB-ellenőrzéssel), Dockerfile, docker-compose (postgres, migrate, app, worker, caddy), CI (lint, typecheck, test, e2e, staging-kapu).

**Indítás helyben**
1. `cp .env.example .env`, majd `AUTH_SECRET` és `APP_ENCRYPTION_KEY` kitöltése (`openssl rand -base64 32`), `DATABASE_URL` beállítása.
2. `pnpm install && pnpm db:migrate && pnpm db:seed && pnpm dev` (admin: `/admin`, admin@example.com / `SEED_ADMIN_PASSWORD`, alap: ChangeMe!2026 – első belépéskor 2FA-beállítás).
3. Teljes stack: `docker compose up` (a `proxy` profil a Caddy-t is indítja éles doménnel). Telepítés: `scripts/deploy.sh` + CI `deploy-staging` job (`STAGING_*` titkok).

**Döntésre vár** (részletek feljebb): márka/logó/domain, branch-stratégia (`main` vs. fejlesztői ág), staging szerver és titkok, GPSR gyártói adatok, eladó adatai, kabinméretek, GitHub App telepítése a push-hoz.

## S1.1 – Kategóriaoldal (2026-12-11)
- Kész: kategóriaoldal (`/genti/…`, HU/EN saját slugokkal): morzsamenü + BreadcrumbList JSON-LD, H1, „mai mult” leírás, alkategória-chipek, szűrők (ár-csúszka + mezők, szín-minták, anyag, márka, csak raktáron, kabinméret légitársaságonként), aktív szűrő-chipek, 6 rendezés, rács (variánsok egy kártyán), `?pagina=` linkek + „Încarcă mai multe”, üres állapot; a szűrők az URL-ben, szűrt lista `noindex` + kanonikus alap-URL, hreflang; a nyelvváltó a kategórián a másik nyelv slugjára visz; a menü már az adatbázisból jön
- Tesztek: 105 unit/integrációs (köztük DB-lekérdezések a seeden), 28 e2e – zöld
- Megnézhető: docs/progress/S1.1/ (category-genti, category-trolere, category-filtered, category-empty – 390/1440) – a PDF 8. oldalával egyezik
- Nyitott: a kártyák linkje a `/p/…` termékoldalra S1.2-ben él; gyorsvásárlás gomb és kívánságlista-szív S1.5/S1.9-ben; a facet-darabszámok és az SQL-alapú rendezés (nagy katalógushoz) TODO; a „Nou/Stoc limitat” küszöb beállítása S1.14

## S1.2 – Termékoldal (2026-12-11)
- Kész: termékoldal `/p/{slug}` (nyelvenként saját slug, román tartalék): galéria (bélyegképek, hover-nagyítás, teljes képernyő, mobilon görgethető), ár + Omnibus „cel mai mic preț” + áfa-megjegyzés az áfa-mód szerint, szín/méret választó (külön URL, méret megtartása színváltáskor), készlet + várható kézbesítés, mennyiség, kabin-ellenőrző, lenyílók (Descriere, Specificații, Livrare și retur, GPSR, Recenzii), mobil ragadós sáv, kapcsolódó és utoljára megtekintett termékek, JSON-LD Product + BreadcrumbList, OG, hreflang, nyelvváltó a másik nyelv slugjára
- Tesztek: 134 unit/integrációs (várható kézbesítés, Omnibus, variánsok, áfa, termék-betöltő a seeden), 38 e2e – zöld
- Megnézhető: docs/progress/S1.2/ (product-suitcase[-hu], 390/1440) – a PDF 9. oldalával egyezik
- Nyitott: „Adaugă în coș” és kívánságlista bekötése S1.5/S1.9; hűségpont-sor és mennyiségi kedvezmény táblázat S2.x; értékelések S2.7; ünnepnapok és az áfa-megjegyzés szövegei (EU_SME) beállításból TODO(owner-decision) S1.14

## S1.3 – Főoldal (2026-12-11)
- Kész: adatvezérelt főoldal (hero-carousel szünet/lapozás, kategóriacsempék, Noutăți, Promoții visszaszámlálóval, utazási útmutató légitársaság-szűrővel, USP-sáv), seed-elt blokkok és bannerek, ro/hu/en fordítás
- Tesztek: 144 unit/integrációs (countdown, home-blocks új), 44 e2e (főoldal 6 új) – zöld
- Megnézhető: docs/progress/S1.3/ (ro/hu/en, 390 és 1440 px)
- Nyitott: hírlevél blokk az S2.6-ban jelenik meg

## S1.4 – Keresés (2026-12-11)
- Kész: azonnali keresési javaslatok a fejlécben (kategóriák + termékek, billentyűzetes combobox, 200 ms debounce), `/cautare?q=` találati oldal (relevancia/ár/újdonság/név rendezés, kategóriaszűrő-chipek, lapozás, noindex, üres állapot), ékezetfüggetlen SQL keresés (`unaccent`, szavankénti egyezés + `pg_trgm` elgépelés-tűrés), az aktuális nyelv mezői + román név mindig kereshető
- Tesztek: 160 unit/DB (domain/search 10, DB keresés 6 új), 55 e2e (11 új) – zöld
- Megnézhető: docs/progress/S1.4/ (ro/hu/en eredmények, üres állapot, javaslatpanel; 390 és 1440 px)
- Nyitott: TODO(scale) az indexelés – most menet közbeni `unaccent` + `ILIKE`; néhány ezer terméknél tsvector/GIN index kell

## S1.5 – Kosár (2026-12-11)
- Kész: vendég-kosár adatbázisban, httpOnly süti-tokennel (frissítés után megmarad); hozzáadás a termékoldalról (összevonás, készletkorlát), `/cos` oldal (stepper, törlés, ingyenes szállítás sáv, összesítő áfa-megjegyzéssel, kedvezmény-megtakarítás, üres állapot, mobil ragadós sáv), fejléc-jelvény külön számláló sütiből (a layout statikus marad), készlethiány jelzése soronként
- Tesztek: 175 unit/DB (domain/cart 10, DB kosár 5 új), 64 e2e (cart 9 új) – zöld
- Megnézhető: docs/progress/S1.5/ (üres, ro/hu/en, termékoldal visszajelzéssel; 390 és 1440 px)
- Nyitott: kupon + hűségpont (S2.x), „Mută la favorite” (S1.9), vendég→fiók kosár-összefésülés (S1.9), gyors hozzáadás a kártyán, régi vendégkosarak takarítása (worker, S1.18)

## S1.6 – Pénztár utánvéttel (2026-12-11)
- Kész: egyoldalas pénztár (kapcsolat, román cím 42 megyés legördülővel, +40 telefon-normalizálás, 6 jegyű irányítószám, szállítási mód, utánvét díjjal, kötelező ÁSZF/adatkezelési jelölő, opcionális hírlevél, egyértelmű fizetési kötelezettséget jelző gomb), tranzakciós rendelésleadás (ár/készlet/szállítás/áfa újraellenőrzés, pillanatképek, EPR-csomagolás, várható kézbesítés, idővonal), dupla beküldés ellen védett, visszaigazoló oldal; nincs céges/CUI mező
- Tesztek: 198 unit/DB (romania, checkout, vatIncludedBani, DB rendelés 4 új), 70 e2e (checkout 6 új: ro/hu/en utánvétes rendelés, validáció, nincs céges mező) – zöld
- Megnézhető: docs/progress/S1.6/ (pénztár ro/hu/en, visszaigazolás; 390 és 1440 px)
- Nyitott: kártya (S1.7), e-mail (S1.8), fiókhoz kötés (S1.9), továbbítás (S1.15), hozzájárulás-napló (S1.16); a `/pagini/…` jogi oldalak S1.16-ban készülnek el

## S1.7 – Kártyás fizetés (2026-12-11)
- Kész: kártyás fizetés `PaymentProvider` adapteren át (Stripe Payment Element, RON egész baniban, idempotencia-kulcs rendelésenként; offline mock fejlesztéshez/e2e-hez, élesben mock nincs); a kártyás rendelés `AWAITING_PAYMENT`-ben jön létre, a visszaigazoló oldalon fizetési panel, sikertelen fizetés után újrapróbálható; `/api/webhooks/stripe` aláírás-ellenőrzéssel (hibás/hiányzó → 400), idempotens állapotváltás `PAID`/`CONFIRMED`; oldalbetöltéskori egyeztetés a webhook előtti visszatérésre
- Tesztek: 220 unit/DB (payment domain 8, provider+aláírás 8, DB fizetés 6 új), 73 e2e (payment 3 új) – zöld
- Megnézhető: docs/progress/S1.7/ (fizetési lépés 390 és 1440 px; a valódi Stripe Elements űrlap itt nem látható)
- Nyitott: éles Stripe-kulcsok (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY) az adminban/env-ben → Döntésre vár; a valódi Elements űrlap és a Stripe-hívások hálózat nélkül nem futtathatók, ezért csak adapter-szinten (fake klienssel) tesztelt; visszatérítés S1.13

## S1.8 – Tranzakciós e-mailek (2026-12-11)
- Kész: tranzakciós levelek (megerősítés, expediálva, lemondva) a vevő nyelvén ro/hu/en: tiszta HTML+szöveg sablon a tokenek színeivel (`src/domain/order-email.ts`), `EmailTransport` adapter (SMTP/nodemailer, offline mock nem éles módban), küldés + `OrderEvent` (EMAIL) naplózás, duplikáció-védelem, hiba nem akasztja meg a rendelést; utánvétnél leadáskor (`after()`), kártyánál a sikeres fizetés után megy a megerősítés (visszavonási tájékoztató + formular-de-retragere link benne)
- Eltérés a SPEC-től: React Email helyett sima HTML-sablon (a csomag elavult/nem támogatott); az „expediálva” és „lemondva” levelet az admin (S1.13) hívja, az újrapróbálás a workerből S1.15-ben
- Tesztek: 244 unit/DB (köztük sablon-snapshot 3 nyelven, esemény + duplikáció, hibás küldő), 73 e2e (utánvét ro/hu/en és kártya: tárgy és eseményszám) – zöld
- Megnézhető: docs/progress/S1.8/ (email-ro-390/1440, email-hu-390 – a levél renderelt HTML-je)
- Nyitott: TODO(owner-decision) feladó cím és SMTP-szolgáltató → Döntésre vár

## S1.9 – Vásárlói fiók (2026-12-11)
- Kész: vásárlói fiók – regisztráció (bcrypt, hozzájárulás-napló a látott szöveggel), belépés külön Auth.js példánnyal (saját süti és JWT-só: az admin-token nem érvényes vásárlóként), jelszó-visszaállítás (egyszeri, hash-elt, 1 órás link e-mailben; a válasz nem árulja el, létezik-e a cím), vendégkosár-összefésülés belépéskor; fiók oldalak (áttekintés, rendelések + részletek követési linkkel, címek, kedvencek, beállítások: név/telefon/nyelv/hírlevél), GDPR-adatletöltés (JSON) és törlési kérelem (+ `anonymizeCustomer`, admin használja majd), kedvenc-szív a termékoldalon és a kártyákon, „Mută la favorite” a kosárban, bejelentkezve előtöltött pénztár és a fiókhoz kötött rendelés
- Tesztek: 267 unit/DB (domain, regisztráció, visszaállítás lejárata/egyszeri használata, kosár-összefésülés, címek, kedvencek, export, anonimizálás), 81 e2e – zöld (a teljes csomag) (regisztráció → cím → rendelés → megjelenik a fiókban; idegen rendelés 404; védett oldalak átirányítanak; visszaállítás; export)
- Megnézhető: docs/progress/S1.9/ (login, register, account, orders, addresses, favorites, settings – ro 390/1440; login hu, register en)
- Nyitott: TODO(owner-decision) a korábbi vendégrendelések fiókhoz kötése e-mail-megerősítés nélkül nem történik meg (csak a belépve leadott rendelések kötődnek); jelszócsere után a régi munkamenetek lejáratig érvényesek (JWT) – S1.18 előtt nézendő; a korlátozás az `x-forwarded-for`-ra épül → a Caddy-nek felül kell írnia (S1.18)

## S1.10 – Admin termékek (2026-12-11)
- Kész: admin termékek – lista (keresés név/SKU/márka szerint, állapot-, kategória-, készletszűrő, rendezés, lapozás), tömeges műveletek (állapot, ár ±% kerekítéssel, kategóriához adás), új/szerkesztő űrlap fülekkel (alapadatok + 3 nyelvű név/slug, leírás ro|hu|en, tulajdonságok és méretek, képek, ár + árrés-számoló, készlet, SEO, beszállító, GPSR + EPR csomagolás); mentés egy tranzakcióban, árváltozás → `PriceHistory`, minden írás az `AuditLog`-ba; képfeltöltés byte-ellenőrzéssel (jpg/png/webp, 5 MB, sorrend, ro alt, törlés) az `UPLOAD_DIR` alá, `/files/…` útvonalon kiszolgálva
- Tesztek: 301 unit/DB (árrés 12, űrlap-validáció 11 + parser 3, admin üzenetek hu/en egyezése, DB: létrehozás, duplikált SKU/slug, ártörténet, lista, tömeges műveletek, képek), e2e: admin-products 2 új (operátor létrehoz → ro/hu/en boltban látszik, kép, hibás fájl, tömeges archiválás, anonim feltöltés 401) – zöld
- Megnézhető: docs/progress/S1.10/ (lista, új termék, szerkesztés alapadatok/ár/képek – hu admin, 390 és 1440 px)
- Nyitott: TODO(owner-decision) az árrés alapja (bruttó vagy nettó beszállítói ár; most bruttó, mert az eladó nem vonhat le áfát) → Döntésre vár; árfolyam/árrés/kerekítés beállítások az S1.14 adminban; kategória-/tulajdonságkezelés S1.12, CSV S1.11

## S1.11 – Admin CSV import/export (2026-12-11)
- Kész: admin CSV import/export – RFC 4180 értelmező/író (`,` `;` tab felismerés, BOM, sortörés és idézőjel cellában, képlet-injekció elleni `'` előtag exportnál, importnál visszafejtve), oszlop-leképezés (ismert fejlécek automatikusan, a többi legördülőből), próbafuttatás, SKU szerinti létrehozás/frissítés (üres cella nem ír felül), nyelvenkénti oszlopok (`name_ro|hu|en`, slug, leírás, SEO, GPSR), kategóriakulcsok `|`-val, csomagolás `anyag:gramm|…`; ugyanaz a validáció és mentési út, mint az űrlapnál; hibás sorok sorszámmal és okkal listázva, a jók mentve; export a lista szűrőivel + sablon (`/api/admin/products/export`)
- Tesztek: 320 unit/DB (csv 7, import-leképezés 7, DB: 20 termékes fájl próbafuttatása és importja hibátlanul, részleges frissítés, 7 hibafajta sorszámmal, fájlszintű hibák, export→import körút), e2e: admin-product-import 2 új – zöld; teljes csomag: 85 e2e zöld
- Megnézhető: docs/progress/S1.11/ (üres import oldal, leképezés + próbafuttatás eredménye hibás sorokkal – 390 és 1440 px)
- Nyitott: az importnak most nincs képoszlopa és tulajdonság-oszlopa (S1.12 után, ha kell); az export termékenként egy lekérdezés (TODO(scale)); az `Új termék` kötelező mezői (márka, román név, ár) a fájlban is kötelezőek

## S1.12 – Admin kategóriák és tulajdonságok (2026-12-11)
- Kész: admin kategóriák – fa nézet (húzással: sor közepére = alkategória, széle = elé/mögé; nyilak, behúzás/kihúzás gombok billentyűzetről is), legfeljebb 3 szint, kör- és mélységellenőrzés, slug-egyediség testvérek között, 3 nyelvű név/slug/leírás/SEO, kép, aktív/menüben látszik, szűrő-attribútumkészlet (a bolt szűrői ebből jönnek), törlés védelme (alkategória vagy termék esetén tiltott); admin tulajdonságok – lista + szerkesztő (típus, nyelvenkénti név, opciók sorrenddel/színkóddal), típus zárolva használat közben, védett/használt tulajdonság nem törölhető; minden írás az `AuditLog`-ba
- Tesztek: 340 unit/DB (kategória-űrlap 7, tulajdonság-űrlap 6, parser tesztek, DB 5 új: mentés/mozgatás/ciklus/törlés/opciók), e2e: admin-taxonomy 2 új (operátor tulajdonság → kategóriák → nyilak, behúzás, húzás, bolti szűrő, törlésvédelem; anonim tiltás) – zöld; account.spec hidratálási versenyhelyzetei megszüntetve (`e2e/support/hydration.ts` `clickUntil`, új tanulság az AGENTS.md-ben)
- Megnézhető: docs/progress/S1.12/ (kategóriafa, új/szerkesztő kategória, tulajdonságok lista/szerkesztő – hu admin, 390 és 1440 px)
- Nyitott: a kategóriafa nem tud egyszerre több elemet mozgatni; a kategória-törlés nem helyez át termékeket (előbb át kell tenni őket) – nincs döntésre váró kérdés

## S1.13 – Admin rendelések (2026-12-11)
- Kész: admin rendelések – állapotgép (SPEC 5.5; 11 állapot, tiltott átmenet nem írható, kártyás rendelés kifizetés nélkül nem igazolható/adható fel, feladáshoz követőszám kell, kézbesített/lezárt/feladott nem mondható le), lista (állapot-fülek számlálóval, keresés szám/név/e-mail/telefon/követőszám szerint, fizetési mód, dátum, rendezés, lapozás, CSV export), részletek idővonallal (állapotváltás, e-mail, fizetés, integráció), állapotváltás versenyhelyzet ellen védve (`updateMany where status = régi`), feladás követőszámmal → `order_shipped` e-mail, követőszám javítása újraküldéssel, lemondás → `order_cancelled`, belső megjegyzés, Stripe-visszatérítés az adapteren át (részleges is, idempotencia-kulccsal; teljes visszatérítés visszaküldés közben → `REFUNDED`), e-mail újraküldése; felső sáv globális keresője (rendelés, termék, vásárló – jogosultság szerint)
- Tesztek: 500 unit/DB (állapotgép 137, lista-szűrők 6, követési adatok 4, Stripe refund 3, DB 10: teljes folyamat, tiltott átmenetek, verseny, követőszám, megjegyzés, kártya-visszatérítés, lista/CSV/keresés), e2e: admin-orders 2 új – zöld; teljes csomag 89 e2e zöld
- Megnézhető: docs/progress/S1.13/ (rendeléslista, utánvétes és feladott kártyás rendelés részletei, keresés – hu admin, 390 és 1440 px)
- Nyitott: továbbítás a beszállítónak (S1.15), számla (R3), visszaküldések (RMA) és vásárlói adatlap (S2.9), pontok/kupon visszavonása lemondáskor (S2.x); tömeges rendelésművelet nincs; a lemondás nem szakítja meg a függő Stripe-fizetést (a késői befizetés „visszatérítés szükséges” jelzést kap) – nincs döntésre váró kérdés

## S1.14 – Admin beállítások (2026-12-11)
- Kész: admin beállítások (6 fül, csak OWNER): bolt és eladó adatai, áfa-mód/kulcs és megjegyzések (csak új rendelésekre hat, a rendelés pillanatképet őriz), szállítási és fizetési módok (díj, ingyenes határ, utánvét-díj, napok, zárási idő, nyelvenkénti név; az utolsó engedélyezett mód nem kapcsolható ki), Stripe-kulcsok és SMTP titkosítva (a böngészőnek csak „beállítva” jelzés megy, törölhető), árrés/kerekítés/költségalap, árfolyam (BNR napi XML letöltés vagy kézi érték), ünnepnapok és „korlátozott készlet” küszöb, légitársasági kabinméretek CRUD; minden mentés auditnaplózott, a titkok `[secret]`-ként
- Bekötve: fejléc/lábléc/e-mailek/breadcrumb márkanév és domain, ingyenes szállítási sáv, kézbesítési becslés ünnepnapokkal, e-mail és Stripe adapter (beállítás → környezeti változó → mock), BNR-árfolyam az árazásban
- Tesztek: 533 unit/DB (settings-form 22, BNR 4, DB 7 új), e2e: admin-settings 1 új (szállítási díj, validáció, Stripe-titok nem kerül vissza, áfa-mód + audit) – zöld; teljes csomag 90 e2e zöld
- Megnézhető: docs/progress/S1.14/ (6 fül, hu admin, 390 és 1440 px)
- Nyitott: logó/favicon feltöltés még nincs (helyőrző); MNB-árfolyam nincs (BNR + kézi) – TODO(owner-decision) → Döntésre vár; napi BNR-frissítés a háttérfeladattal jön (S1.15)

## S1.15 – Beszállítói továbbítás (2026-12-11)
- Kész: beszállítói továbbítás – `SupplierAdapter` interfész (SPEC 6.1), ManualAdapter (rendelőlap CSV, letölthető a rendelés oldaláról) és EmailAdapter (levél + CSV melléklet a beszállítónak), idempotens továbbítás (feltételes `updateMany` zárolás + `CONFIRMED → FORWARDED` csak ha az állapot még az; dupla kattintás/két worker/közbeni lemondás nem küld kétszer), hibánál 5 próba 1 perc → 10 perc → 1 óra → 6 óra várakozással, utána „kézi beavatkozás kell” jelzés az irányítópulton és az Integrációk oldalon, „Újrapróbálás” gomb; CSV-s készletfrissítés (beszállítói SKU, tartalékként saját SKU; ismeretlen/hibás sorok jelentve); Integrációk oldal (csak Tulajdonos): mód, e-mail cím, automatikus továbbítás, kapcsolat tesztelése, futásnapló; a rendelés oldalán „Továbbítás a beszállítónak” + rendelőlap
- Worker: **pg-boss helyett DB-alapú ütemező** (percenként: továbbítandó rendelések, ha az automatikus mód be van kapcsolva; napi BNR-frissítés) – nincs extra függőség, a sor a Postgres, a zárolás feltételes update, ezért kétszer futtatva is biztonságos; `pnpm build:worker` + indítás ellenőrizve
- Tesztek: 554 unit/DB (supplier 14 új, DB 7 új: kézi/e-mail mód, 3 párhuzamos hívás = 1 levél, ütemezett újrapróbálás és leállás az 5. hibánál, kifizetetlen kártyás/lemondott rendelés, worker automata mód, kapcsolat mentése/teszt, készlet-CSV), e2e: admin-supplier 1 új – zöld; teljes csomag 91 e2e zöld
- Megnézhető: docs/progress/S1.15/ (Integrációk, rendelés beszállító-panellel, irányítópult – hu admin, 390 és 1440 px)
- Nyitott: TODO(owner-decision) a beszállítói összekötés végleges módja (Manual/E-mail kész; Feed és Shoprenter az R2-ben); a beszállítói visszaigazolás és a követőszám kézzel rögzítendő (állapotváltás a rendelés oldalán); PDF rendelőlap nincs (CSV) → Döntésre vár

## S1.16 – Jogi minimum (2026-12-11)
- Kész: háromnyelvű statikus oldalak (csak „[JOGÁSZ TÖLTI KI]” helyőrző; hu/en alján „a román változat az irányadó”), cookie-banner (csak szükséges / mind / beállítások kategóriánként, újranyitás a láblécből és a cookie-oldalról), Consent Mode v2 + GA4/Meta Pixel csak hozzájárulás után (azonosítók: Beállítások → Bolt), hozzájárulás-napló (cookie és pénztár: ÁSZF + adatkezelés + hírlevél), elállási nyilatkozat űrlap + letölthető minta (.txt), eladói adatok a láblécben és a kapcsolat oldalon
- Tesztek: 13 unit (domain/legal), 6 DB, 3 e2e (legal.spec) – zöld; teljes unit/DB 573 zöld
- Megnézhető: docs/progress/S1.16/
- Nyitott: TODO(owner-decision) bolt kapcsolati e-mail az elállási értesítésekhez (CONTACT_EMAIL tartalék) → Döntésre vár; jogi szövegeket a jogász tölti ki

## S1.17 – SEO (2026-12-11)
- Kész: nyelvenkénti sitemap (`/sitemap.xml` index → `/sitemaps/{ro,hu,en}.xml`; ro mindent, hu/en csak a saját fordítással – név + leírás – rendelkező termékeket/kategóriákat/oldalakat sorolja, `xhtml:link` alternatívákkal és `lastmod`-dal), `robots.txt` (admin, api és a privát folyamatok mindhárom nyelven tiltva, sitemap-hivatkozással), hreflang `ro-RO`/`hu-RO`/`en`/`x-default` a főoldalon, kategóriákon, termékeken és statikus oldalakon (csak a létező nyelvek); nem lefordított hu/en oldal: canonical a románra + `noindex`; Open Graph (webhely, nyelv, cím, leírás, kép) mindenhol, Twitter-kártya, Organization + WebSite JSON-LD a főoldalon; a kosár/pénztár/fiók/keresés már `noindex` volt
- Átirányítás-kezelő: `proxy.ts` a `Redirect` táblából (5 mp-es gyorsítótár, találatszámláló), admin `/admin/redirects` (lista, új, törlés; 301/302/307/308; foglalt útvonal, duplikáció, önmagára mutatás és hurok ellen védett; auditnaplózott; Operátor is használhatja)
- Tesztek: 20 unit (seo) + 3 (paths), 2 DB, e2e: seo.spec 5 új (robots, sitemap-index + minden listázott oldal 200, hreflang/canonical/noindex a terméken, főoldal JSON-LD + kategória/oldal hreflang, admin átirányítás 301-gyel) – zöld; teljes csomag 99 e2e zöld; a generált XML `xmllint`-tel jól formált
- Megnézhető: docs/progress/S1.17/ (admin átirányítások – 390 és 1440 px)
- Nyitott: automatikus 301 slug-változáskor és a külső validátorok (Google Rich Results, hreflang-ellenőrző) élesben futtatandók; TODO(owner-decision) az átirányítás-kezelő csak kézi, nincs CSV-import → Döntésre vár

## S1.18 – Élesítés (2026-12-11)
- Kész: napi adatbázis-mentés (worker: `pg_dump -Fc` a `backups` kötetbe, `.partial` → átnevezés, 30 napos megőrzés, a legfrissebb mindig marad), admin Beállítások → Mentés (utolsó mentés ideje, fájlok, „Mentés most”, auditnaplózva), `scripts/restore.sh` + README „Mentés és visszaállítás”; éles konfiguráció: `pnpm check:env` (a `deploy.sh` futtatja; kötelező kulcsok, fejlesztői alapértékek tiltva), app-port csak `127.0.0.1`-en, Caddy felülírja az `X-Forwarded-For`-t + biztonsági fejlécek, Dockerfile `postgresql-client-16` (PGDG), README „Éles telepítés új VPS-re” és „Frissítés”
- Teljesítmény/a11y: a cookie-banner szerveroldalon renderelődik (ő volt az LCP-elem), `inlineCss` (nincs render-blokkoló CSS); Lighthouse mobil (éles build, szimulált lassú 4G): teljesítmény főoldal 86, kategória 87, termék 86, kosár 88 (előtte 81/86/75), akadálymentesség 99–100, bevált gyakorlatok 96, SEO 92 (a kosár szándékosan `noindex`); axe (WCAG A/AA): 8 oldalon nincs kritikus/súlyos hiba (`e2e/a11y.spec.ts`)
- Tesztek: 613 unit/DB (backup 9, env-check 6, DB: mentés → üres adatbázisba visszaállítás → adategyezés, hibás dump nem hagy `.partial`-t), e2e: admin-backup 1 + a11y 8 új – teljes csomag 108 e2e zöld
- Megnézhető: docs/progress/S1.18/ (Mentés fül – 390 és 1440 px)
- Nyitott: Docker nem érhető el ebben a környezetben, ezért az image build, a Caddy-konfiguráció és a `restore.sh` éles VPS-en még kipróbálandó (a mentés/visszaállítás logikája DB-teszttel igazolt); CSP-fejléc nincs (inline szkriptek miatt, R3 biztonsági kör); a mentések ugyanazon a gépen vannak → külső másolat kell (README) – nincs új döntésre váró kérdés

## R1 – Eladható alap: kiadás-összefoglaló (2026-12-11)
**Mit tud most az alkalmazás**
- **Bolt (RO előtag nélkül, `/hu`, `/en`, lefordított URL-ek):** főoldal admin-szerkeszthető blokkokkal, kategóriaoldal szűrőkkel/rendezéssel, termékoldal (galéria, variánsok, készlet, várható kézbesítés, kabinméret-ellenőrző, GPSR, JSON-LD), keresés javaslatokkal, kosár, pénztár (csak magánszemély; utánvét és Stripe-kártya), rendelés-visszaigazolás, vásárlói fiók (rendelések, címek, kívánságlista, GDPR-export/törlés).
- **Admin (hu/en, kötelező 2FA, Tulajdonos/Operátor):** termékek (űrlap, CSV import/export), kategóriák és tulajdonságok, rendelések (állapotgép, követőszám, e-mailek, Stripe-visszatérítés), beállítások (bolt/eladó, áfa-mód, szállítás és fizetés, árazás/árfolyam, kabinméretek, e-mail, követőkódok, mentés), integrációk (beszállító: Kézi és E-mail adapter, idempotens továbbítás újrapróbálással, készlet-CSV), átirányítás-kezelő, audit-napló.
- **Jogi minimum és SEO:** háromnyelvű statikus oldalak helyőrzőkkel (jogi szöveget a jogász tölti ki), cookie-banner + Consent Mode (követőkód csak hozzájárulással), hozzájárulás-napló, elállási űrlap; nyelvenkénti sitemap, robots, hreflang/canonical, Open Graph, 301-kezelő.
- **Üzemeltetés:** Docker Compose (postgres, migrate, app, worker, Caddy HTTPS), napi mentés 30 napos megőrzéssel + visszaállítási útmutató, `pnpm check:env`, CI. Minőség: 613 unit/DB teszt, 108 e2e, Lighthouse mobil ≥ 85, axe kritikus hiba nélkül.

**Indítás és telepítés** – részletesen a `README.md`-ben
1. Helyben: `cp .env.example .env` (kulcsok: `openssl rand -base64 32`), `pnpm install && pnpm db:migrate && pnpm db:seed && pnpm dev`, a háttérfeladatokhoz `pnpm worker`; admin: `/admin` (seed-admin, első belépéskor 2FA).
2. Éles VPS: Docker telepítése → `git clone` → `.env` kitöltése (`DOMAIN`, `APP_URL`, kulcsok, `POSTGRES_PASSWORD`) → `./scripts/deploy.sh` (ellenőrzés, build, migráció, Caddy HTTPS) → első adatok: `SEED_FORCE=1 … pnpm db:seed` (csak üres adatbázison) → belépés, 2FA, eladói adatok, saját katalógus (CSV-import).
3. Frissítés: `git pull && ./scripts/deploy.sh`. Mentés/visszaállítás: Admin → Beállítások → Mentés, `./scripts/restore.sh <fájl>`.

**Döntésre vár** (részletek a lista elején): márka/logó/domain · ág-stratégia és GitHub App a pushhoz (a commitok helyben vannak, a push 403) · staging szerver · GPSR gyártói adatok, eladó adatai, kabinméretek · Stripe- és SMTP-adatok · utánvét díja, ingyenes szállítás küszöbe · árrés-alap · árfolyam-forrás (BNR/MNB) · ünnepnapok · beszállítói mód (Kézi/E-mail; Feed/Shoprenter az R2-ben) · jogi szövegek (jogász) és az elállási értesítések e-mail címe · éles indítás demo adatok nélkül · átirányítások kezelése (csak kézi).
**Nem kipróbált itt:** Docker image build, Caddy és `restore.sh` éles VPS-en (a környezetben nincs Docker); valódi Stripe-hívások és SMTP (mock/fake klienssel tesztelt).

## S2.1 – Akciók (2026-12-11)
- Kész: időzített akciók (százalék vagy fix akciós ár; termék / kategória alkategóriákkal / variánscsoport célzás), olvasáskor érvényesülő ár (kezdés/vége magától), áthúzott régi ár + akciós jelvény + visszaszámláló a terméken, kártyákon, főoldalon, kosárban és a rendelés pillanatképében; az Omnibus „legalacsonyabb ár” az akciós ártörténetből számol; admin: Marketing → Akciók (lista állapottal, szerkesztő, törlés, napló)
- Tesztek: 29 új unit (promotion, promotion-form), 4 új DB teszt (ár időablakban, kosár/rendelés ár, fix ár sosem emel, cél-validáció), 2 új e2e; teljes gate zöld
- Megnézhető: docs/progress/S2.1/ (admin lista + űrlap, akciós termékoldal, kategória)
- Nyitott: az ár szerinti szűrő/rendezés és a keresés még az alapárat használja (nem akciósat); a főoldali „Promoții” visszaszámláló a blokk kézi beállítása marad

## S2.2 – Kuponok (2026-12-11)
- Kész: kuponok (%, fix lej, ingyenes szállítás; minimum kosárérték, érvényesség, összes és vásárlónkénti limit, termék/kategória szűkítés, kombinálhatóság); kosárban kuponmező (alkalmaz/eltávolít, ok szerinti hibaüzenet, rate limit), összegző sor a kosárban és a pénztárban; a rendelés újraellenőrzi a kupont zárolt kuponsorral (limit verseny ellen), pillanatképet és `CouponRedemption`-t ment; lemondáskor a felhasználás visszajár; admin Marketing → Kuponok (lista használattal, szerkesztő, törlés csak használatlan kuponra)
- Sorrend (`src/domain/pricing.ts`): akciós ár → mennyiségi → kupon → hűségpont → szállítás/utánvét, minden kedvezmény a maradék áruértékre plafonozva; az ingyenes szállítási küszöb a kupon utáni áruértéken számol
- Kombinálhatóság: a nem kombinálható kupon csak teljes árú (nem akciós) sorokra érvényes, és mennyiségi kedvezmény mellett nem használható
- Tesztek: 28 új unit (coupon, pricing, coupon-form, checkout), 10 új DB (kosár, indoklás, kombinálhatóság, rendelés pillanatkép, limitek, verseny, lemondás), 3 új e2e; teljes gate zöld
- Megnézhető: docs/progress/S2.2/ (admin lista + űrlap, kosár kuponnal, elutasított kupon)
- Nyitott: kártyás, fizetésre váró rendelés is lefoglalja a kupont (automatikus lejárat-lemondás még nincs); a mennyiségi kedvezmény és a hűségpont a `discountedTotals`-ban előkészített, az S2.3 / S2.5 köti be

## S2.3 – Mennyiségi kedvezmény (2026-12-11)
- Kész: kosárérték-alapú (mennyiségi) kedvezmény: a legmagasabb elért sáv %-a az egész áruértékre (akciós árak után); termékoldali sávtáblázat, kosárban „még X lej a következő sávig" jelzés + sor az összegzőben, pénztári összegző sor; a rendelés pillanatképet ment (`volumeDiscountBani`); admin Marketing → Mennyiségi kedvezmény (sávok táblázatként: hozzáadás, törlés, be/ki, naplózva)
- Sorrend és kombináció: akciós ár → mennyiségi → kupon; a kupon a mennyiségi kedvezmény utáni értéken számol, a nem kombinálható kupon mennyiségi kedvezmény mellett tiltott; az ingyenes szállítási küszöb a kedvezmények utáni áruértéken dől el
- Tesztek: 12 új unit (volume-discount, pricing), 5 új DB (mentés/validáció, következő sáv, sáv utáni összeg, kupon-kombináció, rendelés pillanatkép), 1 új e2e; teljes gate zöld
- Megnézhető: docs/progress/S2.3/ (admin sávok, termékoldali táblázat, kosár kedvezménnyel)
- Nyitott: a demo sávok (300/400/500 lej, 3/4/6%) kikapcsolva vannak a seedben, az adminban kapcsolhatók be; a % kijelzés tizedesvessző nélküli (3,5% → 3.5)

## S2.4 – Főoldal-szerkesztő, bannerek, felső sáv (2026-12-11)
- Kész: főoldali blokkok szerkesztője (hero, kategória csempék, újdonságok, akciók, utazási útmutató, előnyök sáv, hírlevél): típusonként séma-alapú űrlap, RO/HU/EN szövegek mezőnkénti román tartalékkal, láthatóság + időzítés, fel/le rendezés, új blokk/törlés; hero bannerek (kép feltöltés, időzítés, rendezés); felső sáv üzenetei (nyelvenként, időzítve, üres esetén a beépített sorok); mindegyik auditált
- Tesztek: 16 új unit (űrlap-validáció, felső sáv), 8 DB teszt, 3 e2e – zöld (összesen 728 unit/DB)
- Megnézhető: docs/progress/S2.4/ (admin lista, hero/USP szerkesztő, felső sáv, főoldal egyedi sávval)
- Nyitott: a `newsletter` blokk megjelenítése az S2.6-ban (hírlevél); banner kép átméretezés nincs (feltöltött méret marad)

## S2.5 – Hűségprogram (2026-12-11)
- Kész: hűségprogram teljes életciklusa: gyűjtés (kifizetett összeg 2%-a, 1 pont = 0,10 lej, mind beállítható), függő → beváltható 14 nappal a kézbesítés után, beváltás a kosárban (max. a kosár 50%-a, minimum 100 pont; a rendelés zárolt számlán újra ellenőrzi), lejárat (12 hónap, FIFO), főkönyv, kézi korrekció indoklással, visszavonás lemondáskor, regisztrációs bónusz; termékoldali „Câștigi X puncte", fiókoldali egyenleg + történet, admin `/admin/loyalty` (beállítások, számlák, főkönyv, nyitott kötelezettség lejben); worker-feladat a felszabadításhoz és lejárathoz
- Tesztek: 21 új unit (hűség-domain, űrlap, árazás), 11 DB (életciklus, verseny, lejárat, visszavonás, korrekció), 3 e2e – zöld
- Megnézhető: docs/progress/S2.5/ (fiók pontok, kosár pontokkal, admin lista és számla)
- Nyitott: a visszaküldés (RMA) általi pontvisszavonás az S2.9-ben kapcsolódik be (`reverseOrderPoints` kész); értékelési bónusz az S2.7-ben; születésnapi bónusz nincs (nincs születésnap-mező) → TODO(owner-decision); pontok pontos értékei (arány, érték, lejárat) → Döntésre vár

## S2.6 – Hírlevél (2026-12-11)
- Kész: dupla opt-in feliratkozás (lábléc + főoldali `newsletter` blokk, nyelvfüggő megerősítő/leiratkozó oldalak, sablonlevél 3 nyelven), HMAC-es egykattintásos leiratkozás, a fiók- és pénztári opt-in ugyanazt a folyamatot indítja; admin: lista, szűrés, CSV export (naplózva), elhagyott kosár késleltetés; worker: elhagyott kosár emlékeztető (csak aktív feliratkozó, kosaranként egyszer); szolgáltató-adapter interfész (jelenleg csak tárolás)
- Tesztek: 14 új unit, 10 DB, 4 e2e – zöld
- Megnézhető: docs/progress/S2.6/
- Nyitott: TODO(owner-decision) emlékeztető késleltetése (24 óra) → Döntésre vár; a küldő cím/domain (SPF/DKIM) még nyitott; a konkrét hírlevél-szolgáltató (pl. Brevo) bekötése későbbi

## S2.7 – Értékelések (2026-12-11)
- Kész: igazolt vásárlói értékelés (aláírt link a kézbesített rendelés soráról, soronként egy; vendég is írhat), moderálás adminból (jóváhagyás/elutasítás/visszavonás, nyilvános válasz, naplózva), értékelés-kérő e-mail 7 nappal a kézbesítés után (worker, rendelésenként egyszer), bónuszpont az első jóváhagyáskor bejelentkezett vásárlónak, csillagok a kártyákon és a termékoldalon (a variánsok közös értékelése), `aggregateRating` JSON-LD, „Scrie o recenzie” link a fiók rendelésén, demó értékelések a seedben
- Tesztek: 12 új unit, 7 DB, 3 e2e – zöld
- Megnézhető: docs/progress/S2.7/
- Nyitott: TODO(owner-decision) kérés késleltetése (7 nap) és bónusz (0 pont) → Döntésre vár; a „legjobb értékelés” rendezés még termékenként számol (a csoportos átlag később)

## S2.8 – Termékfeedek (2026-12-11)
- Kész: Google Merchant (XML), Meta (CSV) és compari.ro (XML) feed nyelvenként (`/api/feeds/<fájl>?lang=&token=`); akciós ár a normál mellett, készlet → elérhetőség, abszolút kép- és termékcímek, kategóriaút; hiányos termék (kép/leírás/márka nélkül) kimarad; hu/en csak a saját fordítással rendelkező terméket listázza; titkos, újragenerálható kulcs (állandó idejű összevetés, hibás kulcs/kikapcsolt feed = sima 404, noindex); `/admin/feeds`: címek, feedenkénti ki/be, utolsó lekérés, javítandó termékek, kulcs újragenerálása (naplózva, a kulcs nem kerül a naplóba)
- Tesztek: 13 unit (kimenetek újraparszolva fast-xml-parserrel és parseCsv-vel), 5 DB, 3 e2e – zöld; teljes csomag 816 unit + teljes e2e zöld
- Megnézhető: docs/progress/S2.8/
- Nyitott: TODO(owner-decision) compari.ro elemnevek ellenőrzése a partneri specifikációval; GTIN a terméken még nincs (identifier_exists=no) → Döntésre vár

## S2.9 – Admin vásárlók és visszaküldések (RMA) (2026-12-11)
- Kész: vásárlók modul (`/admin/customers`: lista keresés/hírlevél/címke/törlési kérelem szűrővel, összes költés – a lemondott és fizetetlen rendelések nélkül, a visszatérítés levonásával –, pontegyenleg, hírlevél-állapot; adatlap rendelés-előzménnyel, címkék szerkesztése, GDPR export JSON-ban és anonimizálás: a hírlevél-sor és a név az értékelésen is törlődik, a rendelések a könyvelés miatt megmaradnak, a napló nem tartalmaz e-mail címet); visszaküldések (RMA: `/admin/returns`, igény rögzítése a kézbesített rendelés oldalán tételenként és darabra, igényelve → jóváhagyva → megérkezett → visszatérítve vagy elutasítva; kártyánál a fizetési adapteren át, utánvétnél kézi rögzítéssel; a rendelés „Visszaküldés folyamatban”, majd nyitott igény nélkül vissza „Kézbesítve”-re, teljes visszatérítésnél „Visszatérítve”); a hűségpontok a visszatérített rész arányában, teljes visszatérítésnél teljesen visszavonódnak (a megfizetett pontok vissza is járnak); minden lépés az idővonalon és a naplóban
- Tesztek: 18 unit (állapotgép, mennyiségek, ellenőrzés, pontarány, költés, címkék, szűrők), 7 DB (kártyás lánc igény → visszatérítés mockkal → pontok visszavonva, részleges utánvét, versenyhelyzet, szűrők, vásárlói lista, GDPR), 3 e2e + 1 jogosultság – zöld; teljes csomag 841 unit + 134 e2e
- Megnézhető: docs/progress/S2.9/
- Nyitott: nincs vásárlói oldali visszaküldési űrlap és nincs e-mail a vásárlónak a visszaküldés állapotáról (az igényt az admin rögzíti) → TODO(owner-decision) Döntésre vár; a szállítási díj visszatérítése az operátor döntése (az összeg szerkeszthető)

## R2 – Marketing és hűség: kiadás-összefoglaló (2026-12-11)
**Mit tud most az alkalmazás (az R1-hez képest)**
- **Árak és kedvezmények:** időzített akciók (termék / kategória / variánscsoport, % vagy fix ár, jelvény, visszaszámláló, Omnibus-referenciaár az árelőzményből), kuponok (%, fix, ingyenes szállítás; minimum, limitek, szűkítés, kombinálhatóság), kosárérték-alapú mennyiségi kedvezmény; a rendelés minden kedvezményt pillanatképként ment.
- **Tartalom és marketing:** főoldal-szerkesztő (hero, csempék, termékblokkok szabállyal, USP-sáv, hírlevél-blokk, ütemezés), felső sáv üzenetei, hírlevél dupla opt-innel + egykattintásos leiratkozással + elhagyott kosár emlékeztetővel (worker) + CSV export, termékfeedek (Google Merchant, Meta, compari.ro; nyelvenként, titkos újragenerálható kulccsal, hiánylistával).
- **Hűség és visszajelzés:** hűségprogram (gyűjtés, függő → beváltható pont 14 nappal a kézbesítés után, beváltás a kosárban, lejárat, főkönyv, kézi korrekció), igazolt vásárlói értékelések moderálással, értékelés-kérő e-mail, csillagok és `aggregateRating` JSON-LD.
- **Admin:** vásárlók modul (lista, adatlap, összes költés, pontegyenleg, címkék, GDPR export + anonimizálás), visszaküldések (RMA: igény → jóváhagyás → megérkezett → visszatérítés kártyán vagy utánvéten; a hűségpontok arányosan visszavonódnak; a rendelés állapota követi), mindez az idővonalon és az audit-naplóban.
- **Minőség:** 841 unit/DB teszt, 134 e2e (zöld), minden szelethez képernyőképek a `docs/progress/S2.x/` alatt.

**Indítás és telepítés**: változatlan az R1-hez képest (`README.md`); új: a worker (`pnpm worker`) most már az elhagyott kosár és az értékelés-kérő e-maileket is küldi, a `pnpm db:migrate` két új migrációt futtat (értékelések, hűség), a feedek a `/admin/feeds` oldalon kapott címeken érhetők el.

**Új Döntésre vár tételek ebben a kiadásban** (részletek a lista végén): hűségprogram értékei · hírlevél: emlékeztető késleltetése, küldő domain (SPF/DKIM), szolgáltató (pl. Brevo) · értékelések: kérés késleltetése és bónusz · termékfeedek: compari.ro elemnevek ellenőrzése, vonalkód (GTIN) a terméken · visszaküldések: vásárlói űrlap és állapot-e-mail, szállítási díj visszatérítése.
**Ismert, szándékosan későbbre hagyott:** kártyás, fizetésre váró rendelés addig foglalja a kupont/pontot, míg le nem mondják · az ár-szűrő/rendezés az alapárat használja akciónál is · a „legjobb értékelés” rendezés termékenként számol · a főoldali „Promoții” visszaszámláló kézi · születésnapi bónusz nincs · logó/favicon feltöltés, MNB árfolyam, CSP fejléc.
**Nem kipróbált itt:** valódi Stripe-visszatérítés és SMTP/hírlevél-szolgáltató (mock/fake klienssel tesztelt), Docker/Caddy (nincs Docker a környezetben).

## S3.1 – FeedAdapter (2026-12-11)
- Kész: „CSV/XML feed” beszállítói mód (Integrációk → Beszállító): a feed címe (a címben lehet token) és az opcionális fejléc titkosítva tárolódik, mentés után csak a host látszik; formátum (CSV elválasztóval / XML elemútvonallal), cikkszám-, készlet- és ármező, nettó/bruttó ár, frissítési gyakoriság (min. 15 perc), „hiányzó termék készlete 0” kapcsoló; a worker percenként ellenőrzi, a futásnapló az ütemezés; „Szinkron most” gomb; a feedben szereplő, de nem párosított és a feedből hiányzó cikkszámok listája. A párosítás a beszállítói cikkszám, ennek hiányában a saját cikkszám; üres vagy hibás feed soha nem ír készletet. Védelmek: csak http(s), jelszó a címben tilos, élesben belső hálózati cím tilos (átirányításnál is), a fejléc idegen hostra nem megy át, 20 mp / 15 MB korlát.
- Tesztek: 16 unit (feed-olvasó, URL-ellenőrzés), 5 unit (letöltő: átirányítás, fejléc, méret), 6 DB (mentés titkosítva, szinkron CSV/XML, listák, hiányzó = 0, hibás feed, intervallum), 1 e2e (helyi http szerverrel); teljes csomag 868 unit + 135 e2e
- Megnézhető: docs/progress/S3.1/
- Nyitott: az ár-szinkron csak a beszállítói forint árat frissíti, az eladási árat nem számolja újra → TODO(owner-decision) Döntésre vár; a hiányzó termékek nullázása alapból ki van kapcsolva

## S3.2 – Shoprenter API adapter mock szerverrel (2026-12-11)
- Kész: „Shoprenter API” beszállítói mód (Integrációk): bolt neve, client id/secret (titkosítva, mentés után nem látszik), webhook kulcs (generált, újragenerálható; a cím az owner-nek látszik), frissítési gyakoriság, készlet-/ármező és „feladva/törölve” állapotok konfigurálhatók. Adapter: token lekérés és lejárat előtti (2 perc) megújítás közös gyorsítótárból, kliensoldali 3 kérés/mp korlát (egyenletes elosztás, 5% ráhagyással), 429-nél Retry-After vagy exponenciális visszalépés (4 újrapróbálás), elutasított tokennél egyszeri megújítás; termék-, készlet- és árlekérés oldalanként; rendelés-továbbítás idempotensen (a saját rendelésszám a kulcs: a már létező rendelést nem hozza létre újra); állapot-visszacsatolás lekérdezéssel (10 perc) és webhookkal (`order_confirm`, `order_status_change`): a webhook csak „ez a rendelés változott” jelzés, az állapotot az API-ból kérjük le, így hamisított hívás nem tud rendelést feladottra állítani; a „feladva” csak követőszámmal számít, a rendelés rendszer-művelettel SHIPPED lesz és a vásárló e-mailt kap; a beszállítói törlés csak jelölés az idővonalon. Worker: készletszinkron + állapotlekérdezés (csak a Shoprenteren át továbbított rendelésekre).
- Mock szerver: `tests/mocks/shoprenter/server.ts` (token lejárattal, 429-es korlát, XML válasz `Accept: application/json` nélkül, rendelések, hibainjektálás); minden teszt ezt használja.
- Tesztek: 15 domain unit, 14 adapter unit (token, 429, ütemezés, továbbítás, webhook), 8 DB (mentés, teszt, szinkron, továbbítás→SHIPPED lekérdezéssel és webhookkal, törlés-jelölés, hibás beszállító újrapróbálás), 1 e2e – zöld; teljes csomag 905 unit/DB + 136 e2e
- Megnézhető: docs/progress/S3.2/
- Nyitott: a Shoprenter pontos mezőnevei (termék-, rendelés-, webhook-törzs, webhook-aláírás) élő bolt nélkül a dokumentációból vannak leképezve → `TODO(verify-shoprenter-field)` a `src/domain/shoprenter.ts`-ben; Zellia API kliens (client id/secret) → Döntésre vár

## S3.3 – Számlázó adapter (2026-12-11)
- Kész: „Számlázó” kártya az Integrációk oldalon (Kézi / Számlázz.hu / Billingo; API-kulcs titkosítva és írható-csak, számlablokk-azonosító / számlaszám-előtag, Kapcsolat tesztelése) és „Számla” panel a rendelés oldalán (Kiállítás, PDF letöltése, Küldés újra e-mailben, Sztornó; az operátor is használhatja, az integrációk beállítása owner-only). A számla a rendelés mentett adataiból készül (tételek, kedvezmény-, szállítási és utánvétdíj-sorok, soronkénti áfa úgy kerekítve, hogy az összeg a rendelés áfájával egyezzen; magyar–román megjegyzés az áfa-módhoz). A kiállítás idempotens: a rendelést előbb feltételes frissítéssel „lefoglaljuk”, így két párhuzamos kérés is csak egy számlát hoz létre; az 5 percnél régebbi (összeomlott) foglalás átvehető; hiba esetén a foglalás visszaáll és újra lehet próbálni. Siker után a vásárló a rendelés nyelvén e-mailt kap PDF melléklettel; minden lépés az idővonalon, az auditnaplóban és a futásnaplóban (kulcs nélkül). Kézi módban csak jelölés történik (nincs PDF, nincs e-mail).
- Adapterek: `InvoicingAdapter` (testConnection, createInvoice, cancelInvoice, getPdf), `NoopAdapter`, `SzamlazzHuAdapter` (Agent XML, multipart), `BillingoAdapter` (v3 JSON), közös mock szerver (`tests/mocks/invoicing/server.ts`); a PDF-et a szolgáltatótól kérjük le igény szerint (`/api/admin/orders/[id]/invoice`).
- Tesztek: 19 domain + 3 e-mail + 11 adapter unit, 8 DB (mentés/titkosítás, teszt, kiállítás + e-mail, párhuzamos kiállítás, sztornó, hibás szolgáltató és rossz kulcs, kézi mód, elavult foglalás), 1 e2e – zöld; teljes csomag 946 unit/DB + teljes e2e
- Megnézhető: docs/progress/S3.3/
- Nyitott: a szolgáltatók pontos mezőnevei élő fiók nélkül a dokumentációból vannak leképezve (`TODO(verify-szamlazz-field)`, `TODO(verify-billingo-field)`); automatikus kiállítás (pl. feladáskor) nincs, csak gombbal → Döntésre vár; magyar eladó RON-számlájának átváltása (MNB-árfolyam), OSS-kódok és a magyar áfa-megjegyzések szövege → könyvelő hagyja jóvá

## S3.4 – Irányítópult (2026-12-11)
- Kész: új Irányítópult. KPI-kártyák (ma, utolsó 7 nap, utolsó 30 nap, idén): bevétel, rendelésszám, átlagos kosárérték – az időszakok a bolt időzónájának (Europe/Bucharest) éjfélétől számítanak, óraátállításnál is; csak valódi eladás számít (nem fizetett, lemondott, teljesen visszatérített rendelés nem), a visszatérítés levonódik. 30 napos napi bevétel-oszlopdiagram (SVG, minden oszlopnak szöveges megfelelője). Teendők hivatkozással: új rendelés (24 óra), továbbításra váró, sikertelen továbbítás, sikertelen integrációs futás (24 óra), alacsony/elfogyott készlet, moderálásra váró értékelés; az operátor csak a számára elérhető területekre kap linket.
- **Adózási határfigyelő** (csak owner): az idei, áfa és visszatérítés nélküli forgalom a 10 000 EUR (uniós távértékesítés), 395 000 RON (román SME), 100 000 EUR (uniós SME) és az átalányadós HUF határhoz képest; százalék tizedre lefelé kerekítve, 80%-tól sárga, 95%-tól piros (szöveggel is, nem csak színnel); az átváltás a beállított forrás (BNR vagy kézi) legfrissebb árfolyamával; árfolyam hiányában „nincs árfolyam” jelzés. A határok beállítások (Beállítások → Áfa → „Adózási határértékek”, auditnaplóval), az alapértékek a 2026-osak – nincs beégetve.
- Tesztek: 16 domain unit (időszakok DST-nél, KPI, grafikon, százalék és színhatárok, űrlap), 3 DB (összesítés ismert adatokkal, határfigyelő százalék és szintek mentett határokkal, teendő-számlálók), 1 e2e (irányítópult + határérték mentése/ellenőrzése + operátor nézet); teljes csomag 965 unit/DB + teljes e2e
- Megnézhető: docs/progress/S3.4/
- Nyitott: a határfigyelő egy árfolyamot használ az egész évre és csak e bolt eladásait látja (más forrásból jövő uniós/magyar forgalmat nem) → `TODO(owner-decision)`, Döntésre vár

## S3.5 – Riportok (2026-12-11)
- Kész: Riportok oldal (`/admin/reports`, csak owner) hat füllel, hónap- vagy dátumtól–dátumig szűrővel (a bolt időzónájában, félig nyitott tartomány, óraátállításnál is helyes): **Értékesítés** (termékenként és kategóriánként: darab, rendelés, nettó bevétel; csak valódi eladás, a rendelés leadása szerint), **Árrés** (nettó eladás RON vs. a rendeléskor mentett beszállítói nettó HUF ár a jelenlegi árfolyammal átváltva; ismeretlen költségű darabok kimaradnak és jelezve vannak), **EPR csomagolás** (a hónapban feladott rendelések csomagolása anyagonként gramm és kg, egész gramm-számítással; a tétel rendeléskor mentett csomagolási pillanatképéből, ezért visszamenőleg is pontos; termékenkénti részletezés; figyelmeztetés a csomagolási adat nélküli darabokra), **Hűségpontok** (beváltható és függő pont, értékük a jelenlegi pontértéken = kötelezettség), **Kuponok** (használat, adott kedvezmény), **Adóhatár havonta** (havi és halmozott forgalom a négy határhoz képest).
- CSV letöltés (`/api/admin/reports/[report]`, `;` elválasztó + BOM, angol fejlécek, képlet-védelem): értékesítés, kategóriák, árrés, EPR összesítő, EPR részletes, kuponok; owner-only, minden letöltés az auditnaplóban; hibás időszak 400, ismeretlen riport 404, belépés nélkül 401.
- Tesztek: 17 domain unit (hónaphatárok, EPR ismert adathalmazon, értékesítés, árrés, kötelezettség, kuponok, havi forgalom), 7 DB (ismert adatokból EPR CSV: karton 1,350 kg / műanyag 0,075 kg csak a feladási hónapra, a lemondott és a következő havi rendelés kizárva; értékesítés, árrés, kupon, havi adóhatár, hűségkötelezettség, időszak-olvasás), 1 e2e (owner: EPR tábla + CSV, többi fül; operátor tiltva); teljes csomag 989 unit/DB + teljes e2e
- Megnézhető: docs/progress/S3.5/
- Nyitott: az árrés a mai árfolyammal számol (a rendelés napi árfolyamát nem mentjük) és a beszállítói nettó árat használja → `TODO(owner-decision)`, Döntésre vár; az EPR a feladás (SHIPPED) időpontját használja, a hivatalos bejelentés pontos szabályát (pl. kiszállítás vs. forgalomba hozatal, anyagkódok) a román képviselővel kell egyeztetni

## S3.6 – Admin angolul és fordításkezelés (2026-12-11)
- Kész: `/admin/translations` – hiányzó HU/EN fordítások típusonként (termék, kategória, tulajdonság + érték, oldal, e-mail-sablon, főoldali blokk, banner, hirdetménysáv, felső sáv, szállítás, fizetés, kupon, akció), „csak a hiányosak” szűrő, szerkesztő-hivatkozás; `TranslationProvider` interfész + Noop (gép fordítás gomb még nincs); az admin angolul teljes (kulcs-őr teszt + e2e végigjárás); javítva: új böngészőben (süti nélkül) a keret magyar maradt, miközben az oldalak angolok voltak
- Tesztek: 7 + 2 + 2 unit, 4 DB, 2 e2e – zöld (teljes gate: 1004 teszt)
- Megnézhető: docs/progress/S3.6/ (HU és EN, 390/1440 px)
- Nyitott: TODO(owner-decision) – a statikus oldalak, e-mail-sablonok és a storefront-szövegek szerkesztője (SPEC 5.10) még nincs, ezért ezeknél „Nincs szerkesztő még” látszik → Döntésre vár

## S3.7 – Végső minőségi kör (2026-12-11)
- Kész: biztonsági átnézés OWASP Top 10 szerint (`docs/security-review.md`) + automatikus őrök (`src/security-guards.test.ts`: minden admin oldal, API-útvonal és szerver-akció védett, nincs `Unsafe` nyers SQL, `dangerouslySetInnerHTML` csak a két átnézett helyen, webhook-aláírások); a biztonsági fejléceket az app is küldi (nem csak a Caddy; részleges CSP: framing, base, form-action, object); `pnpm audit`: a `effect` (ReDoS, magas) javított verzióra rögzítve (`pnpm.overrides`), 0 ismert sérülékenység; axe (WCAG 2.1 A/AA) **bármilyen súlyú hiba nélkül** a bolt 12 oldalán (ro/hu/en) és az admin 12 oldalán (hu/en) – javítva: „label in name” (nyelvváltó, admin felhasználói menü), érvénytelen `aria-pressed`, címsor-sorrend (terméklista, termékoldal lenyílói)
- Teljesítmény (Lighthouse mobil, éles build, szimulált lassú 4G + 4× CPU): akadálymentesség 100, bevált gyakorlatok 96, SEO 92 (a kosár szándékosan `noindex` → 63), CLS 0 (a nyelvajánló sáv a felső sáv fölé úszik, nem tolja le az oldalt – korábban 0,04), a latin-ext betűfájlok előtöltve; teljesítmény 84–91 (a mérés ingadozik, futásonként ±5): főoldal 90, kategória 85–90, termék 87–89, kosár 84–91; a megfigyelt (nem szimulált) LCP 0,15–0,65 s
- Tesztek: 1012 unit/DB, teljes e2e (köztük új: `security`, `locale-suggestion`, kibővített `a11y`) – zöld
- Megnézhető: `docs/security-review.md`; képernyőképek nem készültek (nincs új felület)
- Nyitott: a teljesítmény-pontszám a 90-es küszöb körül ingadozik – a maradék a keretrendszer ~570 KB-os alap-JavaScriptje (React + Next), az alkalmazás kódja ~120 KB; további nyereség csak lusta betöltéssel (menü, süti-sáv) vagy statikus főoldallal érhető el → `TODO(owner-decision)`, Döntésre vár; teljes script-CSP nonce-okkal (tracking, Stripe) → Döntésre vár; a nagy verziófrissítések (TypeScript 7, ESLint 10, Prisma 8) szándékosan kimaradtak

## R3 – Beszállítók, számlázás, riportok: kiadás-összefoglaló (2026-12-11)
**Mit tud most az alkalmazás (az R2-höz képest)**
- **Cserélhető beszállítói integráció:** „CSV/XML feed” adapter (formátum, oszlop-/elemleképezés, titkosított cím és fejléc, hiányzó termékek kezelése) és „Shoprenter API” adapter (token-kezelés, korlát, webhook kulccsal, rendelés-továbbítás és állapot-visszaírás), mindkettő mock szerverrel tesztelve; a futások naplója az Integrációk oldalon.
- **Számlázás:** Billingo és Számlázz.hu adapter (+ Noop és kézi mód): vázlat a rendelésből (áfa-pillanatkép szerint), kiállítás, sztornó, PDF e-mailben, az állapot a rendelés oldalán és idővonalán; csak magánszemélyre, céges adat nincs.
- **Irányítópult:** időszaki KPI-k, napi bevétel-grafikon, teendők, és (csak Tulajdonosnak) az **adóhatár-figyelő** (EU távoli értékesítés, román és EU KKV-határ, magyar átalányadó) 80%/95%-os figyelmeztetéssel, szerkeszthető határokkal.
- **Riportok (Tulajdonos):** értékesítés termékenként/kategóriánként, árrés, **EPR csomagolás anyagonként (gramm/kg, CSV)**, hűségpont-kötelezettség, kuponhasználat, havi forgalom az adóhatárokhoz; minden CSV-letöltés az auditnaplóban.
- **Fordítások:** az admin teljesen magyarul és angolul használható (kulcs-őr teszt + végigjárás), „Fordítások” nézet a hiányzó HU/EN fordításokról típusonként; `TranslationProvider` interfész (Noop), gépi fordítás gomb még nincs.
- **Minőség és biztonság:** OWASP-átnézet + automatikus őrök, biztonsági fejlécek az appból, `pnpm audit` tiszta, axe hibamentes (bolt és admin), Lighthouse mobil: akadálymentesség 100, bevált gyakorlatok 96, SEO 92, CLS 0, teljesítmény ≈ 84–91. 1012 unit/DB teszt, teljes e2e zöld, minden szelethez képernyőképek a `docs/progress/S3.x/` alatt.

**Indítás és telepítés**: változatlan (`README.md`): helyben `cp .env.example .env` → `pnpm install && pnpm db:migrate && pnpm db:seed && pnpm dev` (+ `pnpm worker`), admin: `/admin`; éles VPS-en `./scripts/deploy.sh` (ellenőrzés, build, migráció, Caddy HTTPS); frissítés `git pull && ./scripts/deploy.sh`. Új az R3-ban: `pnpm db:migrate` új migrációt futtat (a rendelés számla-dátumai), a számlázó és a beszállító kulcsai az admin Integrációk oldalán adhatók meg (titkosítva tárolódnak).

**Új Döntésre vár tételek ebben a kiadásban** (részletek a lista végén): számlázó szolgáltató választása és automatikus kiállítás · HUF/RON átváltás a számlán, OSS-kódok, magyar áfa-megjegyzések, szolgáltatói mezőnevek ellenőrzése (`TODO(verify-…)`) · adóhatár-figyelő: egy kulcs, csak ez a bolt · árrés a mai árfolyammal · EPR-szabályok és anyagkategóriák egyeztetése a román képviselővel · tartalomszerkesztők (statikus oldal, e-mail-sablon, bolt-szövegek) · teljesítmény-küszöb és script-CSP.
**Nem kipróbált itt:** valódi Billingo/Számlázz.hu/Shoprenter/Stripe/SMTP hívások (mock szerverrel tesztelve), Docker/Caddy és a Lighthouse éles VPS-en (a mérés helyi éles buildre, szimulált hálózattal készült).

## S4.1 – Ellenőrzés és Docker-próba (2026-12-13)
- Kész: teljes e2e zöld (156 teszt, 0 flake); `Dockerfile` javítva (`prisma generate` a tools/build szakaszban), a `next build` adatbázis nélkül is lefut (dinamikus locale layout); új `e2e-smoke` csomag (`pnpm test:smoke`) és CI `docker-smoke` job: image build, migrate+seed, `up app worker`, `/api/health`, főoldal, termék, kosár → utánvétes rendelés, admin belépés, pg_dump 16 és az első mentés ellenőrzése; a `deploy-staging` ettől függ.
- Tesztek: e2e 156 zöld; smoke 5/5 zöld a helyben, Docker-rel felépített éles konténerek ellen.
- Megnézhető: `.github/workflows/ci.yml` (`docker-smoke`), `e2e-smoke/smoke.spec.ts`.
- Nyitott: a GitHub Actions egyik jobja sem indul el („account is locked due to a billing issue”), így a CI-zöld igazolása csak a számlázási zárolás feloldása után lehetséges → Döntésre vár; a CI-s pg_dump/backup ellenőrzés addig nem futott.

## S4.2 – Tartalomszerkesztők (2026-12-13)
- Kész: `/admin/content` hub; oldalszerkesztő (RO/HU/EN fülek, HTML-eszköztár, élő előnézet, SEO, közzététel, mentéskor szanitizálás); e-mail-szerkesztő (8 levél, kulcsonként 3 nyelven, változólista, előnézet a valódi renderelőkkel mintaadattal, mentetlen szöveggel is); a bolt fix szövegeinek felülírása (`MessageOverride`, csoportok + keresés, alapértelmezés visszaállítása, változó-ellenőrzés); a boltban és az e-mailben azonnal érvényes; a Fordítások nézetben az oldalak és e-mailek szerkesztőre mutatnak.
- Tesztek: 1030 unit zöld (+15 tartalom-domain, +3 e-mail fordító, HTML-sink őr bővítve); e2e: 4 új (oldal → bolt, fix szöveg → bolt, e-mail előnézet + a rendelés e-mailjének tárgya, operátor), axe + angol admin séta kiterjesztve – zöld.
- Megnézhető: docs/progress/S4.2/
- Nyitott: az ICU többes számú / kiemelt hivatkozást tartalmazó szövegek (11 kulcs) nem szerkeszthetők adminból; az `EmailTemplate*` táblák továbbra sem használtak (az e-mailek a katalógusból szerkeszthetők); a süti-sáv szövegei (`server/legal/consent.ts`) közvetlenül a JSON-ból jönnek, felülírás nélkül → TODO(owner-decision) nem kellett, S4.3-ban a jogi szövegeknél újra szóba kerül.

## S4.3 – Jogi kiegészítések (2026-12-13)
- Kész: online elállás vendégeknek (rendelésszám + e-mail) és a fiók rendeléslapján („Retragere din contract”); a szállított/kézbesített rendelés „Visszaküldés folyamatban” állapotba kerül, a korábbi állapotú csak jegyzetet kap, a 14 napon túli jelölve marad az operátornak; visszaigazoló e-mail a vásárló nyelvén (új, szerkeszthető levél); új Beállítások → „Visszaküldés és SAL” fül (cím, útmutató ×3 nyelv, költségviselő, ANPC SAL kép 250×50 + hivatkozás) → látszik az elállási/visszaküldési oldalon, az e-mailben és a láblécben; a pénztár kiírja a 14 napos elállási jogot; a törvényes oldalak helyőrzője felsorolja, mit kell tartalmaznia a jogász szövegének.
- Tesztek: 1048 unit/DB zöld (+9 elállás-domain, +5 e-mail, +tartalmi teszt a három nyelvre); e2e: új `withdrawal.spec.ts` (vendég, rossz e-mail, korai állapot, fiók, pénztár, beállítások + SAL, SAL-szöveg tartalék); teljes e2e: 166 zöld.
- Megnézhető: docs/progress/S4.3/
- Nyitott: TODO(owner-decision) a visszaküldés költségviselőjéről (alap: a vásárló) és a visszaküldési címről (alap: üres, mert a beszállító magyarországi címét nem ismerjük) → Döntésre vár; a levél/oldal rövid tájékoztató mondatait jogásszal át kell nézetni.

## S4.4 – Szállítás a valós folyamathoz (2026-12-13)
- Kész: GLS követőlink a követőszámból (e-mail, fiók rendeléslista és rendeléslap; saját megadott link elsőbbséget élvez, más futárnál link nélkül marad; a szállítás űrlap alapból „GLS”; a beszállítói szinkron is GLS-ként rögzíti); a link sablonja a Beállítások → Szállítás fülön módosítható (`{number}`); új **Utánvét-egyeztetés** riport (Riportok): a kézbesített utánvétes rendelések kézbesítési dátum szerint, összesítés (összes / beérkezett / beszállítónál, egész baniban), egyenkénti és tömeges „beérkezett / beszállítónál” jelölés auditnaplóval, állapotszűrő, CSV.
- Tesztek: 1068 unit/DB zöld (+7 link-feloldó, +5 utánvét-domain, 5 DB teszt ismert adathalmazon: 3 rendelés = 499,40 lej, jelölés után 249,90 / 249,50); e2e: új `shipping-cod.spec.ts` (GLS link a fiókban + a link átírása a beállításban, riport összege, jelölés, CSV); a11y a riport-fülön; teljes e2e zöld.
- Megnézhető: docs/progress/S4.4/ (a képernyőképekhez ideiglenes demóadat készült, utána törölve)
- Nyitott: TODO(owner-decision) a GLS követőlink pontos címéről (alap: `https://gls-group.com/EU/en/parcel-tracking?match={number}`, nem élesben ellenőrzött) → Döntésre vár; az utánvét-jelölés kézi (nincs banki kivonat-import).

## S4.5 – Teljesítmény (2026-12-13)
- Kész: Lighthouse mobil teljesítmény (éles build, szimulált lassú 4G + 4× CPU, 3 futás **mediánja**): főoldal 81 → **96**, kategória 80 → **92**, termék 80 → **94**, kosár 84 → **96** (akadálymentesség 100, bevált gyakorlatok 96, SEO 92, CLS 0; a kosár SEO-ja szándékosan `noindex`). A fő ok a betűk volt: a stock latin + latin-ext fájlok ~205 kB-ja versenyzett a scriptekkel; a saját részhalmaz (`scripts/subset-fonts.sh`) ~83 kB. Mellette: mobilmenü-fiók és asztali fejlécrészek (menü, keresés, nyelvválasztó) lusta betöltése, nyelvajánló sáv utólag, `inlineCss` ki (a CSS nem kétszer a HTML-ben).
- Tesztek: 1069 unit/DB zöld (+betűméret-őr); teljes e2e zöld (a fejléc-tesztek a lusta cseréhez igazítva); képernyőképek 390/1440 px: docs/progress/S4.5/ (főoldal, kategória, termék, kosár, nyitott mobilmenü – a ș/ț jelek rendben).
- Megnézhető: docs/progress/S4.5/; mérés: `pnpm build && pnpm exec next start -p 3300`, majd Lighthouse mobil a 4 oldalra.
- Nyitott: statikus/ISR főoldal és kategória nem készült (a szerver válasza ~90 ms, nem szűk keresztmetszet, és a bolt build-kor adatbázis nélkül épül); a kép-optimalizálás a `next/image`-re már épül, a bemutató képek SVG helyőrzők – éles fotóknál újra kell mérni. A mérés ingadozik (±5 pont futásonként), a medián a mérvadó.

## S4.6 – Script-CSP nonce-okkal (2026-12-13)
- Kész: teljes script-CSP kérésenkénti nonce-szal (`proxy.ts` + `src/domain/csp.ts`): `script-src 'self' 'nonce-…' 'strict-dynamic'` (nincs `unsafe-inline`; fejlesztői módban `unsafe-eval`), a Next saját scriptjei megkapják a nonce-t, a bolt és az admin oldalai védettek (API és statikus fájlok nem); Stripe (script, keret, kapcsolat) és a hozzájárulás után betöltődő GA4/Meta Pixel engedélyezve; `frame-ancestors`, `base-uri`, `form-action`, `object-src` megmaradt. Az injektált, nonce nélküli inline script nem fut le.
- Tesztek: 1075 unit/DB zöld (+6 CSP-építő); e2e: új `csp.spec.ts` (nonce kérésenként más, a scriptek viselik; 10 bolt- és 4 admin-oldal CSP-sértés nélkül; szimulált XSS blokkolva), a meglévő `legal`/`payment` tesztek igazolják, hogy a követőkódok és a kártyás fizetés működik; teljes e2e 172 zöld; az éles build ellen is lefut (`pnpm test:smoke` új tesztje: fejléc + sértésmentesség + nincs beragadt kérés).
- Megnézhető: a válasz `Content-Security-Policy` fejléce (`curl -I`), `e2e/csp.spec.ts`.
- Nyitott: `style-src 'unsafe-inline'` marad (a UI-könyvtárak `style` attribútumot használnak; ez nem script-kockázat); a valódi Stripe.js betöltést itt nem lehetett kipróbálni (offline teszt-szolgáltató), a Stripe-hosztok a tesztelt CSP-ben szerepelnek → élesben az első kártyás próbarendelésnél a böngészőkonzolt érdemes megnézni. A prefetch-kérések kihagyása elrontotta a nyelvi átirányítást (kiderült, javítva, tanulság az AGENTS.md-ben).

## S4.7 – Élesítési útmutató (2026-12-13)
- Kész: `docs/go-live.md` (17 fejezet, magyarul, nem fejlesztőknek): VPS + tűzfal + Docker, .ro domain és A rekord, `.env` és titkok, `check:env`, `deploy.sh`, első seed és 2FA, eladói/áfa/szállítás/visszaküldés beállítások, Stripe (webhook), SMTP (SPF/DKIM), számlázó, beszállító, GPSR/EPR, jogi oldalak helye, mentés/visszaállítás, frissítés, indulás előtti ellenőrzőlista, hibakeresés
- Egyeztetés: README (link az útmutatóra, Lighthouse-cél ≥ 90, füstpróba és CSP leírása) és `.env.example` (`SEED_ADMIN_*` kulcsok); a `deploy.sh` és a README lépései változatlanok és ellentmondásmentesek az útmutatóval
- Tesztek: docs-only szelet; `pnpm lint`, `typecheck`, `test` (1075) zöld
- Nyitott: valódi VPS-en, Stripe-pal, SMTP-vel, Billingóval/Számlázz.hu-val nem próbálható ki itt; az útmutatót egy valódi telepítésnél érdemes egyszer végigjátszani

## R4 – Élesítésre felkészítés: kiadás-összefoglaló (2026-12-13)
- **Mi készült:** S4.1 ellenőrzés és Docker-próba (`check:env`, deploy/restore script, smoke); S4.2 tartalomszerkesztők (oldalak, e-mailek, szövegek az adminban); S4.3 jogi kiegészítések (elállás, visszaküldés, ANPC SAL, jogász-helyőrzők); S4.4 szállítás a valós folyamathoz (GLS követőlink, utánvét-egyeztetés riport); S4.5 teljesítmény (mobil Lighthouse: főoldal 96, kategória 92, termék 94, kosár 96); S4.6 script-CSP nonce-szal; S4.7 magyar élesítési útmutató (`docs/go-live.md`).
- **Tesztek:** 1075 unit/DB teszt, 172 e2e (dev), füstpróba és CSP-teszt éles buildre – zöld. A GitHub Actions a számlázási zárolás miatt nem fut (lásd Döntésre vár).
- **Indítás/telepítés:** `docs/go-live.md` lépésről lépésre; röviden: VPS + domain, `.env`, `pnpm check:env`, `./scripts/deploy.sh`, első seed (`SEED_FORCE=1`), admin 2FA.
- **A tulajdonosnak intézendő élesítés előtt:** (1) GitHub számlázás rendezése, hogy a CI fusson; (2) VPS, .ro domain, Stripe-fiók (éles kulcsok), SMTP-szolgáltató; (3) a jogász kitölti a jogi oldalakat – egyetlen „[JOGÁSZ TÖLTI KI]” sem maradhat; (4) eladói, GPSR és EPR adatok, számlázó kiválasztása; (5) mentés másolása szerveren kívülre és egy próba-visszaállítás.

## S5.1 – SEO-sablonok és meta (2026-12-20)
- Kész: SEO-sablonmotor (`src/domain/seo-templates.ts`): nyelvenkénti title/description sablon oldaltípusonként (főoldal, kategória, termék, tartalmi oldal, útmutató), változók `{name} {brand} {category} {price} {store}` (+`{excerpt}`), üres változó a szeparátorával együtt eltűnik, egyedi SEO-mező > sablon > általános tartalékmondat; az alapértékek a mostani működést adják, így élesben semmi sem változik, amíg a tulajdonos nem szerkeszt. Beállítások → új „SEO-sablonok” fül (élő Google-találat előnézet, hosszjelzés, validálás; csak az alapértéktől eltérő sablon kerül a `Setting` `seo.templates` kulcsba, migráció nincs). Google-előnézet a termék-, kategória- és oldalszerkesztő SEO-mezői alatt. `og:locale` ro_RO / hu_HU / en_GB + `og:locale:alternate` (csak létező nyelvek), Twitter card minden oldaltípuson.
- Tesztek: 17 új unit (sablonmotor), összesen 1092 zöld; új e2e `seo-meta.spec.ts` (3): egyedi, nem üres title/description és og:locale mindhárom nyelven főoldalon/kategórián/terméken, sablon mentése → a bolt használja → saját SEO-cím felülír, szerkesztői előnézet; 66 érintett meglévő e2e zöld.
- Megnézhető: docs/progress/S5.1/ (admin SEO-sablonok 390/1440 px).
- Nyitott: a seed minden termékének saját SEO-címe van (ezért a sablon a seed-termékeken nem látszik, amíg a mező üres nincs); az útmutató oldaltípus sablonja az S5.5-ben kap felhasználót.

## S5.2 – Strukturált adatok bővítése (2026-12-20)
- Kész: tiszta JSON-LD építők (`src/domain/structured-data.ts`): BreadcrumbList, ItemList (lapozásnál folyamatos pozíció), Organization logóval és `sameAs`-szal, `OfferShippingDetails` (a legolcsóbb engedélyezett szállítási mód díja, az ingyenes küszöbtől 0, kézbesítési ablak, RO), `MerchantReturnPolicy` (14 nap, postai visszaküldés, a költségviselő a Visszaküldés-beállításból), Article (az S5.5-nek), kötelező-mező ellenőrző. Termék: Offer + shippingDetails + hasMerchantReturnPolicy + `priceValidUntil` (a `SaleState` kapott additív `endsAt` mezőt); kategória: ItemList; főoldal: Organization az építőből. Admin: Beállítások → Bolt és eladó → új „Online jelenlét (Google)” kártya (logó-URL, közösségi profilok; `Setting` kulcsok, nincs migráció).
- Tesztek: 13 új unit + 1 a `saleState`-re (összesen 1105 zöld); új e2e `structured-data.spec.ts` (4): minden JSON-LD blokk érvényes JSON és megvannak a kötelező mezők (termék/kategória/főoldal), shipping/returns/priceValidUntil, logó+sameAs mentés után megjelenik; 70+ meglévő e2e zöld (kategória, termék, főoldal, SEO, promóció, a11y, CSP).
- Megnézhető: docs/progress/S5.2/ (admin „Online jelenlét” 390/1440 px).
- Nyitott: a logó feltöltése még URL-megadás (nincs fájlfeltöltés); a Rich Results Test-tel való éles ellenőrzés a bevezetés után a tulajdonosra vár. A dev adatbázis seed-promóciója lejárt (a teszt a seed idejétől függ): a helyi DB-ben meghosszabbítottam.

## S5.3 – Feltérképezés és indexelés (2026-12-20)
- Kész: szűrt listaoldalak noindex + kanonikus, termékképek és pontos lastmod a sitemapben (kategóriánál az alkategóriák legfrissebbje), archivált termék 301 (elsődleges kategóriára) vagy 410 (beállítható), 404-napló egykattintásos 301-átirányítással, IndexNow adapter (mock/élő) + kulcsfájl, szerkesztéskor automatikus ping
- Admin: új „Növekedés” menücsoport (`growth` jogosultsági terület), SEO → 404-napló oldal; Beállítások → SEO fülön „Indexelés” kártya (eltávolított termék viselkedése, IndexNow kulcs)
- Tesztek: 1122 unit (indexing, sitemap képek, IndexNow adapter), 5 új e2e (`e2e/indexing.spec.ts`) + regressziós e2e – zöld; additív migráció (`NotFoundLog`)
- Megnézhető: docs/progress/S5.3/
- Nyitott: TODO(owner-decision) – az IndexNow kulcsot a tulajdonos állítja be (Beállítások → SEO), kulcs nélkül „nincs bekötve”

## S5.4 – Kategória-tartalom és belső linkek (2026-12-20)
- Kész: kategória-bevezető (a meglévő leírás mező, a lista felett), lenyitható alsó SEO-szöveg (`<details>`, a szöveg a HTML-ben marad), „Kapcsolódó kategóriák” (adminban kijelölhető) és „Népszerű keresések” (soronként, keresési linkek) blokk; termékoldalon „Ebben a kategóriában még” linkek (kapcsolódó + alkategória + testvér, max. 6); üres blokk nem jelenik meg
- Admin: kategóriaszerkesztőben nyelvenként alsó szöveg és népszerű keresések, valamint kapcsolódó kategóriák jelölőnégyzetek; additív migráció (`categoryBottomText`, `popularSearches`, `relatedCategoryIds`)
- Tesztek: 1135 unit (internal-links, category-form, nézet), új e2e `e2e/category-content.spec.ts` (ro/hu/en szövegek, üres blokk nincs, termékoldali linkek) + regressziós e2e (69) – zöld
- Megnézhető: docs/progress/S5.4/
- Nyitott: döntés – a „bevezető” nem külön mező, hanem a meglévő `description`; az SEO-szövegek csak a saját nyelvükön jelennek meg (nincs román tartalék)

## S5.5 – Útmutatók és légitársaság-oldalak (2026-12-20)
- Kész: `Guide` modul (adminszerkesztő nyelvi fülekkel és HTML-eszköztárral, kapcsolódó termékek SKU-listával, kapcsolódó kategóriák, közzététel; mentés/törlés naplózva), nyilvános útvonalak `/ghiduri`, `/hu/utmutatok`, `/en/guides` (index + `[slug]`), Article és BreadcrumbList JSON-LD, hreflang csak a lefordított nyelveken, sitemap és IndexNow ping
- Légitársaság-oldalak: az `AirlineCabinSize` táblából (`bagaj-de-mana-{airline}` / `kezipoggyasz-` / `cabin-baggage-`): méretek, súly, utolsó frissítés, a legnagyobb engedélybe illő bőröndök; csak teljes adatú, engedélyezett sorból, és csak ha a tulajdonos bekapcsolta (Növekedés → Útmutatók)
- Tesztek: 1147 unit (guides, airline-pages), új e2e `e2e/guides.spec.ts` (3 nyelv, JSON-LD, vázlat 404, sitemap, légitársaság-oldal és a méretbe illő lista) + regressziós e2e – zöld; additív migráció (`Guide`, `GuideTranslation`, `AirlineCabinSize.updatedAt`)
- Megnézhető: docs/progress/S5.5/
- Nyitott: TODO(owner-decision) – a légitársaság-oldalak alapból kikapcsolva; a tulajdonos ellenőrzi a Kabinméretek táblát (a mintaadatok csak helyőrzők), majd bekapcsolja → Döntésre vár

## S5.6 – SEO-audit motor (2026-12-20)
- Kész: SEO-audit motor — a saját sitemap forgó mintáját járja be (max N oldal/futás, 150 ms szünet, belső linkek korlátozott ellenőrzésével), 20 szabály (hiányzó/ismétlődő/hosszú title és description, H1 pontosan egy, alt nélküli kép, canonical, véletlen noindex, hreflang önhivatkozás és kölcsönösség, fordítatlan oldal, törött/átirányított belső link, átirányítási lánc), súlyosság és oldalankénti pontszám
- Admin: Növekedés → SEO → Audit (összpontszám, szabályonkénti összesítő, legrosszabb oldalak, korábbi futások, „Futtatás most”, ki/be és oldalszám-korlát); éjszakai worker-feladat (UTC 1–5, naponta egyszer, helyi címen kikapcsolva); az admin gomb csak a bolt vagy loopback hostját járja be (`resolveAuditBase`)
- Tesztek: 1180 unit (parser, minden szabály, mintavétel, bejáró mock fetcherrel), e2e `e2e/seo-audit.spec.ts` (a seed-bolton a futás lefut, a beállítás ellenőrzött) + regressziós e2e – zöld; additív migráció (`SeoAuditRun`)
- Megnézhető: docs/progress/S5.6/ (fixture-jelentés a kép kedvéért; az éles bejárást az e2e fedi)
- Nyitott: nincs

## S5.7 – Valós felhasználói mérés (RUM) (2026-12-20)
- Kész: valós felhasználói mérés (RUM): `web-vitals` az oldal betöltése és az üresjárat után, egyszeri `sendBeacon` az elhagyáskor; `/api/rum` (méretkorlát, IP-alapú korlátozás, validálás); napi hisztogram-vödrök a `RumBucket` táblában (additív migráció, süti és azonosító nélkül, 90 napos megőrzés, napi takarító worker-feladat); admin SEO → Sebesség fül (p75 oldaltípusonként és eszközönként LCP/INP/CLS/FCP/TTFB, értékelő színekkel, 7/28 napos napi LCP-trend)
- Tesztek: 32 új unit (vödrök, p75, besorolás, oldaltípus, validálás), 4 e2e (beacon, hibás kérések + korlát, Sebesség fül, jogosultság) – zöld; Lighthouse mobil (3 futás mediánja): főoldal 97, kategória 96, termék 94, kosár 97, hozzáférhetőség 100, CLS 0 – a mérés nem rontja
- Megnézhető: docs/progress/S5.7/
- Nyitott: TODO(owner-decision) a mérés jogi besorolásáról (névtelen, sütimentes → hozzájárulás nélkül fut) → Döntésre vár

## R5 – Technikai SEO: kiadás-összefoglaló (2026-12-20)
- **Mi készült:** S5.1 SEO-sablonok és meta (admin szerkeszthető title/description sablonok, nyelvenként); S5.2 bővített strukturált adatok (termék, kategória, GYIK, útmutató, szervezet); S5.3 feltérképezés és indexelés (képes sitemap, lastmod, archivált termék 301/410, 404-napló és egy kattintásos átirányítás, IndexNow adapter); S5.4 kategória-szövegek, kapcsolódó kategóriák és népszerű keresések, termékoldali „Ebben a kategóriában még” linkek; S5.5 útmutatók (blog) és légitársaság-oldalak (alapból kikapcsolva); S5.6 SEO-audit motor (20 szabály, éjszakai bejárás, pontszám, előzmények); S5.7 valós felhasználói mérés (RUM) és az admin Sebesség fül.
- **Admin:** új Növekedés csoport – SEO (Audit, Sebesség, 404-ek) és Útmutatók; a kategóriaszerkesztő új mezői (alsó SEO-szöveg, népszerű keresések, kapcsolódó kategóriák).
- **Tesztek:** 1212 unit/DB teszt; teljes e2e futás (dev szerver) 191 zöld + a két sporadikusan bukó teszt külön futtatva zöld; mobil Lighthouse a RUM bekapcsolásával: főoldal 97, kategória 96, termék 94, kosár 97, hozzáférhetőség 100, CLS 0. A GitHub Actions továbbra is zárolt, a teljes kaput helyben futtattam.
- **Adatbázis:** öt additív migráció (kategória-tartalom, útmutatók, SEO-audit, 404-napló, RUM); meglévő adatot nem érint, a modulok kulcs nélkül is működnek, külső szolgáltatás nélkül.
- **Indítás/telepítés:** a meglévő `docs/go-live.md` lépései; az új migrációkat a `./scripts/deploy.sh` futtatja. A `pnpm worker` végzi az éjszakai auditot és a RUM-adatok takarítását (az audit csak valós `SITE_URL`/`AUDIT_BASE_URL` mellett fut).
- **Döntésre vár (új):** a légitársaság-oldalak bekapcsolása a Kabinméretek ellenőrzése után; a RUM jogi besorolása (névtelen, sütimentes); a SPEC-GROWTH 10. fejezet tulajdonosi teendői (lásd fent).

## S6.1 – Google-kapcsolat (2026-12-20)
- Kész: Google-kapcsolat: OAuth 2 offline hozzáféréssel (csak olvasási scope-ok), kliens-azonosító/titok és refresh token egyetlen titkosított blobban, aláírt + adminhoz kötött + 15 perces `state`, callback `/api/google/callback`, automatikus access-token megújítás (`getGoogleAccessToken` a következő gyűjtőknek), visszavont hozzáférés felismerése; Integrációk → Google kártya (kliens mentése, kapcsolás, GSC/GA4/Merchant választó, teszt, leválasztás); `docs/growth/google-setup.md`
- Tesztek: 21 új unit (domain: URL, token, scope-ok, választás, állapot, state; adapter: valós kérések fake fetch-csel, mock), 2 e2e mockkal (kliens → kapcsolás → választás → „Kapcsolat rendben”, titok sehol nem látszik; hibás state/névtelen elutasítva) – zöld; regresszió (a11y, admin-auth, számlázó, beszállító, biztonság) zöld
- Megnézhető: docs/progress/S6.1/ (mock Google: `GOOGLE_OAUTH_MOCK=1`, éles módban figyelmen kívül marad); additív migráció (`IntegrationType.GOOGLE`)
- Nyitott: a tulajdonos létrehozza a Google Cloud-projektet és az OAuth-klienst (`docs/growth/google-setup.md`) → Döntésre vár (már felvéve)

## S6.2 – Search Console gyűjtő (2026-12-20)
- Kész: Search Console gyűjtő: `SearchQueryDaily` (additív migráció, egyedi date×page×query×country×device), nap-szintű lekérdezés (oldal × lekérdezés × ország × eszköz, napi 5000 sor), nyelv az URL-ből, CTR ×10000 / pozíció ×100 egészként, 16 hónapos visszatöltés éjszakánként 40 nappal, az utolsó 3 nap újraletöltése, a nap törlés-és-újraírással cserélődik (nincs duplikáció); kvótahibánál megáll és a kurzorról folytat; napi worker-job (03:00 után, Bukarest); Integrációk → Google: Gyűjtés most + állapot
- Tesztek: 24 új unit (domain, gyűjtő memóriás tárolóval és mockkal: visszatöltés, átfedés, kvóta → folytatás, auth-hiba; valós kérés fake fetch-csel), e2e mockkal (gyűjtés → sorok, nincs duplikáció, hu nyelv levezetve) – zöld
- Megnézhető: docs/progress/S6.2/ (fixture sorok, `GOOGLE_OAUTH_MOCK=1 pnpm screenshots S6.2`)
- Nyitott: a Search Console-oldal (`sc-domain:zellia.ro`) tulajdonjogának igazolása a tulajdonosra vár → Döntésre vár (már felvéve)

## S6.3 – GA4 és saját rendelés-attribúció (2026-12-20)
- Kész: saját rendelés-attribúció: az első érintés (UTM, kattintás-azonosító, külső hivatkozó) süti nélkül, sessionStorage-ban, a pénztár elküldi, a szerver újra tisztítja és besorolja (organic, paid, email, social, direct, referral); `Order.utmSource/utmMedium/utmCampaign/channel` (additív), az admin rendelésoldal mutatja a forrást; GA4 gyűjtő (`runReport`: munkamenet, felhasználó, elköteleződés, vásárlás, bevétel bani-ban, csatorna × nyitóoldal × nyelv) a `MetricDaily` táblába (nap-csere, 3 napos átfedés, 90 napos visszatöltés), napi worker-job, Gyűjtés most az Integrációk → Google kártyán
- Tesztek: 25 új unit (csatorna-besorolás minden ágra, UTM-tisztítás, első érintés, GA4 normalizálás/ablak, gyűjtő mockkal, valós kérés fake fetch-csel), 5 új e2e (UTM → rendelés, süti nélkül; organic/direct; hamisított adat megtisztítva; admin rendelésoldal; GA4 gyűjtés ismétlése duplikáció nélkül) + regresszió (pénztár, fizetés, kupon, hűség, admin rendelések) – zöld
- Megnézhető: docs/progress/S6.3/ (fixture sorok, `GOOGLE_OAUTH_MOCK=1 pnpm screenshots S6.3`); additív migráció (`Order` oszlopok, `MetricDaily`)
- Nyitott: TODO(owner-decision) az első érintés sessionStorage-ban tárolásának jogi besorolása (nincs süti, nincs azonosító, csak UTM-értékek) → Döntésre vár

## S6.4 – Sebesség-gyűjtő (2026-12-20)
- Kész: CrUX (origin + kulcsoldalak, mobil/asztali) napi és PageSpeed Insights heti gyűjtő (worker + „Gyűjtés most”), csak írható Google API-kulcs az Integrációk oldalon (`GOOGLE_PSI_API_KEY` tartalék; kulcs nélkül „nincs bekötve”), SEO → Sebesség: saját RUM és CrUX összevetés (Δ%) + PSI labortábla
- Tesztek: 18 új unit (domain + gyűjtő, ismételt futás nem duplikál), 1 új e2e (kulcs soha nem látszik, nincs tiszta szövegben DB-ben/auditban, gyűjtés, összevetés) – zöld
- Megnézhető: docs/progress/S6.4/
- Nyitott: TODO(owner-decision) Google Cloud API-kulcs (CrUX + PageSpeed API engedélyezve) → Döntésre vár

## S6.5 – Növekedés → Áttekintés (2026-12-20)
- Kész: Növekedés → Áttekintés (`/admin/growth`, új menüpont): KPI-kártyák az előző időszakkal (organikus kattintás, megjelenés, CTR, átlagpozíció, munkamenet, konverziós arány, bevétel), nyelvi szűrő, 7/28/90 napos időszak, napi kattintás-grafikon akció-annotációkkal, bevétel csatornánként, CWV p75, top lekérdezések/oldalak, „Mai teendők”, CSV-export (napi, lekérdezések, oldalak; auditálva, csak `growth` jogosultsággal)
- Tesztek: 13 új unit (a számok egyeznek a forrássorok összegével, időszakok, delta, rangsor, CSV), 1 új e2e (kártyák, nyelvi szűrő, CSV, jogosultság) + a11y az új oldalra – zöld
- Megnézhető: docs/progress/S6.5/
- Nyitott: a napi AI-összefoglaló (R7) és a függő jóváhagyások a „Mai teendők”-ben (S7.4) később érkeznek

## S6.6 – Anomáliák és napi e-mail (2026-12-20)
- Kész: anomália-szabályok AI nélkül (organikus kattintás −30%/−50% min. küszöbbel, indexelt oldalak, CWV-romlás, Merchant-hibák, feed-hiány, kampány-ROAS), magyar reggeli összefoglaló e-mail (`/admin/growth/digest`: figyelmeztetések, e-mail előnézet, tulajdonosi be/ki kapcsoló – alapból KI, „Próbaküldés nekem”), napi 07:00 utáni worker-küldés a meglévő SMTP-adapteren
- Tesztek: 12 unit (minden szabály + sorrend) + 4 unit (e-mail, HTML-escape), 1 e2e (szabály → figyelmeztetés, előnézet, kapcsoló, tesztküldés, operátor csak megnézheti) + a11y – zöld
- Megnézhető: docs/progress/S6.6/
- Nyitott: az indexelt-oldal, Merchant-hiba és kampány-ROAS adatforrása később (S6.7, R8): addig a szabály csendben kimarad; TODO(owner-decision) az e-mail bekapcsolása → Döntésre vár

## S6.7 – Merchant API és Google-feed AI-jelölés (2026-12-20)
- Kész: Merchant API v1 gyűjtő (valós + mock adapter, napi 03:00 után, „Gyűjtés most” a Google-kártyán), `MetricDaily` source `merchant` (a reggeli összefoglaló „Merchant-hibák” szabálya ezt olvassa), SEO → Merchant fül (összesítő kártyák, hibalista termékre linkelve, Google-súgó link); Google-feed AI-jelölés: `structured_title` / `structured_description` + `digital_source_type=trained_algorithmic_media` az AI-írt mezőknél (`ProductTranslation.nameAi/descriptionAi`, additív migráció)
- Tesztek: 7 domain + 5 gyűjtő/adapter (valós adapter injektált fetch-csel) + 2 feed-jelölés unit; e2e a Google-spec bővítésével (gyűjtés, ismétlés nem duplikál, fül, termék-link) + a11y – zöld
- Megnézhető: docs/progress/S6.7/
- Nyitott: az AI-jelölő kapcsolót az R7 AI-író állítja be (nincs kézi kapcsoló a termékszerkesztőben); Merchant-fiók és a Content scope a tulajdonos Google-fiókjától függ (Döntésre vár: Merchant Center fiók)

## R6 – Mérés és Növekedés-irányítópult: kiadás-összefoglaló (2026-12-20)
- **Mi készült:** S6.1 Google-kapcsolat (OAuth 2, titkosított refresh token, GSC/GA4/Merchant választó); S6.2 Search Console gyűjtő (16 hónapos visszatöltés, nap-csere, kvótakezelés); S6.3 GA4 gyűjtő és saját rendelés-attribúció (első érintés süti nélkül, csatorna-besorolás a rendelésen); S6.4 sebesség-gyűjtő (CrUX napi, PageSpeed heti, a saját RUM-mal összevetve); S6.5 Növekedés → Áttekintés (KPI-k az előző időszakkal, nyelvi szűrő, grafikon akció-annotációkkal, top lekérdezések/oldalak, CSV); S6.6 anomália-szabályok és reggeli összefoglaló e-mail (AI nélkül); S6.7 Merchant API termékállapotok és a Google-feed AI-jelölése.
- **Admin:** Növekedés → Áttekintés és Reggeli összefoglaló; SEO → Sebesség (összevetés), Merchant; Integrációk → Google kártya (kapcsolat, választók, Gyűjtés most a GSC/GA4/Merchant/CrUX/PSI-hez, write-only API-kulcs).
- **Tesztek:** 1337 unit/DB teszt; teljes e2e futás (dev szerver) 201 zöld + a két bukó teszt (egy sporadikus fiók-teszt és egy új, kétértelmű címke miatt elromlott számlázó-teszt, utóbbi javítva) külön futtatva zöld; a minőségkapu (lint, typecheck, unit) minden szeletnél zöld. A GitHub Actions továbbra is zárolt, a teljes kaput helyben futtattam. Külső Google-hívás tesztben nincs: mock adapterek és fixture-ök, a valós adapterek injektált fetch-csel tesztelve.
- **Adatbázis:** négy additív migráció (Google-kapcsolat típus, `SearchQueryDaily`, `Order` attribúció + `MetricDaily`, `ProductTranslation` AI-jelzők); meglévő adatot nem érint. Kulcs/kapcsolat nélkül minden gyűjtő „nincs bekötve”, a worker csendben kihagyja.
- **Indítás/telepítés:** a meglévő `docs/go-live.md` lépései + `docs/growth/google-setup.md` (Google Cloud projekt, OAuth-kliens, API-kulcs, Search Console tulajdonjog igazolása). A `pnpm worker` végzi a 03:00 utáni gyűjtést és a 07:00 utáni reggeli e-mailt (utóbbi alapból ki van kapcsolva).
- **Döntésre vár (új):** Google Cloud projekt/OAuth-kliens és API-kulcs; Search Console-tulajdonjog; Merchant Center fiók; a sessionStorage-os első érintés és a RUM jogi besorolása; a reggeli e-mail bekapcsolása.

## S7.1 – AI-adapter és költségkontroll (2026-12-20)
- Kész: `AiProvider` interfész (valós Anthropic SDK-adapter: `create` + zod-séma, Batch beküldés/lekérés `custom_id`-val, `cache_control` az állandó előtagon, csak `end_turn` dolgozódik fel, 2 újrapróbálás, 429/529 → batch), mock szolgáltató; `runAiMany` (inputHash-alapú duplafizetés-védelem, keret-kapu a legrosszabb eset tartalékolásával, `AiJob` napló), `collectBatches` (lekérés, párosítás, lejárat); modell-útválasztó és szerkeszthető árlista (egész micro-USD / millió token); havi keret 80% figyelmeztetés (e-mail egyszer/hó) és 100% kemény leállás; AI-beállítások és költség-riport oldal (Növekedés → AI és költség), Anthropic kártya az Integrációkon (írható-only, titkosított kulcs, ingyenes kapcsolat-teszt)
- Tesztek: 55 új unit (költség a `usage`-ből cache-olvasás/írás külön, keret, útválasztás, runner + batch-folyamat mockkal, SDK-adapter hamis klienssel, űrlap-validáció, e-mail), 2 új e2e – zöld; valós hívás sehol
- Megnézhető: docs/progress/S7.1/ (`GOOGLE_OAUTH_MOCK=1 AI_MOCK=1 pnpm screenshots S7.1`); additív migráció (`AiJob`, `IntegrationType.ANTHROPIC`); kulcs nélkül „nincs bekötve", `AI_MOCK=1` csak fejlesztésben
- Nyitott: TODO(owner-decision) az Anthropic API-kulcs és a havi keret → Döntésre vár; a prompt-regiszter és a márkahang az S7.2 feladata (a runner már `AiTaskDef`-et fogad)

## S7.2 – Brand voice, glossary, prompt registry (2026-12-20)
- Kész: márkahang nyelvenként (hangnem, megszólítás, do/don't, tiltott kifejezések, AI-közhelyek, jóváhagyott minták), közös szószedet, szerkesztői javítások gyűjtése (`EditFeedback`), verziózott prompt-regiszter, determinisztikus prefix-összeállítás (rendszer → hang → szószedet → minták), admin oldal `/admin/growth/ai/voice`
- Tesztek: 36 új unit (hangleírás, szószedet-űrlap, példaválasztás, regiszter, prefix-stabilitás és cache-olvasás a második híváson), 1 e2e – zöld
- Megnézhető: docs/progress/S7.2/
- Nyitott: TODO(owner-decision) román megszólítás ("tu") és a márkahang-alapértékek jóváhagyása → Döntésre vár; a szószedet egy közös Setting (nem nyelvenkénti sor)

## S7.3 – Quality gate (2026-12-20)
- Kész: minőségkapu két lépésben: determinisztikus ellenőrzők (mezőnkénti karakterkorlát, román cedillás diakritika tiltása, tiltott kifejezések és AI-közhelyek, ár- és százalékállítások a DB-tényekkel és az Omnibus 30 napos referenciaárral, saját domain + UTM + élő link, személyes adat, kitalált méret/anyag/szín), majd a Haiku-szerkesztő (`quality_check` v1, 1–5 pont négy szempontra); legfeljebb egy javító kör a generáló modellel, utána `needs_changes` okokkal
- Tesztek: 45 új unit (minden ellenőrzőre, a kapu folyamatára mock AI-val: átmegy / javítással átmegy / bukik / nincs szerkesztő / elfogyott keret), 0 valós hívás – zöld
- Megnézhető: kód + tesztek (nincs felület: az eredményt a S8.2/S9.x hívja és jeleníti meg), docs/progress/ nem releváns
- Nyitott: a nem élő link ellenőrzését a hívó adja át (`probeLink`), az éles `probeOwnLink` csak saját domainre HEAD-et küld

## S7.4 – Recommendations inbox and autopilot (2026-12-20)
- Kész: `Recommendation` életciklus (új → jóváhagyva → alkalmazva → mérve; elutasítás indokkal, visszavonás, lejárat), típus-regiszter kockázattal, alkalmazók (SEO-meta, alt-szöveg, 404 → 301) `before` mentéssel és a későbbi kézi szerkesztést soha nem felülíró visszavonással; autopilot-szintek: a 3-as csak kis kockázatú típusokra, e-mail/poszt/hirdetés/ár/kedvezmény/jogi oldal soha nem automatikus (UI-ban letiltva, szerveren is elutasítva); admin Javaslatok-inbox (szűrők, szerkeszt és jóváhagy, tömeges jóváhagyás, Eredmények fül), Mai teendők, grafikon-jelölések, napi AI-összefoglaló (Haiku, csak összesített számokból)
- Tesztek: 60 új unit (állapotgép, tiltások, folyamat memóriatárral, összefoglaló), 5 + 1 új e2e (jóváhagy → él → visszavon, szerkesztés, elutasítás, 404-átirányítás, tömeges, autopilot-tiltás a szerveren, összefoglaló) – zöld
- Megnézhető: docs/progress/S7.4/ (inbox, eredmények, áttekintés az összefoglalóval, autopilot-szintek); a menüben most csak a legpontosabb elem van kiemelve
- Nyitott: a Google-találat előnézet és a bizonyíték-grafikon a kártyákon az S8-ban jön a konkrét javaslat-típusokkal; az autopilot-értesítés az inboxban és a Mai teendőkben jelenik meg (nincs külön e-mail) → Döntésre vár

## S7.5 – Claude-fordító (2026-12-20)
- Kész: Claude-fordító termékszövegekre: címkék és `{{változók}}` `⟦n⟧` tokenekkel védve (hiányzó/ismétlődő/új token → elutasítva), `translation` v1 prompt (cél márkahang + mindkét nyelv szószedete), piszkozatok (`TranslationDraft`), azonnali vagy kötegelt (fél áras) kérés, a worker tölti ki a kész kötegeket; admin: „Hiányzó termékfordítások kérése”, `/admin/translations/drafts` (forrás ↔ szerkeszthető fordítás, ellenőrzési figyelmeztetések: cedilla, tiltott kifejezés, AI-sablon, személyes adat); jóváhagyás csak tulajdonosnak, a slug a fordított névből egyedi, `nameAi`/`descriptionAi` jelölés, meglévő szöveget nem ír felül
- Tesztek: 7 + 13 domain, 15 szolgáltatás (memóriás tárral, batch ág is), 2 új e2e (kérés → szerkesztés → jóváhagyás → él a /hu/p oldalon; operátor nem hagyhat jóvá, elutasítás nem ír) – zöld; teljes kapu: 1552 unit
- Megnézhető: docs/progress/S7.5/
- Nyitott: a fordítási piszkozat még nem `Recommendation` (az S8-ban kapcsolódik az autopilothoz); a teljes Haiku-szerkesztő kapu a fordításra nem fut, csak a determinisztikus ellenőrzések (a fordítás nem tehet hozzá tényt)

## R7 – AI-mag: kiadás-összefoglaló (2026-12-20)
- **Mi készült:** S7.1 AI-adapter és költségkontroll (Anthropic SDK-adapter, mock, `AiJob`-napló, dupla fizetés elleni inputHash, havi keret 80% figyelmeztetés / 100% kemény leállás, modell-útválasztás, szerkeszthető árlista); S7.2 márkahang nyelvenként, szószedet, javítás-tanulás (`EditFeedback`), verziózott prompt-regiszter; S7.3 minőségkapu (determinisztikus ellenőrzések: karakterkorlátok, cedilla, tiltott/sablonos kifejezések, ár- és %-állítások az Omnibus-tényekkel szemben, saját link + UTM, személyes adat, kitalált tulajdonság → olcsó Haiku-szerkesztő → legfeljebb egy javítókör); S7.4 Javaslatok-inbox (állapotgép, kockázati típusok, alkalmazók visszavonással, autopilot 0–3 szint, napi AI-összefoglaló); S7.5 Claude-fordító (címkevédelem, piszkozatok, jóváhagyás).
- **Biztonsági szabályok, amelyek kódban is érvényesülnek:** ár, kedvezmény, jogi oldal, e-mail, poszt és hirdetés soha nem lehet automatikus (a szerver is elutasítja); az AI nem kap személyes adatot (csak aggregált számokat és terméktényeket); minden AI-szöveg jóváhagyásra vár; a 3-as autopilot-szint csak kis kockázatú, visszavonható típusokra (hiányzó alt-szöveg, hiányzó meta-leírás, 404-átirányítás, fordítási piszkozat) engedélyezett.
- **Admin:** Növekedés → AI és költség (kapcsolat, havi keret, útvonalak, árlista, autopilot-szintek), Márkahang és szószedet, Javaslatok (Beérkező / Eredmények); Fordítások → „Hiányzó termékfordítások kérése”, Fordítási piszkozatok; Integrációk → Anthropic kártya (írható-only, titkosított kulcs).
- **Tesztek:** 1552 unit/DB teszt (134 fájl), a releváns e2e-k (AI-beállítások, javaslatok, fordítási piszkozatok, fordítások, a11y, tartalom) zöldek; valós Anthropic-hívás sehol nincs: mock szolgáltató és fixture-ök, az SDK-adapter hamis klienssel tesztelve. A GitHub Actions továbbra is zárolt, a teljes kaput helyben futtattam.
- **Adatbázis:** additív migrációk (`AiJob`, `IntegrationType.ANTHROPIC`, `BrandVoice`, `EditFeedback`, `Recommendation`, `TranslationDraft`); meglévő adatot nem érint. Kulcs nélkül minden AI-funkció „nincs bekötve”, a worker csendben kihagyja, és semmi nem kerül pénzbe.
- **Indítás:** Integrációk → Anthropic: API-kulcs megadása (vagy `ANTHROPIC_API_KEY` környezeti változó), majd Növekedés → AI és költség: havi keret. A `pnpm worker` gyűjti a kötegeket, tölti a fordítási piszkozatokat és írja a napi összefoglalót (06:00 után). Fejlesztésben `AI_MOCK=1` kulcs nélkül is kipróbálhatóvá teszi (élesben soha nem él).
- **Döntésre vár (új):** Anthropic API-kulcs és a havi keret; román megszólítás (tu/dumneavoastră) és a márkahang-alapértékek jóváhagyása; az autopilot-értesítés (e-mail vagy csak az inbox); a fordítási piszkozatok bekötése az autopilotba (S8).

## S8.1 – Lehetőség-felismerő (szabályok) (2026-12-21)
- Kész: lehetőség-felismerő tiszta szabályokkal (`src/domain/growth/opportunities.ts`): CTR-hiány (a várt CTR-görbe a saját adatból tanul, alapérték-táblából indul), „majdnem első oldal” (5–20. pozíció), kannibalizáció, gyenge/hiányzó meta, hiányzó fordítás forgalmas oldalon, hiányzó alt, 404 → átirányítás-jelölt (szó-átfedéses hasonlóság, rossz oldalra nem irányít); minden lehetőségnek stabil kulcsa, bizonyítéka és becsült extra kattintása van; a szabállyal megoldható típusokból (404 → 301, alt a terméknévből) `Recommendation` készül (kulcs az evidence-ben, 60 napig nem javasolja újra, az autopilot szintje szerint); admin: Növekedés → Lehetőségek (szűrés szabály szerint, legnagyobb 50)
- Tesztek: 21 domain (minden szabály határértékekkel, görbe-tanulás, hasonlóság) + 3 szerver (materializálás, nincs duplikáció, autopilot) + 1 e2e (fixture-sorokból a lista és a szűrés, operátor olvashatja) – zöld; teljes kapu 1576 unit
- Megnézhető: docs/progress/S8.1/
- Nyitott: a javaslatok címe/indoklása magyarul tárolódik (az admin alapnyelve) → Döntésre vár; a többi lehetőség (meta, kategóriaszöveg, belső link) az S8.2 AI-generátor bemenete

## S8.2 – AI-javaslatgenerátor (napi Batch) (2026-12-21)
- Kész: napi AI-javaslatgenerátor a lehetőségekből (meta Haiku 3 változattal, kategóriaszöveg, belső link, útmutató-ötlet) Batch-ben, minőségkapuval; tanulságok a promptban; „Javaslatok generálása most” gomb; a worker naponta 06:00 után fut
- Tesztek: 18 új unit (seo-suggestions, seo-daily), 1 új e2e (generálás → jóváhagyás → meta módosul) – zöld; teljes kapu 1594 unit
- Megnézhető: docs/progress/S8.2/ (Javaslatok oldal AI-kártyákkal, Lehetőségek oldal generáló gombbal)
- Nyitott: a „egy javítókör” helyett a 3 változatot sorban próbáljuk a kapun; az `internal_link` és `guide_idea` javaslatnak nincs alkalmazója (tanácsadói, jóváhagyva marad); a `LearningNote` sorokat az S8.3 írja

## S8.3 – Alkalmazás és mérés (2026-12-21)
- Kész: alkalmazás után a termék `updatedAt` (sitemap `lastmod`) frissül, az oldal gyorsítótára frissül és IndexNow ping megy (kulcs nélkül nincs bekötve); 28 nap után előtte/utána mérés (kattintás, CTR, pozíció) szezonkorrekcióval az azonos nyelvű és típusú oldalak átlagához; ítélet javult/semleges/romlott, romlásnál „érdemes visszavonni” jelzés; tiszta eredményből Haiku-tanulság (`LearningNote`, max 20 aktív területenként); napi `measureJob` a workerben + „Mérés most” gomb
- Tesztek: 18 domain + 5 szerver + 2 hook unit (mérés, szezonkorrekció, ítélet, tanulság-limit), 1 e2e (alkalmaz → lastmod → 30 nap múlva mérés → Javult → tanulság) – zöld
- Megnézhető: docs/progress/S8.3/ (Javaslatok → Eredmények: javult / romlott visszavonási javaslattal / semleges)
- Nyitott: az `internal_link` és `guide_idea` javaslatok nem mérhetők (nincs alkalmazójuk); az alkalmazás-hatás csak a Search Console adatát nézi (nem a bevételt); a tanulságok angolul készülnek, mert a promptokba kerülnek

## S8.4 – Heti SEO-jelentés (2026-12-21)
- Kész: heti SEO-jelentés hétfő 08:00 után (a worker hetente egyszer, kiesés esetén később pótol): top 5 teendő linkekkel, KPI-k az előző héthez képest, a héten alkalmazott változtatások és a beérkezett mérések; Sonnet által írt rövid magyar összefoglaló (a modell csak összesített számokat lát); AI nélkül is elkészül a számokkal; admin oldal + „Jelentés készítése most”; e-mail a tulajdonosoknak
- Tesztek: 10 domain + 3 szerver unit (hétkulcs, tények, e-mail, mock AI, keret elfogyott), 1 e2e (jelentés → összefoglaló + top teendő) – zöld
- Megnézhető: docs/progress/S8.4/ (Növekedés → Heti SEO-jelentés)
- Nyitott: TODO(owner-decision) a heti e-mail a napi összefoglaló kapcsolójához kötött → Döntésre vár

## R8 – SEO-optimalizáló: kiadás-összefoglaló (2026-12-21)
- **Mi készült:** S8.1 lehetőség-felismerő (CTR-hiány a saját adatból tanuló görbével, majdnem első oldal, kannibalizáció, gyenge meta, hiányzó fordítás/alt, 404 → átirányítás); S8.2 napi AI-javaslatgenerátor Batch-ben (3 meta-változat, kategóriaszöveg, belső link, útmutató-ötlet, minőségkapu, tanulságok a promptban); S8.3 alkalmazás (lastmod, gyorsítótár, IndexNow) és 28 napos mérés szezonkorrekcióval, visszavonási javaslat romláskor, Haiku-tanulságok (max 20 aktív területenként); S8.4 heti SEO-jelentés (Sonnet-összefoglaló, top 5 teendő, e-mail).
- **A teljes kör:** Search Console adat → lehetőség → AI-javaslat → minőségkapu → Javaslatok-inbox → jóváhagyás/alkalmazás → 28 nap → mérés (javult / semleges / romlott) → tanulság → a következő javaslatok promptja → heti jelentés. Semmi nem él jóváhagyás nélkül, kivéve a kis kockázatú, visszavonható típusokat az autopilot 3-as szintjén.
- **Biztonsági szabályok, amelyek kódban is érvényesülnek:** az AI-szöveg csak a minőségkapun átjutva kerül a postaládába (három változatból az első megfelelő; ha egyik sem, nem jön javaslat); belső linket csak a megadott saját oldalakra javasol; a heti jelentés és a tanulságok promptja csak összesített számokat tartalmaz (nincs oldal, terméknév, cím, személyes adat); a mérés csak a Search Console számait nézi, a változtatás oldalát az azonos nyelvű és típusú oldalak átlagához viszonyítja (szezon); egy lecserélt érték visszavonása nem írja felül a közben kézzel módosítottat.
- **Admin:** Növekedés → Lehetőségek („Javaslatok generálása most”, legfeljebb 5, AI), Javaslatok (Mérés most, eredmény és visszavonási javaslat az Eredmények fülön, belső link és útmutató-ötlet kártyák), Heti SEO-jelentés („Jelentés készítése most”).
- **Worker:** napi SEO-futás 06:00 után (Batch, fél áron), napi mérés 07:00 után, heti jelentés hétfő 08:00 után; mindegyik egyszer fut naponta/hetente, kulcs és AI-kapcsolat nélkül csendben kihagyja magát.
- **Tesztek:** 1632 unit/DB teszt (141 fájl), az érintett e2e-k (Search Console-kapcsolat és lehetőségek, SEO-generálás, mérés, heti jelentés, javaslatok, AI-beállítások, a11y, admin-belépés) zöldek; valós Anthropic- vagy Google-hívás sehol nincs. A GitHub Actions továbbra is zárolt, a teljes kaput helyben futtattam.
- **Adatbázis:** additív migráció (`LearningNote`, `SuggestionJob`); meglévő adatot nem érint.
- **Becsült AI-költség (SEO-modul):** a napi Batch legfeljebb ~10–20 feladat (Sonnet, fél áron) ≈ 1–3 USD/hó; a tanulságok (Haiku) és a heti jelentés (Sonnet, egy hívás) együtt 1 USD/hó alatt; a „generálás most” gomb gombnyomásonként néhány cent. A havi keret és a kemény leállás (AI és költség oldal) mindezt korlátozza.
- **Döntésre vár (új):** a szabálytól származó javaslatok szövege magyarul tárolódik; a heti e-mail külön kapcsolója vagy időpontja; a tanulságok nyelve (most angol, mert a promptokba kerülnek).

## S9.1 – Marketing-naptár (2026-12-21)
- Kész: marketing-naptár: román ünnepek és vásárlási alkalmak évente számolva (Dragobete, Mărțișor, nőnap, ortodox húsvét és a hozzá kötött napok algoritmussal, május 1., gyereknap, nyári szezon, iskolakezdés, Black Friday és Cyber Monday, Szent András, nemzeti ünnep, karácsony), kapcsolható magyar ünnepek (nyugati húsvéttal), saját események felvétele/törlése; hónap- és hétnézet lapozással (Növekedés → Marketing-naptár)
- Tesztek: 16 domain unit (ortodox húsvét 2018–2032, nyugati húsvét, n-edik hétköznap, éves lista, tartomány, rácsok, űrlap), 1 e2e (április 12. húsvét, saját esemény felvétele és törlése, hétnézet) – zöld
- Megnézhető: docs/progress/S9.1/
- Nyitott: a drag & drop átütemezés a tartalom-piszkozatokkal együtt az S9.6-ban jön (addig nincs mit átütemezni); az események nevei a naptárban magyarul/angolul/románul adatként vannak, saját eseményé mindhárom nyelven azonos

## S9.2 – Szegmensek és kampány-objektum (2026-12-21)
- Kész: szegmens-szabályok (forrás, nyelv, kategória, utolsó rendelés, rendelésszám, költés, vásárlói csoport) hozzájárulás-szűrővel (leiratkozott/anonimizált/hozzájárulás nélküli soha; meglévő vevői kivétel alapból KI, csak a tulajdonos kapcsolja), élő darabszámok cím nélkül, napi pillanatkép; kampány-objektum (cél, időszak, csatornák, szegmens, kupon/akció, keret, UTM-név, állapotgép), két admin oldal
- Tesztek: 22 unit (szegmens + kampány), 2 e2e (szám-előnézet kizárásokkal, kampány UTM + állapotváltás, kivétel-kapcsoló) – zöld
- Megnézhető: docs/progress/S9.2/
- Nyitott: TODO(owner-decision) a meglévő vevői kivételről (jogi megerősítés) → Döntésre vár

## S9.3 – E-mail kampány Brevóval (2026-12-21)
- Kész: e-mail csatorna a kampányhoz: AI-piszkozat (3 tárgy ≤60, preheader ≤100, cím, bevezető, valós termékblokkok) + minőségkapu, szerkesztő, előnézet, tesztlevél a saját címre, tulajdonosi jóváhagyás → Brevo lista (csak jogosult címzett, e-mail + nyelv), kampány és ütemezés; statisztika és Brevo-leiratkozások visszaolvasása (óránkénti worker), napi küldési keret; Brevo-kártya az Integrációkban (kulcs csak írható, mock mód); minden levélben leiratkozás, eladó-azonosítás és UTM
- Tesztek: 24 domain + 14 szolgáltatás (mock-lánc: piszkozat → teszt → jóváhagyás → ütemezve → statisztika; jóváhagyás előtt nulla Brevo-hívás) + 5 élő-adapter fixture teszt; 2 e2e – zöld
- Megnézhető: docs/progress/S9.3/ (a termékes piszkozat előnézete a képernyőképen üres: a termékképek a nem futó webshopról töltődnének)
- Nyitott: TODO(owner-decision) Brevo-fiók, küldő domain, napi keret, eladói adatok → Döntésre vár

## S9.4 – Közösségi posztok: Facebook-oldal + Instagram (2026-12-21)
- Kész: AI-szöveg (csak termékadatból) + szerveroldali kép (termékfotó + valódi ár, akciónál Omnibus 30 napos legalacsonyabb ár), szerkesztés, tulajdonosi jóváhagyás időponttal, ütemezett közzététel a workerben (Instagram-limit esetén várakozás, 2 újrapróbálás), eredmények visszaolvasása, Meta-kártya az Integrációkban (token csak írható, titkosított), mock
- Tesztek: 35 új unit (domain 15, Meta-adapter 6, szolgáltatás 14), 1 e2e (draft → szerkesztés → jóváhagyás → ütemezve, Meta-teszt) – zöld; teljes kapu: 1752 unit, drift nincs
- Megnézhető: docs/progress/S9.4/
- Nyitott: TODO(owner-decision) Meta-app, oldal, Instagram-fiók és token; Meta mint adatfeldolgozó az adatkezelési tájékoztatóban → Döntésre vár

## S9.5 – Stratégia-generátor (2026-12-21)
- Kész: havi `MarketingPlan` (Opus 5.5, az útvonal az AI-beállításoknál átállítható): bemenet csak összesített adat (előző hónap eredménye csatornánként és kampányonként, kínálat, készlet, árrés, naptár, tanulságok), kimenet 2–3 mérhető cél, csatornaarányok, 4–8 kampányötlet, költségkeret, heti ütem; szerkeszthető vázlat, tulajdonosi jóváhagyás → vázlat-kampányok (`planId`, UTM) + tartalomötletek (`ContentDraft`, S9.6 alapja); opcionális automatikus havi javaslat (alapból kikapcsolva)
- Tesztek: 14 domain + 7 szolgáltatás unit (mock AI-val a terv → kampányok → ötletek lánc), 1 e2e – zöld; teljes kapu: 1773 unit, drift nincs
- Megnézhető: docs/progress/S9.5/
- Nyitott: a havi automatikus javaslat bekapcsolása és az AI-keret (20 USD) a tulajdonos dolga → Döntésre vár

## S9.6 – Tartalomgyár (2026-12-21)
- Kész: tartalomgyár (`ContentDraft` bővítve: nyelv, szöveg, verziók, megjegyzések, hibák, jóváhagyó): közös lista + havi naptár húzással történő átütemezéssel (a naptárnézet a S9.1-ből halasztott drag & dropot is hozza), „Új útmutató” varázsló → AI-piszkozat azonnal (sync), SEO-útmutatóötletekből piszkozat egy kattintással, szerkesztő verziókkal (visszaállítás) és megjegyzésekkel, minőségkapu, jóváhagyás (nem publikált útmutató az Útmutatók között), tulajdonosi ütemezés, a worker a napon közzéteszi; tömeges jóváhagyás csak hibátlan, alacsony kockázatú (útmutató) piszkozatra; új AI-feladat: `guide` (Sonnet, beállítható)
- Tesztek: 14 domain + 15 szolgáltatás unit, 1 e2e (varázsló → AI-piszkozat → szerkesztés → megjegyzés → jóváhagyás → ütemezés → húzás a naptárban) – zöld; teljes kapu: 1802 unit, drift nincs
- Megnézhető: docs/progress/S9.6/
- Nyitott: levél, poszt és hirdetés a saját szerkesztőjében készül (itt csak a terve látszik), a nyilvános útmutatóoldal-gyorsítótár frissítése a worker-közzétételnél a következő kéréskor történik

## S9.7 – Hirdetések, 1. fázis (javaslat és kreatív) (2026-12-21)
- Kész: hirdetési javaslat (`AdProposal`) Google keresési, Performance Max és Meta platformra: hirdetéscsoport kategóriánként, kulcsszavak a GSC-ből és a katalógusból (negatív alaplistával három nyelven), AI-írta RSA/PMax/Meta szövegek a karakterkorlátokkal (főcím ≤30, leírás ≤90, hosszú főcím ≤90, Meta ≤125/40/30), a megengedhetetlen állítást (nem igazolt ár/százalék, kitalált tulajdonság) tartalmazó szöveget a determinisztikus ellenőrzés kidobja; szerkesztés soronkénti listákkal, tulajdonosi jóváhagyás (auditálva), Google Ads Editor CSV (minden Paused, UTM-es URL-ek: google/cpc, facebook/paid_social) és másolható blokkok; `/admin/growth/ads` (+ `[id]`), nav „Hirdetések”.
- Tesztek: 34 domain + 17 szolgáltatás unit (karakterkorlátok, export, kulcsszavak, állítás-ellenőrzés, jóváhagyás/export-zár), 2 e2e (Search teljes folyamat korlát-hibával, Meta másolható blokkok) – zöld.
- Megnézhető: docs/progress/S9.7/
- Nyitott: a teljesítmény-olvasás (read-only) és a kapcsolat az S9.8 adapterével készül (ugyanaz a Google Ads/Meta adapter az írási műveletekkel); TODO(owner-decision) a licitstratégiáról és a Meta-célközönségről → Döntésre vár

## S9.8 – Hirdetések, 2. fázis (vezérlés jóváhagyással) (2026-12-21)
- Kész: hirdetések vezérlése jóváhagyással (`/admin/growth/ads/control`): Google Ads (REST/GAQL) és Meta Marketing adapter olvasással (7 napi költés/kattintás/konverzió/ROAS a `MetricDaily` `ads` forrásba) és szűk körű módosítással (szüneteltetés, újraindítás, napi keret, kulcsszó, negatív kulcsszó); minden változtatás `AdOperation` javaslat, amit csak a tulajdonos jóváhagyása futtat (egyszeri, atomi lefoglalás, a szabályok végrehajtáskor újra ellenőrizve), auditálva.
- Védőkorlátok: napi keret legfeljebb ±20% (a nap kiinduló keretéhez), havi költési plafon nélkül költést emelő változtatás tiltott, a várható hó végi költés nem lépheti át a plafont, nem RON fiók vagy elérhetetlen platform esetén nincs emelés; egy kattintásos vészleállítás (minden kampány szünetel, feloldásig semmi sem emelhet), és a worker (`adsJob`, félóránként) a plafon elérésekor automatikusan leállít.
- Kapcsolat: a tulajdonos adja meg az azonosítókat és a titkosított, csak írható kulcsokat (Google fejlesztői token, Meta token); Google Ads OAuth-jogosultság külön gombbal; kulcs nélkül „nincs bekötve”; `ADS_MOCK=1` fejlesztői/teszt üzemmód.
- Tesztek: 18 domain + 14 adapter + 21 szolgáltatás unit, 2 e2e (javaslat→jóváhagyás→végrehajtás mockban, ±20%, plafon, vészleállítás, operátor jogai, titkok) – zöld; teljes kapu 1906 unit.
- Megnézhető: docs/progress/S9.8/
- Nyitott: éles Google Ads/Meta fiókkal még nem próbált (csak mock + fixture) → tesztfiókon próbálandó; TODO(owner-decision) tételek a Döntésre vár listán

## S9.9 – Kampány-riport és visszacsatolás (2026-12-21)
- Kész: kampányriport (`/admin/growth/campaign-report`, hónapválasztóval): bevétel kampányonként a saját rendelésekből (UTM-kampány; a törölt, visszatérített és még ki nem fizetett rendelések nélkül, részleges visszatérítés levonva), hirdetési költség a platform-kampány nevéből a saját `Campaign`-re képezve (UTM-slug egyezés/előtag; a gyűjtő most már elmenti a kampánynevet a `MetricDaily.dims`-be), ROAS (hirdetési bevétel ÷ költség), e-mail/social/Google/Meta csatornák összevetése; a nem hozzárendelhető sorok és a címke nélküli rendelések külön látszanak, így semmi sem vész el vagy duplázódik.
- Visszacsatolás: havi AI-értékelés (`campaign_review` feladat, Haiku, csak összesített számokkal és kampánynevekkel, személyes adat nélkül) → egyetlen tanulság `LearningNote` `strategy` területen (hónaponként egy, újraértékelés felülírja, auditált), amit a következő havi stratégia prompt már betölt; a worker (`reviewJob`) a hónap első 5 napján magától elkészíti az előző hónapét, ha a havi stratégia-automatizmus be van kapcsolva.
- Tesztek: 13 domain + 6 szolgáltatás unit (ROAS, bevétel, hozzárendelés, hónaphatárok, AI mockkal, üres hónap, felülírás), 1 e2e (fixture rendelések + költség → helyes számok, értékelés) – zöld; teljes kapu 1925 unit.
- Megnézhető: docs/progress/S9.9/
- Nyitott: az e-mail/social költsége nincs mérve (csak a hirdetéseké) → Döntésre vár

## R9 – Marketing-stúdió: kiadás-összefoglaló (2026-12-21)
- **Mi készült:** S9.1 marketing-naptár (román ünnepek és vásárlási alkalmak évente számolva, saját események, hétnézet); S9.2 szegmensek és kampány-objektum (hozzájárulás-szűrő, UTM-név, állapotgép); S9.3 e-mail kampány Brevóval (AI-piszkozat, tesztlevél, jóváhagyás, ütemezés, statisztika); S9.4 Facebook-oldal és Instagram posztok (AI-szöveg, szerveroldali kép valódi árral, jóváhagyás, ütemezett közzététel); S9.5 havi stratégia-generátor (Opus, jóváhagyás után kampány- és tartalom-piszkozatok); S9.6 tartalomgyár (útmutató-piszkozatok, kommentelhető átnézés, ütemezés, naptár húzással); S9.7 hirdetési javaslatok (Google Search, Performance Max, Meta; karakterkorlát- és állításellenőrzés; csak Paused Google Ads Editor CSV); S9.8 hirdetések vezérlése jóváhagyással (kampány szüneteltetés/indítás, napi keret ±20%, kulcsszó/negatív kulcsszó, havi plafon, vészleállító); S9.9 kampány-riport (bevétel UTM alapján, költség, ROAS, csatornák összevetése) és havi AI-értékelés, ami tanulságként a következő havi stratégiába kerül.
- **A teljes kör:** naptár → szegmens → kampány → e-mail / social / hirdetés / tartalom piszkozat (AI) → minőségkapu → tulajdonosi jóváhagyás → közzététel vagy ütemezés → mérés (rendelés UTM-mel, hirdetési költség) → riport → havi tanulság → a következő havi stratégia.
- **Biztonsági szabályok, amelyek kódban is érvényesülnek:** semmi sem megy ki ügyfélhez vagy költ pénzt jóváhagyás nélkül (e-mail, social és hirdetés sosem 3. szintű autopilot); az AI nem kap személyes adatot, és a `ContentDraft`/`AdProposal` rögzíti az AI-szerzőt és a jóváhagyót; AI-termékfotó és ügyfélnek szóló AI-chat nincs; ármegjelölés csak az Omnibus-szabállyal; hozzájárulás nélküli, leiratkozott vagy anonimizált cím soha nincs a szegmensben; a hirdetések kezdetben mind Paused; költést emelő változtatás havi plafon nélkül tiltott, a napi keret legfeljebb ±20%, a plafon elérésekor a worker minden kampányt szüneteltet, a vészleállító egy kattintás; kulcsok titkosítva, csak írhatók, az audit sosem tartalmaz értéket.
- **Admin:** Növekedés → Naptár, Szegmensek, Stratégia, Kampányok (e-mail), Tartalom, Közösségi poszt, Hirdetések (+ Vezérlés), Kampányriport; mindegyik hu/en, kulcs nélkül „nincs bekötve”.
- **Worker:** e-mail állapot-frissítés, ütemezett posztok és útmutatók közzététele, havi stratégia-javaslat és előző havi értékelés (a hónap első napjaiban, csak ha a havi automatizmus be van kapcsolva), hirdetések számainak olvasása félóránként és a plafon őrzése; mind csendben kihagyja magát kapcsolat nélkül.
- **Tesztek:** 1925 unit/DB teszt (162 fájl); lint és typecheck tiszta; a teljes e2e-készlet zöld (a 3 párhuzamos workerrel futtatott körben 7 teszt a megosztott fejlesztői szerver terhelése miatt időtúllépett, soros futásban mind zöld; az `admin-auth` külön futtatva zöld); valós külső hívás sehol (Brevo, Meta, Google, Anthropic: csak mock és fixture).
- **Adatbázis:** csak additív migrációk (új táblák/oszlopok alapértékkel); meglévő adatot nem érint; `prisma migrate diff`: nincs eltérés.
- **Indítás/telepítés:** nincs új szolgáltatás; `pnpm db:migrate` után működik. Fejlesztői/tesztkapcsolók (csak nem éles üzemben): `BREVO_MOCK`, `META_MOCK`, `GOOGLE_OAUTH_MOCK`, `AI_MOCK`, `ADS_MOCK`. API-verziók: `GOOGLE_ADS_API_VERSION` (alap v21), `META_GRAPH_VERSION` (alap v21.0).
- **Becsült AI-költség (a mock-futások és a feladat-útvonalak alapján):** havi stratégia (Opus, 1 hívás) ≈ 0,5–1 USD; hirdetési kreatív javaslatonként 1 Sonnet-hívás ≈ 0,02–0,05 USD; e-mail, social és útmutató-piszkozat darabonként ≈ 0,01–0,05 USD; havi kampány-értékelés (Haiku) < 0,01 USD; a SEO-modul (R8) ≈ 2–4 USD/hó. Összesen realisztikusan 5–15 USD/hó, ami belefér az alapértelmezett 20 USD-os havi keretbe (az AI-beállításoknál állítható, elfogyásakor az AI-feladatok leállnak).
- **Tulajdonosi teendők (SPEC-GROWTH 10. fejezet), a Döntésre vár listán részletesen:** Anthropic API-kulcs és havi keret; Search Console (DNS TXT) és a Google Cloud OAuth-kliens (`docs/growth/google-setup.md`); GA4 és Merchant Center; Meta oldal, Instagram-fiók, Meta-app (Standard Access) és hirdetési hozzáférés; Google Ads fiók, fejlesztői token és API-hozzáférés (jóváhagyása napokig tarthat); Brevo-csomag és a küldő domain hitelesítése; márkahang-döntések; jogi tételek ([JOGÁSZ TÖLTI KI]); a hirdetési fiókok éles kipróbálása először tesztfiókon.
