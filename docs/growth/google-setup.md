# Google-kapcsolat beállítása (Search Console, Analytics, Merchant)

A Növekedés modul a saját Google-fiókodból olvas adatot, **csak olvasási joggal**. Ehhez egyszer létre kell hoznod egy Google Cloud-projektet és egy OAuth-klienst. Az alábbi lépések kb. 15 percet vesznek igénybe. A jelszavadat a rendszer soha nem látja: a bejelentkezés a Google oldalán történik, mi csak egy visszavonható hozzáférési jogot kapunk.

> Mindez nem blokkolja a boltot: amíg nincs bekötve, a Növekedés oldalak „nincs bekötve” állapotot mutatnak, a webshop változatlanul működik.

## 1. Google Cloud-projekt

1. Nyisd meg a <https://console.cloud.google.com/> oldalt a céges Google-fiókkal (amelyik a Search Console-hoz és a GA4-hez is hozzáfér).
2. Felül: **Projekt kiválasztása → Új projekt**. Név: például `zellia-growth`. Szervezet nélkül is jó.

## 2. API-k engedélyezése

A projektben: **API-k és szolgáltatások → Könyvtár**, és engedélyezd egyenként (Enable):

| API | Mire kell |
| --- | --- |
| Google Search Console API | keresési teljesítmény (S6.2) |
| Google Analytics Data API | látogatottság és bevétel-arányok (S6.3) |
| Google Analytics Admin API | a GA4-property lista a választóhoz |
| Chrome UX Report API | valós felhasználói sebesség (S6.4) |
| PageSpeed Insights API | heti sebességmérés (S6.4) |
| Merchant API | termékállapotok (S6.7) |

## 3. OAuth-hozzájárulási képernyő

1. **API-k és szolgáltatások → OAuth-hozzájárulási képernyő** (Google Auth platform).
2. Felhasználói típus: **Külső (External)**. Alkalmazás neve: `Zellia Growth`, támogatási e-mail: a saját címed.
3. Hatókörök (scope-ok) hozzáadása, mind **csak olvasható**:
   - `.../auth/webmasters.readonly`
   - `.../auth/analytics.readonly`
   - `.../auth/content` (Merchant Center)
   - `openid`, `email`
4. **Tesztfelhasználók**: add hozzá a saját Google-fiókodat.
5. Állapot: hagyhatod **Testing** módban, de akkor a Google a hozzáférést (refresh token) **7 naponta lejáratja**, és újra kell kapcsolnod. Tartós kapcsolathoz állítsd **In production** állapotba (**Publish app**). Mivel csak te használod, a Google ellenőrzése nem szükséges: a felhasználó „nem ellenőrzött alkalmazás” figyelmeztetést kap, amit a **Speciális → Tovább** gombbal fogadhatsz el.

## 4. OAuth-kliens létrehozása

1. **Hitelesítő adatok → Hitelesítő adatok létrehozása → OAuth-kliensazonosító**.
2. Alkalmazás típusa: **Webalkalmazás**.
3. **Engedélyezett átirányítási URI**: pontosan az, ami az admin **Integrációk → Google** kártyáján az „Átirányítási URI a Google Cloud-kliensben” sorban látszik, például `https://zellia.ro/api/google/callback`. (Fejlesztéshez: `http://localhost:3000/api/google/callback`.)
4. Létrehozás után másold ki a **kliensazonosítót** és a **titkot**.

## 5. Bekötés az adminban

1. Admin → **Integrációk → Google**: írd be az OAuth-kliens azonosítót és titkot, **Mentés**. A titok titkosítva tárolódik, utána már nem látszik.
2. **Kapcsolás Google-fiókkal**: a Google oldalán jelentkezz be, és **engedélyezd az összes kért jogot** (ha egyet is kihagysz, az állapot „nem minden engedélyt adtál meg” lesz).
3. Visszatérve válaszd ki a **Search Console-oldalt** (`sc-domain:zellia.ro`), a **GA4-property-t** és a **Merchant Center-fiókot**. Mindegyik elhagyható.
4. **Kapcsolat tesztelése** → „A kapcsolat rendben van.”

Ha egy lista üres vagy hibát jelez, az általában azt jelenti, hogy a megfelelő API nincs engedélyezve a 2. lépésben, vagy a Google-fióknak nincs hozzáférése az adott property-hez.

## Környezeti változók (tartalék)

Az adminban megadott kliens az elsődleges. Ha nem szeretnéd az adminban tárolni, a szerver környezetében is megadható:

```
GOOGLE_OAUTH_CLIENT_ID=
GOOGLE_OAUTH_CLIENT_SECRET=
```

## Visszavonás

- Az admin **Leválasztás** gombja visszavonja a hozzáférést a Google-nél, és törli a tárolt tokent.
- Bármikor visszavonható a fiókodban is: <https://myaccount.google.com/permissions>.
- Ha a Google a hozzáférést visszavonta (jelszóváltás, 6 hónap inaktivitás, Testing mód 7 napja), a Növekedés oldalak „kapcsold újra” üzenetet mutatnak; a **Kapcsolat tesztelése** ezt `a hozzáférést visszavonták` szöveggel jelzi.

## Mit olvasunk, és mit nem

- Olvasunk: keresési lekérdezések és oldalak teljesítménye, látogatottság és konverzió-arányok, termék-diagnosztika.
- Nem írunk semmit a Google-fiókban, és nem olvasunk vásárlói személyes adatot.
- A Google Cégprofil (Business Profile) szándékosan nincs benne (lásd a `SPEC-GROWTH.md` 0. fejezetét).
