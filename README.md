# Glosa

**English** · [Česky](README.cs.md)

A smart `.po` / `.pot` translation editor for Windows, macOS and Linux. Think Poedit, but connected to the glossaries and approved translations on translate.wordpress.org, with machine translation through DeepL, Claude or OpenAI.

The user interface is in English and 18 other languages (Czech, Croatian, Danish, Dutch, Finnish, French, German, Hungarian, Italian, Polish, Portuguese, Romanian, Russian, Slovak, Slovenian, Spanish, Swedish and Ukrainian); it follows the system or **Settings → Appearance → Interface language**. Apart from English and Czech the interface translations were made by AI and have not been reviewed by native speakers yet: corrections are welcome, see [Interface translations](#interface-translations). Files can be translated into 22 languages. The full project specification (goals, requirements with status, architecture, API, testing and roadmap) is in [docs/ZADANI.md](docs/ZADANI.md) (Czech).

**Download:** [latest release](https://github.com/kalich5/glosa/releases/latest): 64-bit only.

- **Windows**: installer `Glosa-Setup-<version>.exe` or the portable version.
- **Linux**: `Glosa-<version>-linux.deb` (Debian, Ubuntu, Mint) or `Glosa-<version>-linux.AppImage` for other distributions (make it executable, then run it). API keys need a running GNOME Keyring or KWallet; without one Glosa refuses to save them. On Ubuntu 24.04 and newer prefer the `.deb`: the system blocks the sandbox for AppImages, so the AppImage runs without it.
- **macOS 13 or newer**: `Glosa-<version>-mac-arm64.dmg` (Apple Silicon, M1 and newer) or `-mac-x64.dmg` (Intel). Open it and drag Glosa to Applications. Glosa is not signed with a paid Apple account, so macOS blocks the first start: try to open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**. macOS may ask again after an update.

## Features

- **Import**: `.po`, `.pot` and compiled `.mo` (Open, drag and drop into the window, or double-click a file).
- **New translation from a `.pot` template**: a wizard asks for the language (Czech by default) and the WordPress.org project.
  - Detects the project from the template header.
  - Downloads the project's community translations and takes over every 100% match.
  - Offers the rest for batch translation.
  - Sets `Language` and `Plural-Forms` and suggests the file name `project-cs_CZ.po` on save.
- **Export** for different systems:
  - `.po`
  - `.mo` (finished strings only)
  - `.l10n.php` (WordPress 6.5+)
  - `.json` (Jed, for JavaScript and blocks)
  - `.csv` (Excel, proofreading)
- **.po/.pot editor**: string list, filters (untranslated, fuzzy, with warnings), search, plural forms (3 for Czech), context, developer comments, your own notes.
  - Saving keeps string order, comments and obsolete entries, so git shows only real changes.
  - Optionally writes a `.mo` file at the same time.
- **Tools** (the menu with three dots in the editor):
  - **Update from a template**: merges a new `.pot` like `msgmerge`. Changed texts keep the old translation marked for review; removed ones stay in the file as obsolete.
  - **Find and replace** with a preview: you tick what really changes, placeholders and tags are left alone.
  - **Czech typography** (Czech files only): quotation marks, ellipsis, non-breaking spaces, a space before %.
  - **Proofread with AI**: Claude, OpenAI or another AI goes through finished translations and proposes corrections with a reason. It never changes anything by itself.
- **Same text once**: when a text repeats in the file, Glosa offers to fill in the other places too.
- **Recovery after a crash**: unsaved work is kept on your computer and offered at the next start.
- **Glossaries**: terms are highlighted in the source text, the side panel shows which glossary each one comes from, and a click inserts it into the translation.
  - **WordPress.org**: the official glossary for your language.
  - **Plugin glossary**: some plugins (e.g. WooCommerce) have their own glossary on translate.wordpress.org. Download it by slug in **Resources & AI**. It applies only to that plugin's files (recognised by the text domain in the header or by the file name) and takes priority over the WordPress.org glossary.
  - **TBX and CSV import**: e.g. Microsoft Terminology (TBX from learn.microsoft.com/globalization/reference/microsoft-terminology) or your own table (tab, semicolon or comma separated; columns source, translation, part of speech, note). TBX terms are hints only; CSV terms are also checked by quality control.
  - **Own glossary**: binding terms that take priority over everything else. Edit it in **Resources & AI → Own glossary**, or quickly from the editor with **+ Term**. Exportable to CSV.
  - **DeepL glossary**: your own glossary is uploaded to your DeepL account (Free included) and DeepL follows it on every translation. It re-uploads itself after changes. Optionally includes WordPress.org terms (**Settings → DeepL**).
- **WordPress.org directly**: **Home → From WordPress.org…** downloads the current translation of a plugin or theme (slug or translate.wordpress.org link), or of WordPress core. Finished strings are sent back as suggestions for approval with the up-arrow button in the editor toolbar. Translation editors (PTE/GTE) of the project can tick **Save as approved** to skip the review; others never see that option.
- **WordPress.org overview** (globe icon): plugins and themes with suggestions waiting for approval, unfinished ones and the most popular ones. Open any part in the editor, or go through the waiting suggestions: Glosa checks placeholders, tags and glossary terms, and translation editors approve or reject them one by one. Filter the most popular projects by how much is left and go straight to **Translate with AI**. **Consistency** shows how the same source text is translated across WordPress.org next to the glossary terms, **Check approved** runs the same quality check over what is already live (read-only), a rejection can carry a reason and a comment for the author, and **History** keeps what was submitted, approved or rejected from this computer and how it was saved.
  - You sign in inside the window on the WordPress.org page itself. Glosa never sees your password; it only keeps the login cookie.
  - WordPress core has four subprojects (front end, admin, network admin, continents & cities). Glosa opens them as one file and, when submitting, sends each subproject only its own strings.
  - Only finished strings are sent (not fuzzy ones). Glosa remembers the project and language in the file header, so you can save the file and submit later.
- **Translation memory**:
  - Sources: approved translations from translate.wordpress.org (WordPress core, any plugin or theme by slug) and your own `.po`/`.mo` files.
  - Kept separately per language.
  - Offers 100% and fuzzy matches with percentages.
- **Machine translation**, cheapest first:
  - **DeepL Free**: free up to 500,000 characters a month.
  - **Claude with a subscription** (Pro/Max) via Claude Code on your own server, without paying for the API.
  - Optional: **Claude API**, **OpenAI** and any service with an OpenAI-compatible API (**Gemini, Mistral, OpenRouter, Groq, DeepSeek, xAI**, LM Studio or your own address) with your own key, **local AI (Ollama)** on a computer with a powerful GPU.
- **Built-in Czech terminology**: decisions of the Czech translation editor plus rules for AI (forms of address, placeholders, number formats). It overrides differing WordPress.org terms; your own glossary and plugin glossaries win over it.
- **Saving mode**: batch translation uses the translation memory first. The match threshold is configurable (e.g. from 90%) and matches below 100% are marked fuzzy. AI only gets what is left.
- **Cost overview**: remaining DeepL characters, Claude cost estimate before a batch, and AI spending in the status bar.
- **Context-aware AI translation**: along with each string the AI gets glossary terms, similar approved translations, context, developer comments and your style rules.
- **Spell checking**: mistakes are underlined; right-click for suggestions and "Add to dictionary". The language follows Settings. On Windows it uses the system spell checker; if nothing is underlined, add the language in Windows (**Settings → Time & language → Language & region**). On Linux the dictionary for your language is downloaded on first use. macOS uses its own spell checker and detects the language itself.
- **Quality checks**: missing or extra `%s`/`%1$s`/`{var}`, HTML tags, leading/trailing spaces, final punctuation and glossary violations.
- **Own memory**: on save, the file's finished translations are added to the source "Own: project" (in server mode they reach your other computers too).
- **My server** (optional): translators (Claude via Claude Code with a subscription, DeepL), glossary, translation memory and log run on your own server in Docker behind a Cloudflare Tunnel. The app keeps a local copy of the data on every computer and works offline too. See [deploy/README.md](deploy/README.md) (Czech).
- **Automatic updates**: the installed version downloads new versions from GitHub Releases in the background and offers **Restart and install** (otherwise it installs on quit). On Linux this applies to the AppImage. The portable version, the `.deb` and macOS only notify you with a download link. Status is in **Settings → Updates**, where the automatic check can be turned off.

## Interface

Light and dark appearance with a labelled menu on the left (icons only in a narrow window):

- **Home**: recent files with translation progress, the "New translation from template" button, and the status of glossary, memory and translators.
- **Editor**:
  - Left: string list with filters (Untranslated, Fuzzy, Warnings) and search.
  - Centre: large source text with highlighted terms and placeholders, the translation field below. Plurals have tabs 1 / 2–4 / 5+.
  - Right: suggestions from memory and AI, and glossary terms.
- **Resources & AI**: glossaries (WordPress.org, own, TBX/CSV import), translation memory, translator status (local AI, DeepL limit, Claude spending) and style instructions.
- **Dialogs**:
  - new translation from template wizard
  - batch translation with translator choice and cost estimate
  - export of several formats at once into a chosen folder

The appearance follows the system; **Settings → Appearance** can force light or dark.

## Keyboard shortcuts

On a Mac use Cmd instead of Ctrl.

| Shortcut | Action |
|---|---|
| Ctrl+O / Ctrl+S / Ctrl+Shift+S | Open / Save / Save as |
| Ctrl+Enter | Confirm (clears "fuzzy") and go to the next unfinished string |
| Ctrl+↑ / Ctrl+↓ | Previous / next string |
| Ctrl+1 … Ctrl+4 | Use a suggestion from the side panel |
| Ctrl+B | Copy source into translation |
| Ctrl+U | Toggle fuzzy |
| Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) | Undo / redo across the whole file: jumps to the changed string; a whole batch translation is one step |
| Ctrl+F / Ctrl+H | Search / Find and replace |
| Ctrl+E | Export |
| Tab (in plurals) | Next form |

## First run

1. **Resources & AI → WordPress.org glossary → Download.**
2. **Resources & AI → WordPress core** (about 12,000 approved translations). Optionally add plugins or themes by slug (e.g. `woocommerce`).
3. **Settings** (gear at the bottom left): enter API keys. They are stored encrypted with Windows DPAPI, on macOS with the Keychain, on Linux with the system keyring (Electron `safeStorage`).
   - **DeepL**: a key ending in `:fx` automatically uses the free API.
   - **Claude**: a key from platform.claude.com. A claude.ai subscription (Pro/Max) does not cover the API, which is paid separately. Instead of a key you can use `ant auth login` (tick "Use system login"). The default model is `claude-opus-5-5` with low effort (fast); both can be changed.
   - **OpenAI, Gemini and other AI**: pick the service, paste its key and type the exact model name. The key is only sent to that service and is deleted when you switch to another one.
   - **Local AI** (optional, only worth it with a powerful GPU): install Ollama from ollama.com, pull a model (`ollama pull …`) and pick it in Settings via "Load models".
   - **Claude with a subscription** (Pro/Max instead of the paid API) works through your own server, where Claude Code calls it; see [deploy/README.md](deploy/README.md).
4. Adjust the **AI translation instructions** (formal/informal address, typography…).

Data (settings, glossary, memory) lives in `%APPDATA%\Glosa` (macOS: `~/Library/Application Support/glosa`, Linux: `~/.config/glosa`). In "My server" mode the local copy of server data is in `%APPDATA%\Glosa\server-cache`.

### With your own server

Instead of steps 1 and 3, install the server following [deploy/README.md](deploy/README.md) and choose **My server** in **Settings → Connection**. Translator keys then stay on the server only. The server icon in the left rail shows the connection (green = available, orange = waiting to send, red = offline). The log, monthly usage (how many strings came from translation memory, DeepL and Claude) and the device list are in **Resources & AI → Server**, together with **backup and restore** of server data (settings, glossaries and translation memory in one file).

## Development and build

Requires Node.js 22 or newer.

```bash
npm install
npm run dev        # run the app with live reload
npm run typecheck  # type check
npm run test:e2e   # build app and server, run the E2E tests (Playwright)
npm run dist       # build the installer dist/Glosa-Setup-<version>.exe
```

`npm run dist` needs nothing else on Windows; on Linux it needs Wine. Linux packages: `npm run dist:linux` (run it on Linux). macOS: `npm run dist:mac` (only on a Mac).

## Architecture

- `src/core/`: logic shared by the app and the server
  - `pofile.ts`: reading and writing PO while preserving order
  - `po.ts`: conversion between the file and the editor document, `.mo` compilation (via `gettext-parser`)
  - `export.ts`: export to MO, JSON (Jed), `.l10n.php` and CSV
  - `resources.ts`: translation memory from translate.wordpress.org, fuzzy search, sync manifest
  - `glossary.ts`: glossaries (WordPress.org, own, TBX and CSV import), term lookup; `mt/deeplGlossary.ts`: DeepL glossary
  - `translate.ts` and `mt/`: DeepL (placeholder protection with XML tags), Claude (Anthropic SDK, structured output, fallback model on refusal), OpenAI, Ollama; `claudecode.ts`: Claude via Claude Code (`claude -p`) with a subscription
- `src/main/`: Electron main process. Files, network and API keys live only here; the window has no direct access.
  - `settings.ts`: settings and encrypted keys
  - `wporg.ts`, `wporgForm.ts`: WordPress.org sign-in, downloading project translations and submitting suggestions (GlotPress import)
  - `updater.ts`: automatic updates (electron-updater, GitHub Releases)
  - `remote.ts`: server connection (home network / Cloudflare Access), local copy sync, offline queue, translation over an NDJSON stream
- `src/server/`: Glosa server (Hono, Node 22, SQLite from `node:sqlite`)
  - `auth.ts`: Cloudflare Access (JWT) and device key verification
  - `db.ts`: devices, event log, usage, settings
  - `app.ts`: API (`/api/status`, `/api/sync/*`, `/api/translate`, `/api/logs`, `/api/usage`, `/api/backup`, `/api/devices`…)
  - `main.ts`: startup and `device add|list|revoke` commands
- `deploy/`: Dockerfile, docker-compose (Glosa with Claude Code + cloudflared), `.env` template and guide
- `src/preload/`: narrow, safe `window.glosa` API for the window
- `src/renderer/`: React user interface
- `src/shared/`: shared types and quality checks

### Interface translations

English is the source language: texts are written in the code as `__('…')`, `_n('…', '…', n)` or `_x('…', 'context')`. The translations are ordinary files `src/shared/i18n/<language>.po`, so you can edit them in Glosa itself.

```bash
npm run i18n             # collect texts from the code into the .po files and compile them to .json
npm run i18n -- --check  # what the type check runs: nothing missing, out of date or with broken placeholders
```

New language: create an empty `src/shared/i18n/<language>.po`, run `npm run i18n`, translate the file, run it again and add the language to `UI_LANGUAGES` in `src/shared/i18n/index.ts`.

### Tests

E2E tests live in `e2e/` (Playwright, Electron). They run the built app with its own temporary data folder and replace external services with mocks on `127.0.0.1`, so nothing goes to the internet. The window is fixed at 1024 × 768, like on GitHub Actions. The test list with descriptions is in the [Czech README](README.cs.md#testy).

On headless Linux run the tests with `xvfb-run npm run test:e2e`; they need an unlocked GNOME Keyring (see the workflow). Test-only variables: `GLOSA_USER_DATA` (app data folder), `GLOSA_DEEPL_URL`, `GLOSA_WPORG_URL`, `GLOSA_UPDATE_URL` (mock addresses; the server reads the same variables from its environment).

Server locally without Docker: `npm run build:server && GLOSA_DATA_DIR=./data GLOSA_LAN_PORT=8788 node out/server/server.js`.

## Build on GitHub

The workflow `.github/workflows/build.yml` runs the type check and all E2E tests on every push to `main`; if they pass, it builds the installer `Glosa-Setup-<version>.exe` and the portable version on Windows. On Linux it runs the same tests, builds the `.deb` and AppImage and starts both; on macOS it does the same with the `.dmg` (**Actions → Artifacts**).

Pushing a tag creates a release automatically. The tag must match the version in `package.json`:

```
git tag v0.3.0 && git push --tags
```

### Automatic updates

- The app looks for updates in the repository GitHub built it from (the workflow fills in `repository` in `package.json`). The release must contain `latest.yml`, `latest-linux.yml` and `.blockmap`; the workflow adds them.
- Apps built outside GitHub (e.g. `npm run dist` at home) do not look for updates.
- New release: bump `version` in `package.json`, commit and push the tag `v<version>`. Installed apps pick it up within a few hours (they check after start and every 6 hours).

## Roadmap

See [docs/ZADANI.md](docs/ZADANI.md), chapter 9 (Czech).

## Privacy

No telemetry. What Glosa sends where (and only when you ask, except the update check you can turn off) is in [PRIVACY.md](PRIVACY.md).

## License

[MIT](LICENSE)
