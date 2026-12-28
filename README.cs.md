# Glosa

[English](README.md) · **Česky**

Chytrý editor překladů `.po` / `.pot` pro Windows, macOS a Linux. Jde o něco jako Poedit, ale napojený na glosáře a schválené překlady z translate.wordpress.org a se strojovým překladem přes DeepL, Claude nebo OpenAI.

Rozhraní je anglicky, česky a v dalších 17 evropských jazycích (chorvatština, dánština, finština, francouzština, italština, maďarština, němčina, nizozemština, polština, portugalština, rumunština, ruština, slovenština, slovinština, španělština, švédština, ukrajinština). Řídí se systémem nebo volbou **Nastavení → Vzhled → Jazyk rozhraní**. Kromě angličtiny a češtiny jde o překlady od AI, které zatím nekontroloval rodilý mluvčí; opravy jsou vítané, viz [Překlady rozhraní](#překlady-rozhraní). Soubory jde překládat do 22 jazyků.

Úplné zadání projektu (cíle, požadavky se stavem, architektura, API, testování a plán dalšího vývoje) je v [docs/ZADANI.md](docs/ZADANI.md).

## Co umí

- **Import**: `.po`, `.pot` i zkompilované `.mo` (Otevřít nebo přetažení do okna, případně dvojklik na soubor).
- **Nový překlad ze šablony `.pot`**: průvodce se zeptá na jazyk (výchozí čeština) a projekt na WordPress.org.
  - Projekt pozná z hlavičky šablony.
  - Stáhne komunitní překlady projektu a převezme všechny 100% shody.
  - Zbytek nabídne k dávkovému překladu.
  - Nastaví `Language` a `Plural-Forms` a při uložení navrhne název `projekt-cs_CZ.po`.
- **Export** pro různé systémy:
  - `.po`
  - `.mo` (jen hotové řetězce)
  - `.l10n.php` (WordPress 6.5+)
  - `.json` (Jed, pro JavaScript a bloky)
  - `.csv` (Excel, korektura)
- **Editor .po/.pot**: seznam řetězců, filtry (nepřeložené, nejasné, s upozorněním), hledání, množná čísla (pro češtinu 3 tvary), kontext, poznámky vývojářů, vlastní poznámky.
  - Uložení zachová pořadí řetězců, komentáře i zastaralé položky, takže v gitu vzniknou jen skutečné změny.
  - Volitelně se zároveň vytvoří `.mo` soubor.
- **Nástroje** (menu se třemi tečkami v editoru):
  - **Aktualizovat ze šablony**: sloučí nový `.pot` jako `msgmerge`. U změněných textů zůstane starý překlad označený ke kontrole, zrušené zůstanou v souboru jako zastaralé.
  - **Najít a nahradit** s náhledem: zaškrtnete, co se opravdu změní; zástupné znaky a značky zůstanou.
  - **Česká typografie** (jen u českých souborů): uvozovky, výpustka, pevné mezery, mezera před %.
  - **Korektura s AI**: Claude, OpenAI nebo jiná AI projde hotové překlady a navrhne opravy s důvodem. Sama nikdy nic nezmění.
- **Stejný text jednou**: když se text v souboru opakuje, Glosa nabídne doplnit překlad i na ostatní místa.
- **Obnova po pádu**: neuložená práce se průběžně drží ve vašem počítači a při dalším spuštění se nabídne.
- **Glosáře**: termíny se v originálu zvýrazní, v pravém panelu je u každého vidět, z jakého glosáře je, a kliknutím se vloží do překladu.
  - **WordPress.org**: oficiální glosář vašeho jazyka.
  - **Glosář pluginu**: některé pluginy (např. WooCommerce) mají na translate.wordpress.org vlastní glosář. Stáhnete ho ve **Zdroje a AI** podle slugu. Platí jen pro soubory toho pluginu (pozná se z textové domény v hlavičce nebo z názvu souboru) a má přednost před glosářem WordPress.org.
  - **Import TBX a CSV**: například Microsoft Terminology (TBX z learn.microsoft.com/globalization/reference/microsoft-terminology) nebo vlastní tabulka (oddělovač tabulátor, středník nebo čárka; sloupce originál, překlad, slovní druh, poznámka). Termíny z TBX slouží jen jako nápověda, CSV hlídá i kontrola kvality.
  - **Vlastní glosář**: závazné termíny, které mají přednost před ostatními. Upravuje se v **Zdroje a AI → Vlastní glosář**, nebo rychle z editoru tlačítkem **+ Termín**. Jde exportovat do CSV.
  - **Glosář v DeepL**: vlastní glosář se nahraje do vašeho účtu DeepL jako glosář (i ve verzi Free) a DeepL ho dodrží při každém překladu. Při změně se nahraje znovu sám. Volitelně i s termíny WordPress.org (**Nastavení → DeepL**).
- **WordPress.org přímo**: **Domů → Z WordPress.org…** stáhne aktuální překlad pluginu nebo motivu (slug nebo odkaz z translate.wordpress.org), nebo celého jádra WordPressu. Hotové řetězce se pak tlačítkem se šipkou nahoru v horní liště editoru odešlou zpět jako návrhy ke schválení. Editor překladu projektu (PTE/GTE) může zaškrtnout **Uložit rovnou jako schválené**; ostatním se tato volba neukáže.
- **Přehled WordPress.org** (ikona zeměkoule): pluginy a motivy s návrhy ke schválení, nedokončené a nejpoužívanější. Každou část jde otevřít v editoru nebo projít její čekající návrhy: Glosa zkontroluje zástupné znaky, značky a glosář a editor překladu je po jednom schválí nebo odmítne. Nejpoužívanější projekty jde vyfiltrovat podle toho, kolik zbývá, a tlačítkem **Přeložit s AI** přejít rovnou k dávkovému překladu. **Konzistence** ukáže, jak se stejný originál překládá na celém WordPress.org a co k němu říká glosář. **Zkontrolovat schválené** projde stejnou kontrolou kvality to, co už na webu platí (jen čte). K odmítnutí jde připojit důvod a komentář pro autora. **Historie** si pamatuje, co se z tohoto počítače odeslalo, schválilo nebo odmítlo a jak se to uložilo.
  - Přihlásíte se v okně přímo na stránce WordPress.org. Glosa heslo nevidí, drží jen přihlašovací cookie.
  - Jádro WordPressu má čtyři podprojekty (web, administrace, síť webů, kontinenty a města). Glosa je otevře jako jeden soubor a při odeslání pošle každému podprojektu jen jeho řetězce.
  - Odesílají se jen hotové řetězce (ne ty ke kontrole). Projekt a jazyk si Glosa pamatuje v hlavičce souboru, takže jde soubor uložit a odeslat později.
- **Paměť překladů**:
  - Zdroje: schválené překlady z translate.wordpress.org (jádro WordPressu, libovolný plugin nebo šablona podle slugu) a vlastní `.po`/`.mo` soubory.
  - Je oddělená podle jazyka.
  - Nabízí 100% i podobné shody s procenty.
- **Strojový překlad**, od nejlevnějšího:
  - **DeepL Free**: zdarma do 500 000 znaků měsíčně.
  - **Claude s předplatným** (Pro/Max) přes Claude Code na vlastním serveru, bez placení za API.
  - Volitelně: **Claude API**, **OpenAI** a každá služba se stejným rozhraním jako OpenAI (**Gemini, Mistral, OpenRouter, Groq, DeepSeek, xAI**, LM Studio nebo vlastní adresa) s vaším klíčem, **lokální AI (Ollama)** na počítači s výkonnou grafickou kartou.
- **Vestavěná česká terminologie**: rozhodnutí editora českého překladu a pravidla pro AI (vykání, zástupné symboly, zápis čísel). Má přednost před odlišnými termíny z WordPress.org, ale ustoupí vašemu glosáři a glosáři pluginu.
- **Úsporný režim**: dávkový překlad nejdřív použije paměť překladů. Práh shody je nastavitelný, například od 90 %, a shody pod 100 % se označí ke kontrole. AI dostane jen to, co zbude.
- **Přehled útraty**: zbývající znaky DeepL, odhad ceny Claude před spuštěním dávky a útrata za AI ve stavovém řádku.
- **AI překlad s kontextem**: AI dostane k řetězci i termíny z glosáře, podobné schválené překlady, kontext, poznámky vývojáře a vaše stylová pravidla.
- **Kontrola pravopisu**: chyby v překladu se podtrhnou, pravým tlačítkem myši jsou návrhy oprav a „Přidat do slovníku“. Jazyk kontroly se řídí jazykem v Nastavení. Ve Windows se používá kontrola pravopisu systému. Pokud chyby nepodtrhává, přidejte jazyk ve Windows (**Nastavení → Čas a jazyk → Jazyk a oblast**). Na Linuxu se slovník pro váš jazyk stáhne při prvním použití. macOS používá vlastní kontrolu a jazyk pozná sám.
- **Kontrola kvality**: chybějící nebo přebývající `%s`/`%1$s`/`{var}`, HTML značky, mezery na krajích, koncová interpunkce, nedodržení glosáře (v celém souboru) a u češtiny typografie.
- **Můj server** (volitelné): překladače (Claude přes Claude Code s předplatným, DeepL), glosář, paměť překladů a log běží na vašem serveru v Dockeru, za Cloudflare tunelem. Aplikace na každém počítači drží místní kopii dat a funguje i offline. Návod je v [deploy/README.md](deploy/README.md).
- **Automatické aktualizace**: instalační verze si novou verzi z GitHub Releases stáhne na pozadí a nabídne **Restartovat a nainstalovat** (jinak se nainstaluje při zavření). Na Linuxu to platí pro AppImage. Přenosná verze, balíček `.deb` a verze pro macOS jen upozorní a nabídnou odkaz ke stažení. Stav je v **Nastavení → Aktualizace**, kde jde automatickou kontrolu vypnout.
- **Vlastní paměť**: při uložení se hotové překlady souboru přidají do zdroje „Vlastní: projekt“ (v režimu serveru se dostanou i na ostatní počítače).

Aplikace je pouze 64bitová. Ke stažení v [posledním vydání](https://github.com/kalich5/glosa/releases/latest):

- **Windows**: instalátor `Glosa-Setup-<verze>.exe` nebo přenosná verze.
- **Linux**: `Glosa-<verze>-linux.deb` (Debian, Ubuntu, Mint) nebo `Glosa-<verze>-linux.AppImage` pro ostatní distribuce (nastavte ho jako spustitelný a spusťte). Pro API klíče musí běžet GNOME Keyring nebo KWallet, bez nich je Glosa odmítne uložit. Na Ubuntu 24.04 a novějším použijte raději `.deb`: systém tam AppImage nedovolí sandbox, takže běží bez něj.
- **macOS 13 nebo novější**: `Glosa-<verze>-mac-arm64.dmg` (Apple Silicon, M1 a novější) nebo `-mac-x64.dmg` (Intel). Otevřete ho a přetáhněte Glosu do Aplikací. Glosa není podepsaná placeným účtem Apple, takže macOS první spuštění zablokuje: zkuste ji jednou otevřít a pak v **Nastavení systému → Soukromí a zabezpečení** klikněte na **Přesto otevřít**. Po aktualizaci se to může opakovat.

## Rozhraní

Světlý a tmavý vzhled s popsaným menu vlevo (v úzkém okně jen ikony):

- **Domů**: nedávné soubory s průběhem překladu, tlačítko „Nový překlad ze šablony“ a stav glosáře, paměti i překladačů.
- **Editor**:
  - Vlevo je seznam řetězců s filtry (Nepřeložené, Ke kontrole, Upozornění) a hledáním.
  - Uprostřed je velký originál se zvýrazněnými termíny a zástupnými symboly a pod ním pole pro překlad. Množné číslo má záložky 1 / 2–4 / 5 a více.
  - Vpravo jsou návrhy z paměti a AI a termíny z glosáře.
- **Zdroje a AI**: glosáře (WordPress.org, vlastní, import TBX/CSV), paměť překladů, stav překladačů (lokální AI, limit DeepL, útrata za Claude) a pokyny pro styl.
- **Dialogy**:
  - průvodce novým překladem ze šablony
  - dávkový překlad s výběrem překladače a odhadem ceny
  - export více formátů najednou do zvolené složky

Vzhled se řídí podle systému; v **Nastavení → Vzhled** jde zvolit trvale světlý nebo tmavý.

## Klávesové zkratky

Na Macu používejte Cmd místo Ctrl.

| Zkratka | Akce |
|---|---|
| Ctrl+O / Ctrl+S / Ctrl+Shift+S | Otevřít / Uložit / Uložit jako |
| Ctrl+Enter | Potvrdit (zruší „nejasný“) a přejít na další nehotový řetězec |
| Ctrl+↑ / Ctrl+↓ | Předchozí / další řetězec |
| Ctrl+1 … Ctrl+4 | Použít návrh z pravého panelu |
| Ctrl+B | Zkopírovat originál do překladu |
| Ctrl+U | Přepnout „ke kontrole“ (fuzzy) |
| Ctrl+Z / Ctrl+Y (nebo Ctrl+Shift+Z) | Zpět / znovu přes celý soubor: skočí na změněný řetězec, celý dávkový překlad je jeden krok |
| Ctrl+F / Ctrl+H | Hledat / Najít a nahradit |
| Ctrl+E | Export |
| Tab (v množném čísle) | Další tvar |

## První spuštění

1. **Zdroje a AI → Glosář WordPress.org → Stáhnout.**
2. **Zdroje a AI → Jádro WordPressu** (asi 12 tisíc schválených překladů). Případně přidejte pluginy nebo šablony podle slugu (např. `woocommerce`).
3. **Nastavení** (ozubené kolo vlevo dole): vložte API klíče. Ukládají se zašifrované přes Windows DPAPI, na macOS přes Klíčenku, na Linuxu přes systémovou klíčenku (Electron `safeStorage`).
   - **DeepL**: klíč končící `:fx` se automaticky použije s bezplatným API.
   - **Claude**: klíč z platform.claude.com. Předplatné claude.ai (Pro/Max) API nepokrývá, API se platí zvlášť. Místo klíče jde použít `ant auth login` (zaškrtněte „Použít systémové přihlášení“). Výchozí model je `claude-opus-5-5` s nízkým úsilím (rychlé). Model i úsilí jde změnit.
   - **OpenAI, Gemini a další AI**: vyberte službu, vložte její klíč a napište přesný název modelu. Klíč se posílá jen této službě a při změně služby se smaže.
   - **Lokální AI** (volitelné, má smysl jen s výkonnou grafickou kartou): nainstalujte Ollama z ollama.com, stáhněte model (`ollama pull …`) a v Nastavení ho vyberte přes „Načíst modely“.
   - **Claude s předplatným** (Pro/Max místo placeného API) jde přes vlastní server, kde ho volá Claude Code – viz [deploy/README.md](deploy/README.md).
4. Upravte **pokyny pro AI překlad** (vykání/tykání, typografie…).

Data (nastavení, glosář, paměť) jsou v `%APPDATA%\Glosa` (macOS: `~/Library/Application Support/glosa`, Linux: `~/.config/glosa`). V režimu „Můj server“ je místní kopie dat ze serveru v `%APPDATA%\Glosa\server-cache`.

### S vlastním serverem

Místo bodů 1 a 3 nainstalujte server podle [deploy/README.md](deploy/README.md) a v **Nastavení → Připojení** zvolte **Můj server**. Klíče k překladačům pak zůstávají jen na serveru. Stav spojení ukazuje ikona serveru v levé liště (zelená = dostupný, oranžová = čeká se na odeslání, červená = offline). Log, útrata za měsíc (kolik řetězců přišlo z paměti překladů, z DeepL a z Claude) a seznam zařízení jsou ve **Zdroje a AI → Server**. Tam je i **záloha a obnovení** dat serveru (nastavení, glosáře a paměť překladů do jednoho souboru).

## Vývoj a sestavení

Je potřeba Node.js 22 nebo novější.

```bash
npm install
npm run dev        # spustí aplikaci s živým přenačítáním
npm run typecheck  # kontrola typů
npm run test:e2e   # sestaví aplikaci i server a spustí E2E testy (Playwright)
npm run dist       # vytvoří instalátor dist/Glosa-Setup-<verze>.exe
```

Pokud `npm run dist` běží na Windows, nic dalšího není potřeba. Na Linuxu je potřeba Wine. Balíčky pro Linux vytvoří `npm run dist:linux` (spusťte ho na Linuxu). Pro macOS `npm run dist:mac` (jen na Macu).

## Architektura

- `src/core/`: logika sdílená aplikací i serverem
  - `pofile.ts`: čtení a zápis PO se zachováním pořadí
  - `po.ts`: převod mezi souborem a dokumentem v editoru, kompilace `.mo` (přes `gettext-parser`)
  - `export.ts`: export do MO, JSON (Jed), `.l10n.php` a CSV
  - `resources.ts`: paměť překladů z translate.wordpress.org, fuzzy vyhledávání, synchronizační manifest
  - `glossary.ts`: glosáře (WordPress.org, vlastní, import TBX a CSV), vyhledávání termínů; `mt/deeplGlossary.ts`: glosář v DeepL
  - `translate.ts` a `mt/`: DeepL (ochrana zástupných symbolů pomocí XML značek), Claude (Anthropic SDK, strukturovaný výstup, záložní model při odmítnutí), OpenAI, Ollama; `claudecode.ts`: Claude přes Claude Code (`claude -p`) s předplatným
- `src/main/`: hlavní proces Electronu. Soubory, síť a API klíče jsou jen tady, okno k nim nemá přímý přístup.
  - `settings.ts`: nastavení a šifrované klíče
  - `wporg.ts`, `wporgForm.ts`: přihlášení k WordPress.org, stažení překladu projektu a odeslání návrhů (import GlotPressu)
  - `updater.ts`: automatické aktualizace (electron-updater, GitHub Releases)
  - `remote.ts`: spojení se serverem (domácí síť / Cloudflare Access), synchronizace místní kopie, offline fronta, překlad přes NDJSON proud
- `src/server/`: Glosa server (Hono, Node 22, SQLite z `node:sqlite`)
  - `auth.ts`: ověření Cloudflare Access (JWT) a klíče zařízení
  - `db.ts`: zařízení, log událostí, útrata, nastavení
  - `app.ts`: API (`/api/status`, `/api/sync/*`, `/api/translate`, `/api/logs`, `/api/usage`, `/api/devices`…)
  - `main.ts`: spuštění a příkazy `device add|list|revoke`
- `deploy/`: Dockerfile, docker-compose (Glosa s Claude Code + cloudflared), vzor `.env` a návod
- `src/preload/`: úzké a bezpečné API `window.glosa` pro okno
- `src/renderer/`: uživatelské rozhraní v Reactu
- `src/shared/`: sdílené typy a kontrola kvality

### Překlady rozhraní

Zdrojovým jazykem je angličtina: texty jsou v kódu jako `__('…')`, `_n('…', '…', n)` nebo `_x('…', 'kontext')`. Překlady jsou běžné soubory `src/shared/i18n/<jazyk>.po`, takže je jde upravovat přímo v Glose.

```bash
npm run i18n             # sebere texty z kódu do .po a přeloží je do .json
npm run i18n -- --check  # běží při kontrole typů: nic nechybí, není zastaralé ani nemá rozbité zástupné znaky
```

Nový jazyk: založte prázdný `src/shared/i18n/<jazyk>.po`, spusťte `npm run i18n`, soubor přeložte, spusťte příkaz znovu a přidejte jazyk do `UI_LANGUAGES` v `src/shared/i18n/index.ts`.

### Testy

E2E testy jsou ve složce `e2e/` (Playwright, Electron). Spouští sestavenou aplikaci s vlastní dočasnou datovou složkou a externí služby nahrazují napodobeninami na `127.0.0.1`, takže nic nejde na internet:

- `files.spec.ts`: otevření `.po` z příkazové řádky, úprava a uložení se zachováním struktury souboru.
- `spelling.spec.ts`: jazyk kontroly pravopisu podle nastavení a nabídka s opravami po pravém kliknutí.
- `plugin-glossary.spec.ts`: glosář pluginu platí jen pro soubory toho pluginu (místně i přes server).
- `core.spec.ts`: otevření jádra WordPressu jako jednoho souboru a odeslání návrhů do správných podprojektů (napodobenina GlotPressu).
- `approval.spec.ts`: odeslání na WordPress.org rovnou jako schválené jen pro editora překladu, ostatní posílají návrhy.
- `suggestions.spec.ts`: přehled WordPress.org a schválení nebo odmítnutí čekajících návrhů (i s důvodem), kontrola schválených překladů.
- `file-glossary.spec.ts`: kontrola glosáře v celém souboru.
- `tools.spec.ts`: aktualizace ze šablony, najít a nahradit, česká typografie, stejný text jednou.
- `proofread.spec.ts`: korektura s AI jen navrhuje (místně i přes server).
- `recovery.spec.ts`: obnova neuložené práce po pádu.
- `unsaved.spec.ts`: dotaz na neuložené změny.
- `percent.spec.ts`: procenta v běžném textu nejsou zástupný znak.
- `language.spec.ts`: jazyk rozhraní, přepnutí bez ztráty práce, odpovědi serveru podle jazyka zařízení.
- `overview.spec.ts`: filtry přehledu WordPress.org, přechod k překladu s AI, konzistence a historie odeslání.
- `terminology.spec.ts`: vestavěná terminologie a pravidla pro AI, jiná služba AI a její klíč (místně i přes server).
- `keys.spec.ts`: klíče se ukládají jen šifrovaně, bez systémové klíčenky vůbec; nečitelný klíč nezabrání spuštění.
- `theme.spec.ts`: volba světlého a tmavého vzhledu se uloží a platí i po restartu.
- `undo.spec.ts`: Zpět/znovu přes celý soubor.
- `export.spec.ts`: export do PO, MO, `.l10n.php`, JSON a CSV; do MO se nezapíše řetězec ke kontrole.
- `template.spec.ts`: nový překlad ze šablony `.pot` (jazyk, Plural-Forms, převzetí shod z WordPress.org, název `ukazka-cs_CZ.po`).
- `offline.spec.ts`: v režimu „Můj server“ při vypnutém serveru čeká uložení ve frontě a po obnovení spojení odejde.
- `statistics.spec.ts`: řetězce převzaté z paměti překladů se ukážou v měsíční statistice serveru.
- `backup.spec.ts`: záloha serveru z aplikace a obnovení smazaného glosáře; v záloze není klíč zařízení.
- `updates.spec.ts`: kontrola nové verze proti napodobenině GitHub Releases (přenosná i instalační verze); vypnutá automatická kontrola se GitHubu sama neptá.
- `translators.spec.ts`: stažení glosáře WordPress.org a dávkový překlad přes DeepL, jednou v místním režimu a jednou přes skutečně spuštěný Glosa server (režim „Můj server“).

Na Linuxu bez grafiky spusťte testy přes `xvfb-run npm run test:e2e`; potřebují odemčenou GNOME Keyring (viz workflow). Proměnné jen pro testy: `GLOSA_USER_DATA` (datová složka aplikace), `GLOSA_DEEPL_URL`, `GLOSA_WPORG_URL` (adresy napodobenin; u serveru stejné proměnné v jeho prostředí).

Server lokálně bez Dockeru: `npm run build:server && GLOSA_DATA_DIR=./data GLOSA_LAN_PORT=8788 node out/server/server.js`.

## Další vývoj

Plán dalšího vývoje je v [docs/ZADANI.md](docs/ZADANI.md), kapitola 9.

## Sestavení na GitHubu

V repozitáři je workflow `.github/workflows/build.yml`. Po každém pushi do `main` nejdřív spustí typecheck a všechny E2E testy; když projdou, sestaví na Windows instalátor `Glosa-Setup-<verze>.exe` i přenosnou verzi. Na Linuxu spustí stejné testy, sestaví `.deb` a AppImage a obojí zkusí spustit; na macOS totéž s `.dmg`. Soubory najdete v záložce **Actions → Artifacts**.

Pushnutím tagu se z nich automaticky vytvoří vydání (Release). Tag musí odpovídat verzi v `package.json`:

```
git tag v0.3.0 && git push --tags
```

### Automatické aktualizace

- Aplikace hledá aktualizace v repozitáři, ze kterého ji GitHub sestavil (workflow doplní pole `repository` v `package.json`). Ve vydání musí být i `latest.yml`, `latest-linux.yml` a `.blockmap`; workflow je tam přidá sám.
- Repozitář musí být **veřejný**, nebo aspoň jeho vydání. U soukromého repozitáře GitHub soubory bez tokenu nevydá a aktualizace neproběhnou (aplikace to v Nastavení napíše). Zdrojový kód může zůstat soukromý v jiném repozitáři a vydání publikovat do veřejného.
- Aplikace sestavená mimo GitHub (např. `npm run dist` doma) aktualizace nehledá.
- Nové vydání: zvyšte `version` v `package.json`, commitněte a pushněte tag `v<verze>`. Nainstalované aplikace si ho do několika hodin stáhnou (kontrolují po startu a pak každých 6 hodin).

## Soukromí

Žádná telemetrie. Co Glosa kam posílá (a jen na váš pokyn, kromě kontroly aktualizací, kterou jde vypnout), je v [PRIVACY.md](PRIVACY.md#zásady-ochrany-soukromí).
