# Glosa – zadání projektu

> Živý dokument. Popisuje, co má Glosa umět, jak je postavená a jak poznáme, že je funkce hotová.
> Při každé větší změně ho aktualizujte. Stav jednotlivých bodů je v posledním sloupci tabulek:
> ✅ hotovo, 🔶 částečně, ⬜ zatím ne.

## 1. Cíl

Glosa je desktopová aplikace pro **překlad souborů gettext (`.po`, `.pot`, `.mo`)** ve Windows, na macOS a na Linuxu. Je to „chytřejší Poedit“ pro jednoho překladatele, hlavně do **češtiny**, především pro **WordPress** (pluginy, motivy, jádro).

Hlavní myšlenky:

1. **Neplatit víc, než je nutné.** Nejdřív se použije to, co už existuje a je zdarma: schválené překlady a glosář z translate.wordpress.org a vlastní paměť překladů. Teprve zbytek jde do strojového překladu, a to nejdřív do DeepL Free, potom do Claude v rámci předplatného.
2. **Konzistentní terminologie.** Glosáře (WordPress.org, Microsoft, vlastní) se zvýrazňují, posílají se překladačům a hlídá je kontrola kvality.
3. **Moderní a přehledné rozhraní.** Práce hlavně z klávesnice, jasný stav souboru, žádné zbytečné dialogy.
4. **Vlastní server.** Překladače, glosáře, paměť a logy běží na vlastním Linux serveru v Dockeru za Cloudflare tunelem. Aplikace na více počítačích sdílí stejná data a funguje i offline.

### Pro koho

- Jeden uživatel (vlastník), více počítačů s Windows.
- Žádné týmy, role ani veřejná registrace.

### Mimo rozsah

- 32bitové systémy; podpis a ověření pro macOS (vyžaduje placený účet Apple Developer).
- Lokální jazykové modely na serveru (server nemá GPU). Volitelné napojení na Ollamu na jiném počítači zůstává.
- Webové rozhraní pro překládání (jen stav serveru přes API).

## 2. Platformy a technologie

| Oblast | Volba |
|---|---|
| Desktop | Electron + electron-vite, React 19, TypeScript |
| Cíl sestavení | **Windows x64**: instalátor NSIS a přenosná verze (portable). ✅ **Linux x64**: `.deb` a AppImage. ✅ **macOS 13+** (Apple Silicon i Intel): `.dmg` bez podpisu Applu. Testy a otevření souboru v nainstalované aplikaci prochází na GitHubu (na Macu jen Apple Silicon); ruční zkouška viz kapitola 9 |
| Server | Node 22, Hono, SQLite (`node:sqlite`), Docker (`node:22-bookworm-slim`) |
| Spojení | Cloudflare Tunnel + Cloudflare Access (servisní token), volitelně přímo v domácí síti |
| Překladače | DeepL API Free, Claude přes Claude Code s předplatným (`CLAUDE_CODE_OAUTH_TOKEN`), volitelně Claude API, OpenAI, Ollama |
| Sestavení | GitHub Actions na `windows-latest`, `ubuntu-latest` a `macos-latest`: E2E testy, pak sestavení (na Linuxu a macOS i zkušební instalace a spuštění); z tagů `v*` jedno společné vydání |
| Aktualizace | electron-updater, GitHub Releases |

Společná logika (PO, glosáře, paměť, překladače) je v `src/core` a používá ji desktop i server.

## 3. Funkční požadavky

### 3.1 Soubory

| # | Požadavek | Stav |
|---|---|---|
| F1 | Otevřít `.po`, `.pot`, `.mo` (dialog, přetažení, poslední soubory, otevření z Průzkumníka přes asociaci) | ✅ |
| F2 | Uložit `.po` se zachováním pořadí, komentářů, příznaků a zastaralých položek, aby diff v gitu obsahoval jen skutečné změny | ✅ |
| F3 | Při uložení volitelně vytvořit `.mo` | ✅ |
| F4 | Export: PO, MO, JSON (Jed pro `wp_set_script_translations`), `.l10n.php` (WordPress 6.5+), CSV | ✅ |
| F5 | Průvodce **nový překlad ze šablony `.pot`**: výběr jazyka (výchozí čeština), hlavičky, Plural-Forms, převzetí hotových překladů z paměti, nabídka doplnit zbytek přes AI | ✅ |
| F6 | Upozornění na neuložené změny při zavření a otevření jiného souboru, i dvojklikem v Průzkumníku | ✅ |
| F8 | **Aktualizace ze šablony** (`msgmerge`): nové texty přibudou, u změněných zůstane starý překlad ke kontrole s předchozím zněním, zrušené se uloží jako zastaralé; jeden krok Zpět | ✅ |
| F9 | **Obnova po pádu**: neuložená práce se průběžně ukládá do `recovery.json` v datové složce a při dalším spuštění se nabídne | ✅ |
| F7 | Název souboru pro WordPress (`{textdomain}-{locale}.po`) se odhadne z hlaviček | ✅ |

### 3.2 Editor

| # | Požadavek | Stav |
|---|---|---|
| E1 | Třísloupcové rozvržení: seznam řetězců, editor, pomocník (návrhy + glosář) | ✅ |
| E2 | Filtry: vše, nepřeložené, ke kontrole (fuzzy), s upozorněním; fulltext v originálu i překladu | ✅ |
| E3 | Množná čísla podle Plural-Forms (čeština: 1 / 2–4 / 5+) | ✅ |
| E4 | Kontext (`msgctxt`), poznámky vývojáře, reference, předchozí znění, vlastní poznámka překladatele | ✅ |
| E5 | Zvýraznění termínů z glosáře v originálu | ✅ |
| E6 | Klávesové zkratky (na Macu Cmd místo Ctrl): Ctrl+Enter potvrdit a další, Ctrl+1–4 použít návrh, Ctrl+↑/↓ pohyb, Ctrl+Z/Ctrl+Y, Ctrl+S, Ctrl+Shift+S, Ctrl+E, Ctrl+F | ✅ |
| E7 | Návrh překladu jedním kliknutím z vybraného překladače | ✅ |
| E8 | Dávkový překlad „Přeložit zbývající“ s odhadem ceny a volbou překladače | ✅ |
| E9 | Kontrola pravopisu v jazyce z nastavení (ve Windows systémová, na macOS systémová s vlastním rozpoznáním jazyka, na Linuxu Hunspell se staženým slovníkem): podtržení v poli překladu, pravým tlačítkem návrhy oprav a „Přidat do slovníku“, k tomu Vyjmout/Kopírovat/Vložit | ✅ |
| E10 | Zpět/znovu přes celý soubor (Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z): skočí na změněný řetězec, psaní v jednom řetězci je jeden krok, dávkový překlad je jeden krok, návrat do uloženého stavu zruší značku neuložených změn | ✅ |

| E11 | **Nástroje** (menu v editoru): Export, Aktualizovat ze šablony, Najít a nahradit s náhledem a výběrem (Ctrl+H), Česká typografie, Korektura s AI | ✅ |
| E12 | Stejný text v souboru jednou: po překladu se nabídne doplnit ostatní místa | ✅ |

### 3.3 Paměť překladů (TM)

| # | Požadavek | Stav |
|---|---|---|
| T1 | Zdroje: schválené překlady z translate.wordpress.org (jádro, plugin nebo motiv podle slugu), vlastní `.po`/`.mo` | ✅ |
| T2 | Oddělení podle jazyka | ✅ |
| T3 | Přesné (100 %) a podobné shody s procentem | ✅ |
| T4 | Úsporný režim dávky: nejdřív paměť od nastaveného prahu (např. 90 %), shody pod 100 % se označí ke kontrole | ✅ |
| T5 | Při uložení se hotové řetězce přidají do zdroje „Vlastní: projekt“ (v režimu serveru se sdílí) | ✅ |

### 3.4 Glosáře

| # | Požadavek | Stav |
|---|---|---|
| G1 | Glosář WordPress.org pro zvolený jazyk | ✅ |
| G2 | Import **TBX** (Microsoft Terminology, TBX 2 i 3) a **CSV** (oddělovač tab/`;`/`,`, záhlaví se pozná) | ✅ |
| G3 | **Vlastní glosář**: editor, rychlé přidání z editoru (+ Termín), export CSV | ✅ |
| G4 | Priorita: vlastní > glosář pluginu > vestavěná terminologie > WordPress.org > CSV > TBX; u termínu je vidět původ | ✅ |
| G5 | Kontrola kvality hlídá vlastní, WordPress.org a CSV; TBX je jen nápověda | ✅ |
| G6 | **Glosář v DeepL**: vlastní glosář (volitelně i WordPress.org) se nahraje do účtu DeepL a používá při překladu; při změně se nahraje znovu | ✅ |
| G7 | Termíny z glosáře dostává i AI v promptu | ✅ |
| G8 | Projektové glosáře pluginů z translate.wordpress.org (podle slugu, verze stable, jinak dev); platí jen pro soubory s touto textovou doménou, prioritu mají hned po vlastním glosáři. Do glosáře v DeepL se nenahrávají. | ✅ |
| G9 | **Vestavěná česká terminologie** z rozhodnutí editora překladu (`src/core/builtinTerms.ts`) a pravidla pro AI (`CS_RULES` v `mt/prompt.ts`): nahrazují odlišné termíny WordPress.org, ustoupí vlastnímu glosáři a glosáři pluginu; jednoznačné termíny jdou i do DeepL; jen pro češtinu | ✅ |

### 3.5 Strojový překlad

| # | Požadavek | Stav |
|---|---|---|
| M1 | **DeepL Free**: ochrana zástupných symbolů (`%s`, `%1$s`, `{var}`, HTML) pomocí XML značek, formálnost (vykání/tykání), stav limitu 500 000 znaků | ✅ |
| M2 | **Claude přes Claude Code** na serveru s předplatným (`claude -p`, strukturovaný výstup JSON, bez nástrojů); v aplikaci se místo ceny ukazuje „Předplatné“ | ✅ |
| M3 | Claude API (placené), OpenAI, Ollama: volitelné, skryté, když nejsou nastavené | ✅ |
| M4 | AI dostane kontext: poznámky vývojáře, `msgctxt`, glosář, podobné schválené překlady, stylová pravidla | ✅ |
| M5 | Množná čísla: AI vrací všechny tvary podle Plural-Forms | ✅ |
| M6 | Přehled útraty a spotřeby (DeepL znaky, tokeny, cena u placených API) | ✅ |
| M7 | Statistika za měsíc (režim Můj server): kolik řetězců přišlo z paměti překladů (zdarma), z DeepL a z Claude | ✅ |
| M8 | **Další AI** s rozhraním jako OpenAI: Gemini, Mistral, OpenRouter, Groq, DeepSeek, xAI nebo vlastní adresa (LM Studio); klíč platí jen pro zvolenou službu a při její změně se smaže; na serveru `OPENAI_BASE_URL` | ✅ |
| M9 | **Korektura s AI**: projde hotové překlady a navrhne opravy s důvodem; nic nemění sama, návrh s poškozenými zástupnými znaky se zahodí. DeepL ji neumí; na serveru musí být verze, která ji zná (starší server aplikace pozná a řekne to) | ✅ |

### 3.6 Kontrola kvality

| # | Požadavek | Stav |
|---|---|---|
| Q1 | Chybějící nebo přebývající zástupné symboly a HTML značky; procenta v běžném textu („50% off“) se za symbol nepovažují | ✅ |
| Q2 | Mezery na krajích, koncová interpunkce, prázdný tvar množného čísla | ✅ |
| Q3 | Nedodržení glosáře, v celém souboru, ne jen u otevřeného řetězce | ✅ |
| Q4 | Filtr „s upozorněním“ a počet chyb ve stavovém řádku | ✅ |
| Q5 | Česká typografie: uvozovky, výpustka, mezera před %; hromadná oprava s náhledem doplní i pevné mezery (jejich chybění se nehlásí) | ✅ |

### 3.7 WordPress.org

| # | Požadavek | Stav |
|---|---|---|
| W1 | Stáhnout aktuální překlad pluginu/motivu (slug nebo odkaz) včetně nepřeložených řetězců | ✅ |
| W2 | Přihlášení v okně na login.wordpress.org; aplikace nevidí heslo, drží jen cookie v oddělené relaci | ✅ |
| W3 | Odeslat hotové (ne fuzzy) řetězce jako návrhy přes import GlotPressu; projekt se pamatuje v hlavičce `X-Glosa-Wporg` | ✅ |
| W4 | Jádro WordPressu: podprojekty `wp/dev`, `wp/dev/admin`, `wp/dev/admin/network` a `wp/dev/cc` se otevřou jako jeden soubor (společné řetězce jen jednou); při odeslání dostane každý podprojekt jen své řetězce | ✅ |
| W5 | Editor překladu (PTE/GTE) může při odeslání zaškrtnout „Uložit rovnou jako schválené“; volba se ukáže jen tomu, komu ji WordPress.org nabídne ve formuláři importu, ostatní posílají návrhy | ✅ |
| W6 | Přehled WordPress.org: pluginy a motivy s návrhy ke schválení (od nejmenšího počtu), nedokončené a nejpoužívanější; hledání, počty po částech projektu, otevření části v editoru | ✅ |
| W7 | Odbavení čekajících návrhů: každý návrh s kontrolou zástupných znaků, značek a glosáře, tlačítka Schválit a Odmítnout po jednom (hromadně záměrně ne); tlačítka jen pro editora překladu, autor návrhu zůstane zachovaný | ✅ |
| W8 | Výběr projektů k překladu: nejpoužívanější jen nedokončené a do zvoleného počtu řetězců, nedokončené podle zbývajících nebo hotovosti; „Přeložit s AI“ stáhne část projektu a rovnou otevře dávkový překlad | ✅ |
| W9 | Historie: každé odeslání, schválení a odmítnutí z Glosy s projektem, časem, účtem, texty a výsledkem (schváleno, čeká, odmítnuto); hledání v projektech i textech; u projektu datum poslední práce. Soubor `wporg-historie.jsonl` v datové složce, jen v daném počítači | ✅ |
| W10 | Konzistence: jak se stejný originál překládá na WordPress.org (varianty, výskyty, jádro) a co k němu říká glosář; i přímo u čekajícího návrhu | ✅ |

| W11 | **Kontrola schválených překladů** části projektu: stejná kontrola jako v editoru, filtr podle druhu, odkaz na řetězec na webu; jen čte | ✅ |
| W12 | **Důvod odmítnutí**: důvody, které nabízí WordPress.org, a komentář pro autora (veřejné pod jménem editora). Odesílá se až po odmítnutí; když selže, odmítnutí zůstane a chyba se ukáže | ✅ |

### 3.8 Můj server

| # | Požadavek | Stav |
|---|---|---|
| S1 | Režim „Můj server“ v nastavení: adresa tunelu, volitelně adresa v domácí síti, Cloudflare Access Client ID/Secret, klíč zařízení | ✅ |
| S2 | Na serveru: překladače, glosáře, paměť, nastavení stylu, log událostí a útraty | ✅ |
| S3 | Místní kopie dat a **offline režim**: uložení, exporty, nastavení a vlastní glosář čekají ve frontě | ✅ |
| S4 | Domácí síť má přednost (rychlý test dostupnosti), jinak Cloudflare | ✅ |
| S5 | Záložka Server: stav, synchronizace, log, útrata, zařízení (odebrání) | ✅ |
| S6 | Záloha a obnovení dat serveru z aplikace: jeden soubor `.json` s nastavením, glosáři a pamětí překladů. Bez klíčů zařízení a logu. Obnovení nahradí současná data | ✅ |
| S7 | Synchronizace po startu a každých 10 minut; překlad streamuje NDJSON s keep-alive | ✅ |

### 3.9 Aktualizace

| # | Požadavek | Stav |
|---|---|---|
| U1 | Instalační verze (na Linuxu AppImage): kontrola po startu a každých 6 hodin, stažení na pozadí, „Restartovat a nainstalovat“ | ✅ |
| U2 | Přenosná verze, balíček `.deb` a macOS: jen upozornění s odkazem ke stažení | ✅ |
| U5 | Automatickou kontrolu aktualizací jde vypnout (Nastavení → Aktualizace); co se kam posílá, popisuje PRIVACY.md | ✅ |
| U3 | Zdroj: GitHub Releases repozitáře, ze kterého byla aplikace sestavena (workflow doplní `repository` do `package.json`) | ✅ |
| U4 | Podepsání instalátoru certifikátem (odstraní varování SmartScreen); postup přes SignPath Foundation v [PODPIS.md](PODPIS.md) | ⬜ |

## 4. Rozhraní (UX)

- ✅ Světlý a tmavý vzhled podle systému, nebo podle volby v Nastavení → Vzhled (platí jen na tomto počítači). Písmo Segoe UI Variable (na Windows 10 Segoe UI, na Linuxu písmo systému) a JetBrains Mono.
- Barvy jsou proměnné na začátku `styles.css`, text má kontrast aspoň 4,5 : 1. Zelená je pro ovládání, žlutý „zvýrazňovač“ patří jen termínům z glosáře a logu. Místo karet se používají rozestupy a linky; rámeček má pole pro překlad.
- V užším okně se menu zúží na ikony.
- Levé menu s popisky: Domů, Editor, Zdroje a AI, Přehled WordPress.org, Můj server (jen v režimu serveru, s barevným stavem), aktualizace (jen když je co nabídnout), Nastavení.
- **Domů**: nedávné soubory s průběhem, „Nový překlad ze šablony“, „Otevřít“, „Z WordPress.org…“, stav glosáře, paměti a překladačů.
- **Editor**: viz 3.2; horní lišta Přeložit zbývající, Nástroje, Odeslat na WordPress.org (jen u souborů z WordPress.org), Uložit jako, Uložit.
- **Zdroje a AI**: záložky Glosář a paměť, Překladače, Server.
- ✅ Zdrojové texty jsou anglicky, překlady v `src/shared/i18n/<jazyk>.po` (čeština a 17 evropských jazyků; kromě češtiny od AI, bez kontroly rodilým mluvčím). Jazyk podle systému nebo podle volby v Nastavení → Vzhled, čísla ve správných tvarech („1 termín, 3 termíny, 5 termínů“). Server odpovídá v jazyce zařízení.
- Chyby se ukazují srozumitelně a bez technických prefixů. U chyb připojení se uvádí, co s tím dělat.

## 5. Nefunkční požadavky

### 5.1 Bezpečnost

- API klíče na desktopu jsou šifrované přes `safeStorage` (Windows DPAPI, na macOS Klíčenka, na Linuxu GNOME Keyring nebo KWallet). Když systém šifrování nemá, klíč se neuloží. Okno (renderer) k nim nemá přístup; vše jde přes úzké API v preloadu (`contextIsolation`, `sandbox`, bez `nodeIntegration`).
- Na serveru jsou klíče jen v `.env`. **Nikdy se neposílají do aplikace a API je nevrací**, vrací jen příznak „nastaveno“.
- Server přijímá jen požadavky s platným JWT z Cloudflare Access a klíčem zařízení (`glosa_…`). Port pro domácí síť přijímá jen klíč zařízení.
- Přihlášení k WordPress.org: heslo zadává uživatel přímo na stránce WordPress.org v oddělené relaci (`persist:wporg`).
- V repozitáři nejsou žádné tajné údaje (`deploy/.env` je v `.gitignore`).

### 5.2 Výkon

- Soubor s 10 000 řetězci se otevře a filtruje bez znatelného zpoždění.
- Hledání v paměti překladů do 100 ms na řetězec.
- Dávkový překlad běží po dávkách (výchozí 25 řetězců) a průběžně ukazuje stav. Jde zrušit.

### 5.3 Spolehlivost

- Uložení nesmí ztratit data: zápis až po úspěšném sestavení obsahu, zachování původní struktury souboru. Co se napíše během ukládání, zůstane jako neuložená změna.
- Pozdní odpověď překladače nepřepíše mezitím napsaný text ani jiný otevřený soubor.
- Bez serveru aplikace dál funguje s místní kopií. Fronta se odešle, jakmile je server dostupný.
- Chyby překladačů (limit, výpadek, odmítnutí) se ukážou a neshodí aplikaci.

## 6. Architektura

```
src/
  core/        logika sdílená aplikací i serverem
    pofile.ts, po.ts      čtení a zápis PO, převod na dokument, MO
    export.ts             MO, JSON (Jed), .l10n.php, CSV
    resources.ts          paměť překladů, synchronizační manifest
    glossary.ts           glosáře (WordPress.org, vlastní, TBX, CSV)
    translate.ts, mt/     DeepL (+ deeplGlossary), Claude API, Claude Code, OpenAI, Ollama
  main/        hlavní proces Electronu (soubory, síť, klíče)
    settings.ts           nastavení a šifrované klíče
    remote.ts             spojení se serverem, synchronizace, offline fronta
    recovery.ts           záchranná kopie neuložené práce
    wporg.ts, wporgForm.ts  translate.wordpress.org
    updater.ts            automatické aktualizace
  preload/     bezpečné API window.glosa
  renderer/    React UI
  server/      Glosa server (Hono, SQLite)
  shared/      typy, jazyky, kontrola kvality, typografie, ceník
    i18n/                 překlady rozhraní (.po a z nich .json)
scripts/i18n.mjs          sběr textů z kódu a kontrola překladů (npm run i18n)
deploy/        Dockerfile, docker-compose (glosa + cloudflared), .env.example, návod
.github/workflows/build.yml   sestavení a vydání pro Windows, macOS a Linux
```

### 6.1 API serveru

Všechny cesty vyžadují ověření (kromě `/api/health`).

| Metoda a cesta | Účel |
|---|---|
| `GET /api/health` | Dostupnost (bez ověření) |
| `GET /api/status` | Verze, zařízení, které klíče jsou nastavené, stav překladačů |
| `GET/PUT /api/settings` | Sdílené nastavení (styl, formálnost, modely, glosář v DeepL…) |
| `GET /api/sync/manifest` | Seznam glosářů a zdrojů paměti s daty změn |
| `GET /api/sync/glossary/:id`, `GET /api/sync/tm/:id` | Stažení jednoho glosáře / zdroje paměti |
| `POST /api/glossary/refresh` | Stáhnout glosář WordPress.org |
| `POST /api/glossary/plugin` | Stáhnout projektový glosář pluginu (`slug`, `locale`) |
| `POST /api/glossary/sources`, `DELETE /api/glossary/sources/:id` | Import a odebrání glosáře |
| `PUT /api/glossary/own` | Uložit vlastní glosář |
| `POST /api/tm/download`, `POST /api/tm/sources`, `POST /api/tm/contribute`, `DELETE /api/tm/sources/:id` | Paměť překladů |
| `GET /api/deepl/usage`, `GET/POST /api/deepl/glossary` | Limit DeepL, stav a nahrání glosáře |
| `POST /api/translate` | Překlad, odpověď jako NDJSON proud |
| `GET /api/logs`, `GET /api/usage`, `POST /api/events` | Log a útrata |
| `GET /api/backup`, `POST /api/backup/restore` | Záloha a obnovení (nastavení, glosáře, paměť) |
| `GET /api/devices`, `DELETE /api/devices/:id` | Zařízení |

### 6.2 Data

- **Desktop:** `%APPDATA%\Glosa`, na macOS `~/Library/Application Support/glosa`, na Linuxu `~/.config/glosa` (nastavení, šifrované klíče, glosáře, paměť). V režimu serveru je místní kopie v `server-cache`.
- **Server:** svazek `/data`: `glosa.db` (zařízení, log, útrata, nastavení), `glossaries/*.json`, `tm/`.

## 7. Testování a kritéria přijetí

E2E testy jsou v `e2e/` a spouští se `npm run test:e2e` (sestaví aplikaci i server). Pomocné funkce v `e2e/helpers.ts` spustí aplikaci s dočasnou datovou složkou (`GLOSA_USER_DATA`), napodobeniny DeepL a translate.wordpress.org (`GLOSA_DEEPL_URL`, `GLOSA_WPORG_URL`) a skutečný Glosa server s klíčem zařízení. Pokrývají F1, F2, F4–F9, E8–E12, G1, G8, G9, M1, M7–M9, Q1, Q3, Q5, S3, S6, U1–U3, U5, W1, W3–W12 a jazyk rozhraní (překladače, glosáře a offline fronta v obou režimech). Nové funkce test mít musí.

Každá funkce je hotová, když:

1. Projde `npm run typecheck`.
2. Je ověřená end-to-end testem v Playwright (Electron), u externích služeb proti napodobenině (DeepL, GlotPress, server vydání, Anthropic API).
3. Funguje v místním režimu i v režimu „Můj server“, včetně offline fronty, pokud se jí týká.
4. Texty v UI jsou v kódu anglicky přes `__()`/`_n()` a mají překlad ve všech jazycích (`npm run i18n` hlásí 0 problémů).
5. Je popsaná v `README.md` (anglicky) i `README.cs.md` (česky), případně v `deploy/README.md`, a v této tabulce má stav ✅.

Ruční test na Windows před vydáním:

- Instalace z `Glosa-Setup-<verze>.exe`, otevření `.po` dvojklikem, uložení, export.
- Nový překlad ze šablony `.pot` a dávkový překlad přes DeepL a Claude.
- Připojení k serveru přes Cloudflare i v domácí síti, odpojení a znovupřipojení.
- Stažení a odeslání překladu na WordPress.org se skutečným účtem.
- Aktualizace z předchozí verze.

## 8. Vydávání

1. Zvýšit `version` v `package.json` a verzi serveru v `src/server/app.ts`.
2. Commit, push do `main`; GitHub Actions spustí E2E testy a sestaví instalátor a přenosnou verzi (Artifacts).
3. `git tag v<verze> && git push --tags` vytvoří Release s `.exe`, `.dmg`, `.deb`, `.AppImage`, `latest.yml`, `latest-linux.yml` a `.blockmap`.
4. Na serveru: `docker compose up -d --build`.

Když GitHub nemá volný Mac, job `macos` po 15 minutách zruší a vydání nevznikne: v Actions stačí dát **Re-run failed jobs**. Kdo nechce čekat, spustí v Actions **Release without Mac** (značka a číslo běhu): vydá Windows a Linux a `.dmg` doplní původní běh, až jeho job `macos` projde.

Repozitář musí být veřejný, jinak automatické aktualizace nefungují.

## 9. Plán dalšího vývoje (backlog)

Body, které čekají na majitele projektu (účty, přihlášky), mají v poznámce, na co čekají.

| Priorita | Úkol | Poznámka |
|---|---|---|
| Vysoká | Ověřit na Windows s reálnými účty: DeepL glosář, odeslání na WordPress.org, aktualizace z GitHub Releases | Zatím testováno jen proti napodobeninám |
| Střední | Vyzkoušet Glosu na skutečném Linuxu: vzhled, dvojklik na `.po`, uložení klíče, aktualizace AppImage | Potřebuje počítač s Linuxem |
| Střední | Vyzkoušet Glosu na skutečném Macu: první spuštění, zkratky s Cmd, otevření `.po` z Finderu, uložení klíče | Potřebuje Mac |
| Odloženo | Podepsání instalátoru (U4) | Má smysl, až Glosu budou používat i další lidé. Postup v [PODPIS.md](PODPIS.md) |
| Střední | Kontrola překladů rozhraní rodilými mluvčími | Kromě češtiny jsou od AI; soubory `.po` jde otevřít v Glose |
| Střední | Vyzkoušet důvod odmítnutí na WordPress.org se skutečným účtem | Formát ověřen podle veřejné stránky, odeslání jen proti napodobenině |

## 10. Pravidla pro vývoj

- Kód, komentáře, testy, zdrojové texty UI a zadání pro AI: angličtina. Tento dokument a commity: čeština. `README.md` a `PRIVACY.md` anglicky (repozitář je veřejný), česká verze README v `README.cs.md`.
- Žádné tajné údaje v repozitáři ani v logu. Klíče se do aplikace nikdy neposílají ze serveru.
- Před commitem `npm run typecheck`; nové funkce s E2E testem.
- Velké změny nejdřív popsat v issue nebo v tomto dokumentu.
- Commity malé a s popisem „co a proč“.
