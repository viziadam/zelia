# Növekedési modul – SEO, mérés, AI-optimalizálás és marketing (R5–R9)

Verzió: 1.0 (2026-12-20) · Kiegészíti a `SPEC.md`-t. Ahol ez a fájl mást mond, ez az irányadó az R5–R9 kiadásokra.

## 0. Cél és alapelvek

**Cél:** a zellia.ro forgalmát és bevételét mindhárom nyelven (ro, hu, en) növelni úgy, hogy
1. a technikai SEO hibátlan legyen (ez kód, nem AI);
2. az adminban egy helyen látszódjon minden fontos szám (Google keresés, látogatottság, bevétel csatornánként, sebesség, kampányok);
3. egy háttérben futó AI-réteg naponta elemezze az adatokat, javaslatokat tegyen és szövegeket írjon (SEO, e-mail, közösségi poszt, hirdetés, blog), amelyeket a tulajdonos jóváhagy;
4. a jóváhagyott változtatások automatikusan élesedjenek, és a rendszer 28 nap után megmérje a hatásukat, majd ebből tanuljon.

**Alapelvek (kötelezőek):**
- **Adat először, AI utána.** Az adatgyűjtés, a számítás, az anomália-felismerés és a lehetőségek keresése determinisztikus kód (unit tesztekkel). Az AI csak értelmez, ír és rangsorol, tömörített bemenetből.
- **Ember a hurokban.** Minden, ami pénzt költ (hirdetési keret), vásárlóhoz megy ki (e-mail, poszt), árat vagy kedvezményt állít, vagy jogi szöveget érint, csak jóváhagyás után élesedhet. Kivétel nincs, autopilot-szinttől függetlenül.
- **Minden változtatás visszavonható** (előtte/utána állapot mentve) és naplózott (`AuditLog`).
- **Valós adatból ír.** Az AI soha nem talál ki terméktulajdonságot, árat, kedvezményt, szállítási időt, értékelést vagy véleményt. Ezeket a prompt a DB-ből kapja, a minőségkapu ellenőrzi.
- **Költségtakarékos AI** (6. fejezet): modell-útválasztás, prompt-cache, Batch API, strukturált kimenet, havi keret kemény leállással.
- **Minden külső szolgáltatás adapteren át**, mockkal és rögzített teszt-válaszokkal (fixture), ahogy az `AGENTS.md` előírja. Hozzáférést nem kérsz; ha nincs kulcs, a modul „nincs bekötve” állapotot mutat, a többi működik.

**Ami szándékosan nincs benne:**
- **Google Cégprofil (Business Profile):** csak online boltként nem jogosult (a Google szabálya szerint a vállalkozásnak a nyitvatartási időben személyesen kell találkoznia az ügyfelekkel). Adapter-helyet sem kell építeni; ha később lesz átvevőpont, külön szelet lesz.
- **AI-generált termékfotó:** nem készítünk (félrevezető lehet; a Merchant Center külön jelölést kér rá). Közösségi képek csak a valós termékfotókból, sablonos kerettel.
- **Vásárlói AI-chat:** nem része ennek a körnek.

## 1. Jogi és platformszabályok, amelyeket a kódnak be kell tartania

| Szabály | Mit jelent a kódban |
| --- | --- |
| Román spam-szabály (Legea 506/2004, 12. cikk) | Marketing e-mail csak előzetes, kifejezett hozzájárulással (dupla opt-in, `ConsentLog`), vagy meglévő vásárlónak hasonló termékről, ha a vásárláskor és minden levélben ingyenesen leiratkozhat. Minden levélben leiratkozó link és az eladó azonosítása. A szegmens-építő ezt kötelezően szűri; unit teszt. |
| Omnibus (ár-csökkentés) | Bármilyen „-X%” vagy „régi ár” állítás e-mailben, posztban, hirdetésben csak a meglévő `src/domain/omnibus.ts` szerinti 30 napos legalacsonyabb árral számolható. A minőségkapu ellenőrzi. |
| Valótlan sürgetés, kitalált vélemény tilos | Nincs hamis visszaszámláló, „már csak 2 db” csak valós készletből, értékelést AI nem ír. |
| EU AI Act 50. cikk | A jóváhagyott marketingszöveg emberi szerkesztői felelősség alatt jelenik meg. AI-chat nincs. AI-kép nincs. A `ContentDraft` tárolja, hogy AI írta-e és ki hagyta jóvá (bizonyíték). |
| Google: tömeges, hozzáadott érték nélküli tartalom (scaled content abuse) | Nincs automatikus tömeges oldalgenerálás. Új oldal (útmutató, légitársaság-oldal) csak valós adatból és jóváhagyással. |
| Google Merchant Center: AI-generált termékadat | Ha a feedben szereplő cím vagy leírás AI-generált, a `structured_title` / `structured_description` attribútumban kell küldeni, `digital_source_type = trained_algorithmic_media` jelöléssel. A `Product` mezőin jelöld, ha AI írta. |
| Meta Instagram publikálási limit | A közzétevő tartsa a fiók API-s limitjét (`content_publishing_limit` lekérdezése publikálás előtt). |
| GDPR | Az AI-nak küldött adatban nincs vásárlói név, e-mail, cím. Szegmens-statisztika igen, személyes adat nem. A Brevo, a Meta, a Google és az Anthropic adatfeldolgozóként kerüljön az adatkezelési tájékoztatóba (jogászi feladat: a `Döntésre vár` listára). |

## 2. Architektúra

```
Adatforrások (napi gyűjtők, AI nélkül)          Számítás (src/domain/growth)        AI-réteg (src/server/ai)
  Search Console ─┐                              lehetőség-szabályok                 modell-útválasztó
  GA4 Data API ───┤                              anomália-szabályok                  prompt-regiszter + cache
  CrUX / PSI ─────┼─► napi táblák ─────────────► SEO-audit pontszám ──────────────► Batch / szinkron hívás
  saját RUM ──────┤   (MetricDaily,              kampány-attribúció                  strukturált kimenet (zod)
  saját rendelések┤    SearchQueryDaily…)                                            minőségkapu
  Merchant API ───┤                                    │                                   │
  Brevo / Meta / ─┘                                    ▼                                   ▼
  Google Ads (read)                              Recommendation / ContentDraft  ◄──────────┘
                                                        │
                                          Admin: jóváhagyás / szerkesztés / elutasítás
                                                        │
                                          Alkalmazás domain-függvényen át (+ rollback adat)
                                                        │
                                          Mérés T+28 nap → tanulási napló → következő promptok
```

**Kódhelyek (új):**
- `src/domain/growth/` – tiszta logika: lehetőség-szabályok, várt CTR-görbe, anomáliák, mérés (előtte/utána, szezonkorrekció), SEO-audit szabályok, karakterkorlátok, szegmens-szűrés, román ünnepnaptár (ortodox húsvét számítással).
- `src/server/connectors/` – `gsc`, `ga4`, `crux`, `psi`, `merchant`, `brevo-marketing`, `meta`, `google-ads`. Mindegyik adapter interfész + valós implementáció + mock + fixture.
- `src/server/ai/` – `provider.ts` (interfész), `anthropic.ts`, `mock.ts`, `router.ts` (modell-útválasztás), `prompts/` (verziózott prompt-sablonok fájlban, nem DB-ben), `budget.ts`, `quality-gate.ts`, `batch.ts`.
- `src/server/growth/` – jobok: gyűjtés, elemzés, javaslatgenerálás, alkalmazás, mérés, összefoglaló e-mail.
- `app/admin/(panel)/growth/…` – admin felületek (4. fejezet).
- `app/[locale]/(shop)/…` – útmutatók (blog) és légitársaság-oldalak, `/api/rum`.

**Ütemezés** (a meglévő `src/worker/jobs.ts` mintájára, Europe/Bucharest idő, idempotens jobok):

| Idő | Job |
| --- | --- |
| 02:30 | SEO-audit bejárás (saját sitemapből) |
| 03:00 | Gyűjtők: GSC (3 napos átfedéssel a késés miatt), GA4, Merchant, Brevo/Meta/Ads statisztika |
| 04:00 | Számítás: lehetőségek, anomáliák, mérések (T+28 lejártak) |
| 04:30 | AI Batch beküldése (napi javaslatok, fordítások, piszkozatok) |
| 5 percenként | Batch-eredmények lekérése, minőségkapu, `Recommendation`/`ContentDraft` létrehozás |
| 08:00 | Napi összefoglaló e-mail a tulajdonosnak |
| Hétfő 08:00 | Heti SEO- és marketing-jelentés |
| Hónap 1. | Havi stratégia-javaslat (csak ha be van kapcsolva) |
| Percenként | Ütemezett közzétételek (e-mail kampány, poszt) – csak `approved` állapotból |

## 3. Adatmodell (Prisma, új entitások)

Pénz továbbra is egész szám (bani). AI-költség **micro-USD egész számban** (`costMicroUsd`). Időpontok UTC-ben, megjelenítés Bukarest szerint.

- `GrowthConnection` helyett a meglévő `IntegrationConnection` bővül új típusokkal: `google` (OAuth refresh token titkosítva, kiválasztott GSC property, GA4 property ID, Merchant ID, Ads customer ID), `anthropic`, `meta`, `brevo_marketing`.
- `SearchQueryDaily` (date, page, query, country, device, locale – az URL-ből levezetve, clicks, impressions, ctr ×10000 egészként, position ×100 egészként). Index: (date), (page, date), (query, date).
- `MetricDaily` (date, source: `ga4|rum|crux|psi|merchant|brevo|meta|ads|orders`, metric, dims JSON + `dimsKey` hash, locale?, value BigInt vagy Int). Egyedi: (source, metric, dimsKey, date).
- `RumSample` – nem tárolunk egyedi mintát; a `/api/rum` napi aggregátumot frissít (p75-höz HDR-szerű vödrök: `RumBucket` date, pageType, device, metric, bucket, count).
- `SeoAuditRun` (startedAt, finishedAt, pages, score) és `SeoAuditIssue` (runId, url, locale, rule, severity, details JSON). A legutóbbi futás az élő lista.
- `AiJob` (kind, model, effort, mode `sync|batch`, batchId?, status, promptVersion, inputHash, tokensIn, tokensOut, cacheReadTokens, cacheWriteTokens, costMicroUsd, error?, createdAt, finishedAt). Az `inputHash` megakadályozza, hogy ugyanazt kétszer fizessük.
- `Recommendation` (area: `seo|content|translation|email|social|ads|cro|tech`, type, status: `new|approved|applied|measured|rejected|reverted|expired`, risk: `low|medium|high`, title, rationale, evidence JSON, proposed JSON, before JSON, applied JSON?, expectedImpact, source: `rule|ai`, aiJobId?, createdAt, decidedBy?, decidedAt?, appliedAt?, measureAt?, outcome JSON?, rejectReason?).
- `ContentDraft` (channel: `product_copy|category_text|meta|page|guide|email|social_fb|social_ig|ad_google|ad_meta`, locale, campaignId?, entityRef?, status: `draft|ai_review|needs_changes|pending_approval|approved|scheduled|published|rejected`, body JSON (csatornánként sémával), aiGenerated bool, aiJobId?, versions JSON, comments, approvedBy?, approvedAt?, scheduledAt?, publishedAt?, externalId?, metrics JSON).
- `EditFeedback` (contentDraftId, before, after, channel, locale) – a tulajdonos javításai; ezekből válogat a prompt példákat.
- `BrandVoice` (locale, tone, addressForm, doList, dontList, bannedPhrases, aiClichés, examples JSON, glossary JSON) + `BrandVoiceTranslation` nem kell, ez eleve nyelvenkénti.
- `MarketingPlan` (month, status, goals JSON, channels JSON, budgetBani, body JSON, aiJobId?, approvedAt?).
- `Campaign` (name, goal, startAt, endAt, status, channels, couponId?, promotionId?, utmCampaign, budgetBani?, segmentId?, planId?).
- `Segment` (name, definition JSON – szabályok, nem SQL), `SegmentSnapshot` (segmentId, date, size).
- `CalendarEvent` (date, endDate?, kind: `holiday|shopping|season|own`, key, nameTranslations, notes).
- `Guide` + `GuideTranslation` (slug, title, excerpt, body rich text, seoTitle, seoDescription, coverImage, author, publishedAt, relatedProductIds, relatedCategoryIds, aiGenerated, status).
- `LearningNote` (area, insight, evidence JSON, createdAt, active) – a mérésekből levont, rövid tanulságok, amik a promptokba kerülnek (max 20 aktív területenként).
- `Product`, `ProductTranslation`, `CategoryTranslation`: új mezők: `seoTitleAi bool`, `descriptionAi bool`, `categoryIntro`, `categoryBottomText` (kategóriánál), `imageAltAi bool` – a Merchant-jelöléshez és a riporthoz.
- `NotFoundLog` (path, count, lastSeenAt, referrer?) – a 404-ekből átirányítás-javaslat.

## 4. Admin: új „Növekedés” menücsoport

A `src/admin/nav.ts`-ben új csoport `growthGroup`, új jogosultsági terület `growth` (Tulajdonos: minden; Operátor: megtekintés + piszkozat írás, jóváhagyás és AI-beállítás nélkül).

| Menü | Tartalom |
| --- | --- |
| **Áttekintés** | KPI-kártyák (organikus kattintás, megjelenés, CTR, átlagpozíció, munkamenet, konverziós arány, bevétel csatornánként, CWV p75), nyelvi szűrő (ro/hu/en/összes), időszak (7/28/90 nap, előző időszakkal), grafikon annotációkkal (alkalmazott javaslatok, kampányok), „Mai teendők” (függő jóváhagyások száma), napi AI-összefoglaló 5 mondatban. |
| **SEO** | Fülek: *Audit* (hibák listája súlyosság szerint, oldalankénti pontszám), *Kulcsszavak* (GSC lekérdezések nyelvenként, pozíció-változás, lehetőség-jelölés), *Oldalak* (oldalanként kattintás/CTR/pozíció + SEO-pontszám), *Sebesség* (RUM + CrUX + PSI), *Merchant* (termékállapotok, hibák), *404-ek*. |
| **Javaslatok** | A `Recommendation` inbox: szűrés terület/kockázat/állapot szerint; kártyán: miért (bizonyíték-grafikon), mit (diff-előnézet nyelvenként, Google-találat előnézet meta-nál), várható hatás, kockázat; gombok: Jóváhagy, Szerkeszt és jóváhagy, Elutasít (ok kötelező), Visszavon; tömeges jóváhagyás alacsony kockázatúakra; „Eredmények” fül a mért javaslatokkal. |
| **Tartalomgyár** | `ContentDraft` lista és naptárnézet csatornánként; szerkesztő nyelvi fülekkel; „Új tartalom” varázsló (csatorna, cél, termékek/kategória, hangnem) → AI-piszkozat; verziók, megjegyzések, minőségkapu eredménye. |
| **Marketing-naptár** | Hónap/hét nézet: ünnepek, szezonok, kampányok, ütemezett tartalmak; drag & drop átütemezés piszkozatnál. |
| **Kampányok** | `Campaign` lista és részletek: csatornák, tartalmak, kupon/akció, szegmens, költség, eredmény (bevétel UTM-ből, ROAS). |
| **Stratégia** | Havi `MarketingPlan`: AI-javaslat → szerkesztés → jóváhagyás → kampányokra bontás; előző hónap értékelése. |
| **Hirdetések** | Google Ads és Meta kampányok teljesítménye (ha kapcsolva), AI-kampányjavaslatok és kreatívok, export; 2. fázisban vezérlés jóváhagyással. |
| **Útmutatók** | `Guide` szerkesztő (blog), nyelvi fülek, kapcsolódó termékek. |
| **AI-beállítások** | Anthropic kulcs (titkosítva), havi keret (USD), modell feladatonként (alapértékek a 6. fejezetből), autopilot-szint területenként, márkahang nyelvenként, tiltott kifejezések, glosszárium, „AI-költség” riport (nap/feladat/modell bontásban). |

A meglévő **Integrációk** oldal új kártyákat kap: Google (Search Console, GA4, Merchant, Ads), Meta (Facebook oldal, Instagram, hirdetések), Brevo marketing, Anthropic. Mindegyiken: kapcsolat tesztelése, utolsó futás, hibák.

**Autopilot-szintek** (területenként: SEO-meta, alt-szöveg, fordítás, kategóriaszöveg, e-mail, social, hirdetés):
- 0 = ki; 1 = csak javaslat (alap minden területen); 2 = piszkozat automatikusan, jóváhagyás kell;
- 3 = automatikus alkalmazás értesítéssel és 1 kattintásos visszavonással – **csak** `low` kockázatú típusokra engedélyezhető: hiányzó alt-szöveg, hiányzó meta-leírás, 404 → egyértelmű 301 átirányítás, hiányzó fordítás piszkozata (nem élesítés!).
- E-mail, poszt, hirdetés, ár, kedvezmény, jogi oldal: a 3-as szint nem választható (UI-ban letiltva, szerveroldalon is ellenőrizve, teszttel).

## 5. A tartalom minősége: „emberi” szöveg

1. **Márkahang nyelvenként** (`BrandVoice`): hangnem, megszólítás (ro: alap `tu`, hu: alap tegezés, en: you – `TODO(owner-decision)`), mit szeretünk, mit nem, tiltott kifejezések, nyelvenkénti AI-klisé lista (pl. ro: „în era digitală”, „descoperă universul”; hu: „nem csupán…, hanem”, „a tökéletes választás”; en: „elevate”, „seamless”, „in today’s fast-paced world”), 3–6 jóváhagyott példaszöveg csatornánként.
2. **Few-shot a tulajdonostól:** a jóváhagyott és főleg a kézzel javított szövegek (`EditFeedback`) közül a legfrissebb, csatornára és nyelvre illő 3 kerül a promptba példaként.
3. **Natív nyelv, nem fordítás:** a ro/hu/en szöveget az AI az adott nyelven írja meg a valós adatokból (nem a román fordítása), csak a tényeket osztják meg. Termékleírás-fordításnál glosszárium kötelező (pl. „bagaj de mână” = „kézipoggyász” = „cabin bag”).
4. **Minőségkapu** (`src/server/ai/quality-gate.ts`), két lépésben:
   - Determinisztikus ellenőrzők (unit tesztekkel): karakterkorlátok csatornánként (Google title kb. 60, meta description 120–160, RSA headline ≤ 30, description ≤ 90, e-mail tárgy ≤ 60, preheader ≤ 100, IG caption ≤ 2200), román diakritika (`ș ț` vesszővel; `ş ţ` cedillás tilos), tiltott kifejezések és klisék, ár-/százalékállítások összevetése a DB-vel és az Omnibus-szabállyal, linkek a saját domainre és élnek, UTM megvan, nincs személyes adat, nincs kitalált termékjellemző (a szövegben szereplő méret/anyag/szín szerepel a termékadatban).
   - AI-szerkesztő (Haiku 5.5, alacsony effort, strukturált kimenet): pontozás 1–5 természetesség, márkahang, egyértelműség, meggyőzőség; ha valamelyik < 4, egy javító kör a generáló modellel; ha még mindig < 4, `needs_changes` állapot az okokkal.
5. **Változatok:** meta és e-mail tárgy 3 változatban; a tulajdonos választ (ez is tanulási jel).

## 6. AI-réteg: Claude API, költségre optimalizálva

**Árak és modellek** (forrás: platform.claude.com, 2026. december; a kód ne égesse be, a táblázat a `Setting`-ben szerkeszthető alapértékekkel):

| Modell (`id`) | Input / output USD per millió token | Batch (50%) | Cache-olvasás |
| --- | --- | --- | --- |
| Haiku 5.5 (`claude-haiku-5-5`) | 0,10 / 0,50 (100k token alatti promptnál) | 0,05 / 0,25 | 0,01 |
| Sonnet 5.5 (`claude-sonnet-5-5`) | 2 / 10 | 1 / 5 | 0,10 |
| Opus 5.5 (`claude-opus-5-5`) | 4 / 20 | 2 / 10 | 0,20 |

**Modell-útválasztás (alapértékek, adminban állítható):**

| Feladat | Modell | Effort | Mód |
| --- | --- | --- | --- |
| Minőség-ellenőrzés, osztályozás, kulcsszó-csoportosítás, alt-szöveg termékadatból, rövid kivonatolás | Haiku 5.5 | low | batch (on-demand: sync) |
| Meta title/description, termék- és kategóriaszöveg, e-mail, poszt, hirdetési kreatív, fordítás | Sonnet 5.5 | medium | batch; a „Generálás most” gomb sync |
| Napi SEO-javaslatok, heti jelentés | Sonnet 5.5 | medium | batch |
| Havi stratégia, összetett elemzés (csak kérésre vagy havonta egyszer) | Opus 5.5 | medium | sync |

**Költségtakarékossági szabályok (kötelező):**
1. **Batch API** minden éjszakai és nem sürgős feladatra (50% kedvezmény; a napi ritmusnál a késés nem számít).
2. **Prompt-cache:** a kérés eleje mindig ugyanaz és cache-elt (`cache_control`): rendszerprompt → márkahang → glosszárium → példák; a változó adat a végén. Az effort feladattípusonként rögzített (az effort váltása érvényteleníti a cache-t), és a strukturált kimeneti séma sem változik feladaton belül.
3. **Strukturált kimenet:** `client.messages.parse()` + `zodOutputFormat` (`output_config.format`), így nincs újrapróbálás hibás JSON miatt. Csak `stop_reason = end_turn` esetén dolgozzuk fel.
4. **Tömör bemenet:** az AI nem kap nyers táblát. A `src/domain/growth` előre összesít (top N lehetőség, változások, max ~8–15 ezer token/kérés), és csak a változott elemekről kér újat (`inputHash`).
5. **Csoportosítás:** egy kérés több elemet dolgoz fel (pl. 20 termék meta-javaslata egyszerre), ha a kimenet így is 4–8 ezer token alatt marad.
6. **Kemény havi keret:** alapérték 20 USD/hó. 80%-nál figyelmeztetés (admin + e-mail), 100%-nál minden AI-job leáll a hónap végéig (kivéve, ha a tulajdonos megemeli). A tényleges költséget a válasz `usage` mezőiből számoljuk, `AiJob`-ba írjuk.
7. **Max tokens** feladatonként beállítva; timeout és legfeljebb 2 újrapróbálás exponenciális várakozással; 429/529 esetén a batch-be tolás.
8. **Mock mód** teszteknek és fejlesztésnek: rögzített válaszok, valós hívás nélkül. CI-ban soha nincs valós AI-hívás.

**Becsült havi költség** (a fenti árakkal, batch-csel, 300–500 termékkel; becslés, a valós a riportban látszik): napi SEO-elemzés és javaslatok kb. 1–2 USD/hó; heti jelentés < 0,5 USD/hó; havi stratégia (Opus) < 1 USD; folyamatos tartalom (heti 3–5 poszt, 2 e-mail, 10–30 meta/szöveg) 2–5 USD/hó; egyszeri teljes katalógus-fordítás és -leírás ro→hu/en kb. 5–10 USD. Összesen jellemzően **5–15 USD/hó**, a 20 USD-s keret alatt.

**Prompt-regiszter:** `src/server/ai/prompts/<feladat>.v<N>.ts` – rendszerprompt, bemeneti séma, kimeneti zod-séma, modell/effort alapérték, max tokens. A verziószám az `AiJob.promptVersion`-be kerül; prompt-változás = új verzió (a mérések így összevethetők).

## 7. Adatforrások és gyűjtők

| Forrás | Mit gyűjtünk | Megjegyzés |
| --- | --- | --- |
| Google Search Console API (`searchAnalytics.query`) | napi kattintás, megjelenés, CTR, pozíció: date × page × query × country × device | Az adat 2–3 nap késéssel érkezik: mindig az utolsó 3 napot is újrakérdezzük. Első futáskor 16 hónap visszatöltés, napi bontásban, kvóta-kímélően (oldal × lekérdezés bontás drága). A sorok a top-sorok, nem a teljes adat (ezt a UI jelzi). |
| GA4 Data API (`runReport`) | munkamenetek, felhasználók, elköteleződés, `purchase` konverzió, bevétel csatornacsoport, landing page, nyelv szerint | A bevétel igazság-forrása a saját `Order` tábla; a GA4 csak a csatorna-arányokhoz kell. GA4 csak hozzájárulással mér, ezt a UI jelzi. |
| CrUX API / CrUX History API | mezőadat (LCP, INP, CLS p75) origin és URL szinten | Kis forgalomnál nincs adat; ilyenkor a saját RUM a forrás. |
| PageSpeed Insights API v5 | heti Lighthouse lab-futás a 4 kulcsoldalra, mobil és asztali | A mezőadatot innen nem használjuk (a CrUX API-ból jön). |
| Saját RUM (`/api/rum`) | web-vitals mérés a böngészőből, süti és IP nélkül, csak aggregátum | Oldaltípus (home/category/product/cart/other) × eszköz × nap. |
| Saját rendelések | bevétel, rendelés, kosárérték csatornánként (UTM a rendeléshez mentve: `utmSource/Medium/Campaign` az első érintésből, süti nélkül sessionStorage + rendeléskor) | Ez az attribúció alapja. |
| Merchant API (Merchant Center) | termékállapotok, diagnosztika, ingyenes listázás teljesítmény | A régi Content API for Shopping 2026. augusztus 18-án megszűnt; csak a Merchant API v1 használható. |
| Brevo API | kampány-statisztika (megnyitás, kattintás, leiratkozás) | `GET /v3/emailCampaigns?statistics=globalStats`. |
| Meta Graph API | poszt-elérés, kattintás; hirdetés-insights (ha kapcsolva) | Instagram professional fiók és Facebook-oldal kell. |
| Google Ads API (read) | kampány, hirdetéscsoport, kulcsszó, költség, konverzió | Explorer hozzáférés napi 2880 művelettel elég; a kulcsszótervező csak Basic hozzáféréssel érhető el – addig a kulcsszóötletek a GSC-ből jönnek. |

## 8. Kiadások és szeletek

A munkamódszer változatlan (`AGENTS.md`): függőleges szeletek ebben a sorrendben, szeletenként terv → teszt előbb → megvalósítás → minőségkapu → önellenőrzés → képernyőkép → napló. Közös elfogadási feltétel: lint, typecheck, unit és érintett e2e zöld; mindhárom nyelven működik; az admin oldalak 1440 px-en a design-rendszer szerint; külső szolgáltatás csak mockkal tesztelve.

### R5 – Technikai SEO (AI nélkül)

| ID | Tartalom | Kész, ha… |
| --- | --- | --- |
| S5.1 | **SEO-sablonok és meta:** nyelvenkénti title/description sablonok (termék, kategória, oldal, főoldal, útmutató) változókkal (`{name}`, `{brand}`, `{category}`, `{price}`, `{store}`), egyedi felülírás mezőnként; hossz-jelzés; Google-találat előnézet az adminban; Open Graph és Twitter card minden oldalon nyelvenként (`og:locale` ro_RO / hu_HU / en_GB, `og:locale:alternate`). | Unit teszt a sablonmotorra; e2e: mindhárom nyelven egyedi, nem üres title és description a fő oldaltípusokon |
| S5.2 | **Strukturált adatok bővítése:** BreadcrumbList minden listázó és termékoldalon; ItemList a kategóriaoldalon; Organization logóval és `sameAs` közösségi linkekkel; Product `offers` kiegészítése `shippingDetails` (OfferShippingDetails, RO, díj és kézbesítési idő a beállításból) és `hasMerchantReturnPolicy` (14 nap, visszaküldés módja és költségviselője a beállításból), akciónál `priceValidUntil`; útmutatónál Article. | Unit teszt a JSON-LD építőkre; e2e: minden JSON-LD blokk érvényes JSON és tartalmazza a kötelező mezőket |
| S5.3 | **Feltérképezés és indexelés:** kép-sitemap (`image:image`) a termékekhez; pontos `lastmod`; szűrős/rendezős URL-ek `noindex,follow` + canonical a szűretlen oldalra; lapozott oldalak önálló canonicallal; törölt termék: 301 a kategóriára (vagy 410, beállítható); `NotFoundLog` + 404-lista az adminban egy kattintásos 301-gyel; IndexNow ping (Bing) új/módosult URL-eknél, kulcsfájl a gyökérben. | Unit teszt a canonical/noindex döntésre; e2e: szűrt URL `noindex`; a sitemap képeket tartalmaz |
| S5.4 | **Kategória-tartalom és belső linkek:** kategória-bevezető (a lista felett, rövid) és alsó SEO-szöveg (a lista alatt, lenyitható) nyelvenként; „Kapcsolódó kategóriák” és „Népszerű keresések” blokk (adminban válogatható); termékoldalon „Ebben a kategóriában még” linkek. | E2E: a szövegek mindhárom nyelven megjelennek; nincs üres blokk |
| S5.5 | **Útmutatók (blog) és légitársaság-oldalak:** `Guide` modul (adminszerkesztő, nyelvi fülek, kapcsolódó termékek, Article JSON-LD, sitemap); útvonalak `/ghiduri/{slug}`, `/hu/utmutatok/{slug}`, `/en/guides/{slug}`; a meglévő `AirlineCabinSize` táblából légitársaságonként egy oldal (`/ghiduri/bagaj-de-mana-{airline}` stb.: méretek, súly, utolsó frissítés dátuma, a méretbe illő bőröndök automatikus listája) – csak ha a légitársaság adatai ki vannak töltve. | E2E: útmutató és légitársaság-oldal mindhárom nyelven; a méretbe illő termékek listája helyes (unit) |
| S5.6 | **SEO-audit motor:** éjszakai bejárás a saját sitemapből (max N oldal/éj, sebességkorláttal): title/description hiány, duplikáció, hossz; H1 pontosan egy; alt hiány; canonical és hreflang kölcsönösség; véletlen `noindex`; belső 404/redirect-lánc; hiányzó fordítás indexelhető oldalon; súlyosság és oldalankénti pontszám; admin SEO → Audit. | Unit teszt minden szabályra; a seed-adatokon a futás befejeződik és értelmes hibalistát ad |
| S5.7 | **Valós felhasználói mérés (RUM):** `web-vitals` a storefronton (lusta betöltéssel, a teljesítmény nem romolhat), `/api/rum` rate-limittel, aggregálás vödrökbe, napi p75 oldaltípus × eszköz szerint; admin SEO → Sebesség. | Unit teszt a p75 számításra; Lighthouse mobil a 4 kulcsoldalon továbbra is ≥ 90 |

### R6 – Mérés és Növekedés-irányítópult

| ID | Tartalom | Kész, ha… |
| --- | --- | --- |
| S6.1 | **Google-kapcsolat:** OAuth 2 (offline hozzáférés, refresh token titkosítva) a tulajdonos Google-fiókjával; scope-ok: Search Console (read), Analytics (read), Content/Merchant, Ads (később); property-választó (GSC site, GA4 property, Merchant ID). Mock OAuth-szerver a tesztekhez. | E2E mockkal: kapcsolás → property választás → „Kapcsolat rendben” |
| S6.2 | **Search Console gyűjtő** (7. fejezet) + `SearchQueryDaily`, nyelv levezetése az URL-ből; visszatöltés; kvóta-hiba kezelése (várakozás, folytatás). | Fixture-ből a táblák helyesen töltődnek; ismételt futás nem duplikál |
| S6.3 | **GA4 és saját rendelés-attribúció:** GA4 `runReport` gyűjtő; UTM első érintés mentése a rendeléshez (süti nélkül); csatorna-besorolás (organic, paid, email, social, direct, referral) szabálya a domainben. | Unit teszt a csatorna-besorolásra; a rendelés elmenti az UTM-et (e2e) |
| S6.4 | **Sebesség-gyűjtő:** CrUX API + heti PSI-futás; összevetés a saját RUM-mal. | Fixture-ből a `MetricDaily` helyes |
| S6.5 | **Növekedés → Áttekintés:** KPI-k, grafikonok annotációkkal, nyelvi szűrő, időszak-összevetés, top lekérdezések/oldalak, CSV export (4. fejezet). | Tesztadatokon a számok egyeznek a forrás-táblák összegével (unit) |
| S6.6 | **Anomáliák és napi e-mail (AI nélkül):** szabályok: organikus kattintás −30% (7 nap vs előző 7, min. küszöbbel), indexelt oldalak csökkenése, CWV romlás, Merchant-hibák, feed-hiba, kampány ROAS < küszöb; reggeli összefoglaló e-mail a tulajdonosnak (magyarul). | Unit teszt minden szabályra; az e-mail előnézete az adminban |
| S6.7 | **Merchant API:** termékállapotok és diagnosztika beolvasása, hibalista termékre linkelve; a Google-feed AI-jelölése (`structured_title`, `structured_description`, `digital_source_type`) az AI-írt mezőknél. | Fixture-teszt; a feed validál, AI-mezőnél a jelölés megvan |

### R7 – AI-mag

| ID | Tartalom | Kész, ha… |
| --- | --- | --- |
| S7.1 | **AI-adapter és költségkontroll:** `AiProvider` interfész, Anthropic-implementáció (hivatalos TypeScript SDK), mock; szinkron és Batch (beküldés, lekérés, eredmény-párosítás `custom_id`-val); strukturált kimenet zod-dal; prompt-cache; modell-útválasztó; `AiJob` napló költséggel; havi keret soft/hard; AI-beállítások oldal és AI-költség riport. | Unit teszt: költségszámítás a `usage`-ből (cache-olvasás/írás külön), keret-leállás, útválasztás; mockkal a batch-folyamat végigfut |
| S7.2 | **Márkahang, glosszárium, prompt-regiszter:** `BrandVoice` szerkesztő nyelvenként; alap klisé- és tiltólisták; glosszárium; verziózott promptok; `EditFeedback` mentése minden kézi javításnál; példaválogató. | Unit teszt a példaválogatóra és a prompt-összeállításra (a cache-elt előtag byte-ra azonos marad két kérés között) |
| S7.3 | **Minőségkapu** (5. fejezet, 4. pont): determinisztikus ellenőrzők + Haiku-szerkesztő + egy javító kör. | Unit teszt minden ellenőrzőre (diakritika, korlátok, Omnibus, kitalált tulajdonság); mock AI-val a javító kör működik |
| S7.4 | **Javaslatok-inbox:** `Recommendation` életciklus, admin felület (4. fejezet), alkalmazás domain-függvényen át, `before` mentése, visszavonás, autopilot-szintek kemény tiltásokkal, mérés ütemezése (T+28). | Unit teszt az állapotgépre és a tiltásokra (pl. e-mail nem lehet 3-as szinten); e2e: jóváhagyás → élesedik → visszavonás → visszaáll |
| S7.5 | **Claude-fordító:** `TranslationProvider` implementáció a meglévő interfészre (HTML és `{{változók}}` épen maradnak, glosszárium); tömeges fordítás a Fordítások nézetből Batch-csel; az eredmény piszkozat, jóváhagyás után élesedik; AI-jelölés a mezőn. | Unit teszt: tag- és változó-megőrzés; e2e mockkal: hiányzó hu fordítás → piszkozat → jóváhagyás → megjelenik a boltban |

### R8 – SEO-optimalizáló

| ID | Tartalom | Kész, ha… |
| --- | --- | --- |
| S8.1 | **Lehetőség-felismerő (szabályok):** CTR-hiány (megjelenés ≥ küszöb, CTR a pozícióhoz várt CTR-görbe alatt – a görbe a saját adatból tanul, kezdetben alapérték-táblával); „majdnem első oldal” lekérdezések (átlagpozíció 5–20, megjelenés ≥ küszöb); kannibalizáció (egy lekérdezésre több saját URL); gyenge/hiányzó meta; hiányzó fordítás forgalmas oldalon; alt hiány; 404 → átirányítás-jelölt; minden lehetőség `Recommendation` vagy AI-feladat bemenet, bizonyítékkal. | Unit teszt minden szabályra rögzített adatokon |
| S8.2 | **AI-javaslatgenerátor (napi Batch):** a top lehetőségekre: 3 meta-változat nyelvenként; kategória-bevezető/alsó szöveg bővítése a lekérdezésekhez; termékleírás javítása csak valós termékadatból; belső link javaslat; útmutató-ötlet (cím + vázlat) a „majdnem első oldal” lekérdezésekhez; minőségkapu; a `LearningNote`-ok a promptban. | Mock AI-val a napi futás `Recommendation`-öket hoz létre; a minőségkapun elbukott tétel nem kerül az inboxba jóváhagyandóként |
| S8.3 | **Alkalmazás és mérés:** élesítés (ISR revalidate, sitemap `lastmod`, IndexNow); 28 nap után előtte/utána összevetés (kattintás, CTR, pozíció), szezonkorrekció az oldalcsoport átlagához viszonyítva; eredmény: javult / semleges / romlott; romlásnál visszaállítási javaslat; tanulság (`LearningNote`) generálása Haikuval, max 20 aktív területenként. | Unit teszt a mérésre és a szezonkorrekcióra; e2e mockkal: alkalmaz → (szimulált 28 nap) → mért eredmény az inboxban |
| S8.4 | **Heti SEO-jelentés:** Sonnet, magyarul, rövid: mi változott, mit alkalmaztunk, mi lett az eredménye, top 5 teendő linkekkel; admin + e-mail. | Mockkal generálódik; a számok a gyűjtött adatokból jönnek (a prompt csak összesített adatot kap) |

### R9 – Marketing-stúdió

| ID | Tartalom | Kész, ha… |
| --- | --- | --- |
| S9.1 | **Marketing-naptár:** román ünnepek és vásárlási alkalmak évente számolva (újév, Dragobete 02.24, Mărțișor 03.01, nőnap 03.08, ortodox húsvét – algoritmussal, május 1., gyereknap 06.01, nyári szabadság-szezon, iskolakezdés, Black Friday (november), Szent András 11.30, nemzeti ünnep 12.01, karácsony), magyar ünnepek a hu közönségnek kapcsolhatóan, saját események; hónap/hét nézet. | Unit teszt az ortodox húsvét számítására (több évre) |
| S9.2 | **Szegmensek és kampány-objektum:** `Segment` szabály-szerkesztő (feliratkozók, vásárlók, kosárelhagyók, nyelv, kategória-érdeklődés, utolsó vásárlás, RFM); a hozzájárulás-szűrés nem kapcsolható ki; `Campaign` (cél, időszak, csatornák, kupon/akció, UTM, keret). | Unit teszt: hozzájárulás nélküli vásárló csak a 506/2004 12(2) kivétel feltételeivel kerülhet be; leiratkozott soha |
| S9.3 | **E-mail kampány Brevóval:** kontaktlista-szinkron (csak jogosult címzettek, nyelv attribútummal), AI-piszkozat (tárgy 3 változat, preheader, törzs a meglévő e-mail layouttal, termékblokkok valós adatból), tesztküldés, jóváhagyás → Brevo kampány létrehozása és ütemezése (`POST /v3/emailCampaigns`, majd ütemezés), statisztika visszaolvasása. A napi küldési keret (Brevo-csomag) figyelése. | Mock Brevóval: piszkozat → teszt → jóváhagyás → ütemezve → statisztika; jóváhagyás nélkül nincs küldés (teszt) |
| S9.4 | **Közösségi posztok (Facebook-oldal + Instagram):** Meta-kapcsolat (saját fiókra elég a Standard Access), poszt-piszkozat AI-szöveggel nyelvenként (alap: ro), kép a termékfotóból szerveroldali sablonnal (keret, logó, ár/akció felirat valós adatból, Omnibus-szabállyal), jóváhagyás → ütemezett közzététel; publikálási limit ellenőrzése; eredmények visszaolvasása. | Mock Graph API-val: ütemezett poszt megjelenik „published” állapotban; limit-túllépésnél a közzétevő vár |
| S9.5 | **Stratégia-generátor:** havi `MarketingPlan` (Opus 5.5 vagy Sonnet, beállítható): bemenet az előző hónap eredményei, termékkínálat, árrés, készlet, szezon, naptár, tanulságok; kimenet: 2–3 mérhető cél, csatornánkénti terv, 4–8 kampányötlet, költségkeret-javaslat, heti ütemterv; jóváhagyás után kampányokra és tartalom-piszkozatokra bomlik. | Mock AI-val a terv → kampányok → piszkozatok lánc végigfut |
| S9.6 | **Tartalomgyár:** közös piszkozat-lista és naptár, szerkesztő, verziók, megjegyzések, tömeges jóváhagyás (csak `low` kockázatú tételekre), „Generálás most” (sync), útmutató-piszkozat a SEO-ötletekből. | E2E: új tartalom varázsló → AI-piszkozat (mock) → szerkesztés → jóváhagyás → ütemezés |
| S9.7 | **Hirdetések, 1. fázis (javaslat és kreatív):** Google Ads (keresési és Performance Max) és Meta kampányjavaslat: struktúra, kulcsszavak a GSC-ből és a termékekből, negatív kulcsszavak, RSA headline ≤ 30, description ≤ 90 karakter nyelvenként, Meta szövegek; export (Google Ads Editor CSV) és másolható blokkok; ha kapcsolva, teljesítmény beolvasása (read-only). | Unit teszt a karakterkorlátokra és az exportformátumra |
| S9.8 | **Hirdetések, 2. fázis (vezérlés jóváhagyással):** Google Ads API és Meta Marketing API írási műveletek javaslatként: kampány szüneteltetése/indítása, napi keret módosítása (max ±20%/nap), kulcsszó/negatív kulcsszó hozzáadása; minden csak jóváhagyással; havi költés-plafon és vészleállító gomb. | Unit teszt a plafonra és a ±20%-os korlátra; mockkal a jóváhagyott művelet lefut, a jóvá nem hagyott nem |
| S9.9 | **Kampány-riport és visszacsatolás:** bevétel kampányonként a saját rendelésekből (UTM), költség, ROAS, e-mail/social/ads összevetés; havi AI-értékelés, ami tanulságként bekerül a következő havi stratégiába. | Tesztadatokon a ROAS és a bevétel helyes (unit) |

**Az R9 végén:** záró összefoglaló a chatben és a `PROGRESS.md`-ben: mi készült el, mit kell a tulajdonosnak bekötnie (10. fejezet), mennyi a mért AI-költség a mock-futások alapján becsülve.

## 9. Környezeti változók (kiegészítés a `.env.example`-hez)

A kulcsok elsősorban az adminban adhatók meg (titkosítva, a meglévő mintával); env csak tartaléknak:

```
ANTHROPIC_API_KEY=
AI_MONTHLY_BUDGET_USD=20
GOOGLE_OAUTH_CLIENT_ID=
GOOGLE_OAUTH_CLIENT_SECRET=
GOOGLE_PSI_API_KEY=
INDEXNOW_KEY=
META_APP_ID=
META_APP_SECRET=
```

## 10. Tulajdonosi teendők (a fejlesztés nem vár rájuk, mockkal halad)

Vedd fel a `PROGRESS.md` „Döntésre vár” listájára:
1. Anthropic API-kulcs (platform.claude.com) és a havi AI-keret jóváhagyása (alap: 20 USD).
2. Google Search Console: a zellia.ro domain-tulajdon igazolása (DNS TXT), a sitemap beküldése.
3. Google Cloud projekt + OAuth kliens (a fejlesztő útmutatót ír hozzá: `docs/growth/google-setup.md`).
4. GA4 property és mérési azonosító (a meglévő követőkód-beállításba).
5. Google Merchant Center fiók, a meglévő Google-feed beküldése.
6. Meta: Facebook-oldal, Instagram professional fiók, Meta app (saját fiókra Standard Access elég).
7. Google Ads fiók (ha hirdetni akar) és API-hozzáférés (Explorer automatikus lehet; a kulcsszótervezőhöz Basic kell).
8. Brevo: marketing-küldéshez az ingyenes csomag napi 300 levele kevés lehet → csomagváltás a forgalom szerint.
9. Márkahang alapdöntések: megszólítás nyelvenként, 3–6 saját példaszöveg.

## 11. Források (ellenőrizve 2026. december)

- Claude API árak: https://platform.claude.com/docs/en/about-claude/pricing
- Claude modellek: https://platform.claude.com/docs/en/about-claude/models/overview
- Effort: https://platform.claude.com/docs/en/build-with-claude/effort
- Strukturált kimenet: https://platform.claude.com/docs/en/build-with-claude/structured-outputs
- Google Cégprofil jogosultság: https://support.google.com/business/answer/13763036
- Google: AI-generált tartalom: https://developers.google.com/search/docs/fundamentals/using-gen-ai-content
- Search Console API: https://developers.google.com/webmaster-tools/v1/searchanalytics/query és https://developers.google.com/webmaster-tools/limits
- Merchant API / Content API megszűnése: https://developers.google.com/shopping-content/guides/sunset
- PageSpeed Insights API: https://developers.google.com/speed/docs/insights/v5/get-started
- Google Ads API hozzáférési szintek: https://developers.google.com/google-ads/api/docs/access-levels
- Instagram tartalom-publikálás: https://developers.facebook.com/docs/instagram-platform/content-publishing/
- Brevo kampány API: https://developers.brevo.com/reference/create-email-campaign
- Legea 506/2004: https://legislatie.just.ro/Public/DetaliiDocument/214211
- EU AI Act 50. cikk: https://artificialintelligenceact.eu/transparency-rules-article-50/
