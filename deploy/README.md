# Glosa server – instalace na vlastní server

Server drží všechno společné: překladače (Claude přes Claude Code s vaším
předplatným a DeepL), glosář a paměť překladů, nastavení stylu a log všech akcí.
Žádný jazykový model na serveru neběží. Server jen předává požadavky, takže
ho Glosa skoro nezatíží.
Aplikace na počítačích si data stahují do místní kopie, takže fungují i offline.

```
 Počítač s Glosou ──HTTPS──► Cloudflare (Access: servisní token)
                                   │  tunel (bez otevřeného portu)
                                   ▼
               server: cloudflared ──► glosa:8787 ──► Claude (předplatné), DeepL
                                          │
                                          └── /data: databáze logů, glosář, paměť
 Doma (volitelně): počítač ──► http://IP-serveru:8788 (jen klíč zařízení)
```

**Zabezpečení ve dvou vrstvách:**

1. **Cloudflare Access** pustí k serveru jen požadavky se servisním tokenem
   (Client ID + Secret). Ostatní zastaví už Cloudflare. Server navíc ověřuje
   podpis od Cloudflare (`Cf-Access-Jwt-Assertion`), takže ho nelze obejít.
2. **Klíč zařízení.** Každý počítač má vlastní klíč. Server ukládá jen jeho
   otisk (hash) a klíč jde kdykoli zneplatnit.

API klíče k překladačům jsou jen v souboru `.env` na serveru. Do aplikace se
nikdy neposílají.

## 1. Příprava

Potřebujete Linux s Dockerem (Docker Compose v2) a doménu spravovanou
v Cloudflare.

```bash
# zdrojový kód Glosy na server (git clone, nebo rozbalený zip)
cd glosa/deploy
cp .env.example .env
```

## 2. Cloudflare tunel

1. V Cloudflare otevřete **Zero Trust → Networks → Tunnels → Create a tunnel**
   a zvolte **Cloudflared**. Pojmenujte ho třeba `glosa`.
2. Z instalačního příkazu zkopírujte **token** (dlouhý řetězec za `--token`).
   Vložte ho do `.env` jako `CLOUDFLARE_TUNNEL_TOKEN`. Nic dalšího neinstalujte;
   cloudflared běží v Dockeru.
3. V nastavení tunelu přidejte **Public hostname**:
   - Subdomain / Domain: např. `glosa.vase-domena.cz`
   - Service: **HTTP**, URL: `glosa:8787`

## 3. Cloudflare Access (servisní token)

1. **Zero Trust → Access → Service Auth → Service Tokens → Create Service
   Token.** Název např. `glosa-aplikace`. Zkopírujte **Client ID** a
   **Client Secret**; Secret se zobrazí jen jednou. Oba se vkládají do
   aplikace, ne na server.
2. **Zero Trust → Access → Applications → Add an application →
   Self-hosted.** Doména `glosa.vase-domena.cz`.
3. Přidejte politiku s akcí **Service Auth**. V části Include zvolte
   **Service Token** a vyberte token z bodu 1.
4. V přehledu aplikace zkopírujte **Application Audience (AUD) Tag** do
   `CF_ACCESS_AUD`. Doménu týmu (`<tym>.cloudflareaccess.com`, v nastavení
   Zero Trust jako „Team domain“) dejte do `CF_ACCESS_TEAM_DOMAIN`.

Bez těchto dvou hodnot server poběží, ale při startu vypíše varování. Chránit
ho pak bude jen klíč zařízení.

## 4. Claude (předplatné) a DeepL

**Claude přes Claude Code.** Obraz serveru obsahuje Claude Code a ten se přihlásí
dlouhodobým tokenem z vašeho předplatného Claude (Pro/Max). Placené API není
potřeba. Token vytvoříte jedním z těchto způsobů:

- **Na svém počítači**, kde máte Claude Code: `claude setup-token`
- **Přímo na serveru** (po sestavení obrazu v kroku 5):
  `docker compose run --rm glosa claude setup-token`

Příkaz vypíše odkaz. Otevřete ho v prohlížeči, přihlaste se účtem
s předplatným a výsledný kód vložte zpět. Vypsaný token (`sk-ant-oat01-…`)
vložte do `.env` jako `CLAUDE_CODE_OAUTH_TOKEN`.

Překlady se pak počítají do limitů vašeho předplatného, stejně jako práce
v Claude Code. V aplikaci se proto u Claude místo ceny ukazuje „Předplatné“.
Když limit vyčerpáte, aplikace to oznámí. Stačí počkat, nebo zatím překládat
přes DeepL.

| Proměnná | Poznámka |
|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | Token z `claude setup-token` (předplatné Claude) |
| `DEEPL_API_KEY` | Free klíč končí na `:fx` a automaticky použije bezplatné API (500 000 znaků měsíčně) |
| `ANTHROPIC_API_KEY` | Volitelné: placené API místo předplatného (použije se jen bez tokenu) |
| `OLLAMA_URL` | Volitelné: lokální AI na jiném počítači s grafickou kartou, např. `http://192.168.1.20:11434` |

## 5. Spuštění

```bash
docker compose up -d --build
docker compose logs -f glosa
# ověření:  „Překladače: Claude Code (předplatné), DeepL“
#           „Glosa server … poslouchá na 0.0.0.0:8787“
```

Po změně `.env` stačí `docker compose up -d`.

## 6. Přidání počítače

```bash
docker compose exec glosa node server.js device add "Notebook"
```

Vypíše klíč `glosa_…`. Zobrazí se jen jednou. V aplikaci otevřete
**Nastavení → Připojení → Můj server** a vyplňte:

- **Adresa serveru:** `https://glosa.vase-domena.cz`
- **Klíč zařízení:** klíč z příkazu výše
- **Cloudflare Access – Client ID / Client Secret:** ze servisního tokenu

Klikněte na **Vyzkoušet spojení** a pak na **Uložit nastavení**. Aplikace
stáhne glosář a paměť ze serveru. Model a úsilí Claude, styl překladu a
další volby se ukládají na server a platí pro všechny počítače.

Další správa zařízení:

```bash
docker compose exec glosa node server.js device list
docker compose exec glosa node server.js device revoke 2
```

Zneplatnit cizí zařízení jde i v aplikaci: **Zdroje a AI → Server → Zařízení**.

## 7. Přímý přístup z domácí sítě (volitelné)

Doma je rychlejší jít na server přímo, bez Cloudflare:

1. V `.env` nastavte `GLOSA_LAN_PORT=8788`.
2. V `docker-compose.yml` odkomentujte `ports` u služby `glosa` a doplňte IP
   adresu serveru v domácí síti, např. `"192.168.1.10:8788:8788"`.
3. Spusťte `docker compose up -d`.
4. V aplikaci vyplňte **Adresu v domácí síti** `http://192.168.1.10:8788`.

Aplikace pak zkusí nejdřív domácí síť (1,5 s). Když neodpoví, jde přes
Cloudflare. Na tomto portu platí jen klíč zařízení, proto ho nezveřejňujte do
internetu.

## Co kde najdete

- **Log a útrata:** v aplikaci **Zdroje a AI → Server**. Měsíční přehled ukazuje i řetězce
  převzaté zdarma z paměti překladů. Překlady
  (překladač, model, počet řetězců, tokeny, cena, doba), uložení, exporty,
  změny nastavení a odmítnuté přihlášení. Logy se drží 365 dní
  (`GLOSA_LOG_DAYS`).
- **Paměť překladů:** při každém uložení se hotové překlady pošlou do zdroje
  „Vlastní: projekt“ a ostatní počítače je dostanou při další synchronizaci
  (každých 10 minut, nebo tlačítkem Synchronizovat).
- **Glosáře:** WordPress.org, glosáře pluginů, vlastní glosář a importované TBX/CSV jsou na
  serveru v `/data/glossaries/` (jeden JSON na glosář) a stahují se do všech
  počítačů. Import a úpravy vlastního glosáře jdou z aplikace na server.
- **Glosář v DeepL:** server ho nahraje do vašeho účtu DeepL klíčem
  z `DEEPL_API_KEY` a používá ho při překladech. Stav je v
  **Zdroje a AI → Vlastní glosář**. Odeslání na WordPress.org běží jen
  v aplikaci (přihlášení je na daném počítači), do logu se jen zapíše.
- **Offline:** bez serveru aplikace dál pracuje s místní kopií glosáře
  a paměti. Uložení, exporty, změny nastavení a vlastního glosáře čekají ve frontě a odejdou,
  jakmile je server dostupný. Překlad přes AI vyžaduje server.

## Údržba

```bash
# aktualizace (po stažení nové verze zdrojového kódu)
docker compose up -d --build

# novější Claude Code (v obrazu je ověřená verze)
docker compose build --build-arg CLAUDE_CODE_VERSION=latest glosa && docker compose up -d

# Jednodušší je záloha z aplikace: Zdroje a AI → Server → Stáhnout zálohu…
# (nastavení, glosáře, paměť; bez klíčů zařízení a logu). Celá data i s logem:
# záloha dat (databáze, glosář, paměť)
docker run --rm -v glosa_glosa-data:/data -v "$PWD":/zaloha busybox \
  tar czf /zaloha/glosa-$(date +%F).tgz -C /data .

# obnovení ze zálohy
docker compose stop glosa
docker run --rm -v glosa_glosa-data:/data -v "$PWD":/zaloha busybox \
  tar xzf /zaloha/glosa-RRRR-MM-DD.tgz -C /data
docker compose start glosa
```
