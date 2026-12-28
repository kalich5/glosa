# Privacy policy

**English** · [Česky](#zásady-ochrany-soukromí)

Glosa has no telemetry, analytics or crash reporting, and no account with the Glosa project. It does not send your files or data anywhere unless you ask it to.

## What is sent automatically

- **Update check** (GitHub): after start and then every 6 hours Glosa downloads `latest.yml` (the Linux AppImage `latest-linux.yml`) from `github.com/kalich5/glosa/releases` to see whether a new version exists. GitHub sees your IP address, as with any download. No other data is sent. You can turn it off in **Settings → Updates → Check for updates automatically**; then Glosa checks only when you click **Check for updates**.
- **Spell-check dictionary** (Linux only): the dictionary for the language in Settings is downloaded once from Google's servers (the standard Chromium mechanism). Google sees your IP address and the language, not your texts. Spell checking itself runs on your computer.

## What is sent only to services you set up or use

- **DeepL**: the strings you translate (with their context), your own glossary if DeepL glossaries are enabled, and a request for your remaining character quota (shown in the app). Sent to DeepL with your own API key.
- **Claude (Anthropic), OpenAI or another AI service you choose** (e.g. Gemini, Mistral, OpenRouter): the strings you translate or have proofread, with context, glossary terms, similar approved translations and your style instructions. Sent with your own API key, or via your own server.
- **Local AI (Ollama)**: the same, but to the address you enter (usually your own computer).
- **translate.wordpress.org**: downloading glossaries and translations, project statistics and waiting suggestions when you open the WordPress.org overview, the source text you look up in Consistency, and, only when you click, submitting your finished translations or approving and rejecting suggestions (with the reason and comment you write, which are public) under your WordPress.org account. You sign in on the WordPress.org page itself; Glosa never sees your password and only keeps the login cookie on your computer.
- **Your own Glosa server** ("My server" mode): translation requests, your glossary and translation memory, saved files' finished translations, and an event log (file names, string counts, translator used). The app syncs with it automatically while this mode is on. The server is yours; nothing goes to the Glosa project.

## What stays on your computer

Settings, glossaries, translation memory, a recovery copy of unsaved work (`recovery.json`, deleted after saving or discarding) and the files you edit stay in `%APPDATA%\Glosa` (macOS: `~/Library/Application Support/glosa`, Linux: `~/.config/glosa`) and wherever you save them. API keys are stored encrypted with Windows DPAPI, on macOS with a key from the Keychain, on Linux with a key from the system keyring; if there is no keyring, Glosa does not save them. On Windows and macOS, spell checking uses the spell checker built into the system.

---

# Zásady ochrany soukromí

[English](#privacy-policy) · **Česky**

Glosa nemá telemetrii, analytiku ani hlášení pádů a nepotřebuje žádný účet u projektu Glosa. Vaše soubory ani data nikam neposílá, pokud o to sami nepožádáte.

## Co se posílá samo

- **Kontrola aktualizací** (GitHub): po spuštění a pak každých 6 hodin Glosa stáhne `latest.yml` (AppImage na Linuxu `latest-linux.yml`) z `github.com/kalich5/glosa/releases`, aby zjistila, jestli je nová verze. GitHub uvidí vaši IP adresu jako u každého stahování. Nic jiného se neposílá. Vypnete to v **Nastavení → Aktualizace → Kontrolovat aktualizace automaticky**; pak Glosa kontroluje jen po kliknutí na **Zkontrolovat aktualizace**.
- **Slovník pro kontrolu pravopisu** (jen na Linuxu): slovník pro jazyk z Nastavení se jednou stáhne ze serverů Googlu (běžný mechanismus Chromia). Google uvidí vaši IP adresu a jazyk, ne vaše texty. Samotná kontrola běží ve vašem počítači.

## Co se posílá jen službám, které si nastavíte nebo použijete

- **DeepL**: řetězce, které překládáte (s kontextem), váš vlastní glosář, pokud máte zapnutý glosář v DeepL, a dotaz na zbývající znaky (zobrazují se v aplikaci). Posílá se s vaším API klíčem.
- **Claude (Anthropic), OpenAI nebo jiná služba AI, kterou zvolíte** (např. Gemini, Mistral, OpenRouter): řetězce, které překládáte nebo necháte zkontrolovat, s kontextem, termíny z glosáře, podobnými schválenými překlady a vašimi pokyny pro styl. S vaším API klíčem, nebo přes váš vlastní server.
- **Lokální AI (Ollama)**: totéž, ale na adresu, kterou zadáte (obvykle váš počítač).
- **translate.wordpress.org**: stažení glosářů a překladů, po otevření přehledu WordPress.org také počty řetězců a čekající návrhy, při hledání konzistence hledaný originál, a jen když kliknete, odeslání vašich hotových překladů nebo schválení a odmítnutí návrhů (i s důvodem a komentářem, které napíšete a které jsou veřejné) pod vaším účtem WordPress.org. Přihlašujete se přímo na stránce WordPress.org; Glosa heslo nevidí a drží jen přihlašovací cookie ve vašem počítači.
- **Váš vlastní Glosa server** (režim „Můj server“): požadavky na překlad, váš glosář a paměť překladů, hotové překlady z uložených souborů a log událostí (názvy souborů, počty řetězců, použitý překladač). V tomto režimu se aplikace se serverem synchronizuje sama. Server je váš; projektu Glosa nic nechodí.

## Co zůstává ve vašem počítači

Nastavení, glosáře, paměť překladů, záchranná kopie neuložené práce (`recovery.json`, po uložení nebo zahození se smaže) a soubory, které upravujete, zůstávají v `%APPDATA%\Glosa` (macOS: `~/Library/Application Support/glosa`, Linux: `~/.config/glosa`) a tam, kam je uložíte. API klíče jsou zašifrované přes Windows DPAPI, na macOS klíčem z Klíčenky, na Linuxu klíčem ze systémové klíčenky; když klíčenka není, Glosa je neuloží. Ve Windows a na macOS se používá kontrola pravopisu zabudovaná v systému.
