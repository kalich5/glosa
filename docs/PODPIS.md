# Podepsání instalátoru přes SignPath (U4)

> **Odloženo** (prosinec 2026): Glosu zatím používá jen autor, varování SmartScreen stačí odkliknout. Postup platí pro chvíli, kdy ji bude používat víc lidí.

Bez podpisu Windows SmartScreen u `Glosa-Setup-<verze>.exe` hlásí „neznámý vydavatel“. SignPath Foundation podepisuje open-source projekty zdarma. Tento postup vychází z jejich podmínek a dokumentace (prosinec 2026):

- podmínky: https://signpath.org/terms
- přihláška: https://signpath.org/apply
- napojení na GitHub: https://docs.signpath.io/trusted-build-systems/github

## Co je dobré vědět předem

- **Vydavatel v certifikátu bude „SignPath Foundation“**, ne Michal Janata ani Glosa. Windows u instalátoru ukáže „Ověřený vydavatel: SignPath Foundation“.
- **Každé vydání musí někdo z týmu ručně schválit** na webu SignPath. Workflow do té doby čeká (výchozí limit je 10 minut).
- **Všichni v týmu musí mít dvoufázové ověření (MFA)** na GitHubu i v SignPath.
- **Přihlášku posuzují ručně.** Jak dlouho to trvá, neuvádějí. Mohou ji i odmítnout.

## Splňuje to Glosa?

| Podmínka SignPath | Stav Glosy |
|---|---|
| Licence schválená OSI, bez komerční dvojí licence | ✅ MIT |
| Žádný uzavřený kód | ✅ Electron, React a knihovny jsou open source. Claude Code je jen v Docker obrazu serveru, ne v instalátoru |
| Projekt je udržovaný | ✅ |
| Už vydaný v podobě, která se má podepisovat | ✅ v0.3.0 na GitHub Releases |
| Funkce popsané na stránce ke stažení | ✅ README a vydání na GitHubu |
| Sestavení z kódu ověřitelné na GitHubu (jen GitHub-hosted runnery) | ✅ `build.yml` běží na `windows-latest` |
| Produktový název = název projektu, verze stejná v celém sestavení | ✅ `productName: Glosa`, verze z `package.json` |
| Odinstalace | ✅ NSIS instalátor má odinstalátor |
| Zásady ochrany soukromí | ✅ [PRIVACY.md](../PRIVACY.md), automatickou kontrolu aktualizací jde vypnout |
| Stránka „Code signing policy“ | ⬜ doplnit (viz níže) |

### Soukromí: kontrola aktualizací

SignPath chce, aby software, který posílá data jinam, to popsal v zásadách soukromí, ukázal při instalaci a dovolil to vypnout. Jinak stačí věta, že program nic neposílá, pokud o to uživatel sám nepožádá.

Překlady (DeepL, Claude, OpenAI), WordPress.org i vlastní server Glosa používá jen na pokyn uživatele. To té větě odpovídá. **Kontrola aktualizací ale běží sama** po startu a každých 6 hodin (dotaz na `github.com/kalich5/glosa/releases`). Je potřeba jedno z toho:

Hotovo: v **Nastavení → Aktualizace** je přepínač „Kontrolovat aktualizace automaticky“ (výchozí zapnuto) a [PRIVACY.md](../PRIVACY.md) popisuje, co se kam posílá. Při instalaci to SignPath chce ukázat také; to doplním spolu s napojením podpisu (odkaz v instalátoru NSIS).

## Kroky

### 1. Vy: přihláška

1. Zapněte si MFA na GitHubu (Settings → Password and authentication), pokud ho nemáte.
2. Vyplňte formulář na https://signpath.org/apply. Formulář se načítá až v prohlížeči, takže přesná pole předem neznám. Počítejte s odkazem na repozitář `https://github.com/kalich5/glosa`, licencí MIT, popisem projektu a odkazem na vydání.
3. Po schválení dostanete organizaci v SignPath. V ní:
   - propojte **GitHub jako důvěryhodný build systém** (Trusted Build System → GitHub) a připojte ho k projektu;
   - založte projekt (např. slug `glosa`) a podepisovací politiku (např. `release-signing`);
   - vytvořte API token pro uživatele s oprávněním „submitter“ a uložte ho v GitHubu jako secret **`SIGNPATH_API_TOKEN`** (repozitář → Settings → Secrets and variables → Actions). Token nikam jinam nepatří.
4. Pošlete mi **ID organizace**, **slug projektu** a **slug politiky**. Nejsou tajné.

### 2. Já: stránka „Code signing policy“

Do README (anglicky i česky) a do popisu každého vydání přidám oddíl „Code signing policy“ s těmito body:

- věta „Free code signing provided by SignPath.io, certificate by SignPath Foundation“;
- role v týmu s odkazy na profily: autoři (committers), kdo kontroluje cizí změny (reviewers), kdo schvaluje podpis (approvers). Dnes jste to všechno vy;
- odkaz na zásady soukromí [PRIVACY.md](../PRIVACY.md).

### 3. Já: workflow

Do `build.yml` po sestavení přidám:

```yaml
      - name: Nepodepsaný instalátor pro SignPath
        id: unsigned
        uses: actions/upload-artifact@v7
        with:
          name: Glosa-nepodepsano
          path: |
            dist/Glosa-Setup-*.exe
            dist/Glosa-*-portable.exe
      - name: Podpis (SignPath)
        if: startsWith(github.ref, 'refs/tags/v')
        uses: signpath/github-action-submit-signing-request@v3
        with:
          api-token: '${{ secrets.SIGNPATH_API_TOKEN }}'
          organization-id: '<ID organizace>'
          project-slug: 'glosa'
          signing-policy-slug: 'release-signing'
          github-artifact-id: '${{ steps.unsigned.outputs.artifact-id }}'
          wait-for-completion: true
          output-artifact-directory: dist/signed
```

Podepisovat se bude jen u tagů `v*`, tedy jen vydání. Běžné pushe do `main` čekat na schválení nebudou.

### 4. Na co si dát pozor při napojení

- **`latest.yml` se musí přepočítat.** Automatické aktualizace kontrolují otisk SHA-512 instalátoru z `latest.yml`. Podpis soubor změní, takže by otisk nesouhlasil a aktualizace by selhaly. Po podpisu proto přepočítám `sha512` a `size` v `latest.yml` a smažu `.blockmap` (bez něj se aktualizace stáhne celá, to nevadí). Ověřím to E2E testem aktualizací proti podepsanému souboru.
- **Konfigurace artefaktu:** `upload-artifact` posílá ZIP, takže kořen konfigurace v SignPath musí být `<zip-file>` a v něm dva `.exe` soubory.
- **Program uvnitř instalátoru:** zatím se podepíše jen instalátor a přenosná verze. Jestli SignPath umí podepsat i `Glosa.exe` uvnitř NSIS instalátoru, jejich dokumentace přímo neuvádí. SmartScreen hodnotí stažený instalátor, takže to na varování vliv mít nemá. Ověřím to až v praxi.
- **Kontrola vydavatele při aktualizaci:** electron-updater umí ověřit, že aktualizace je podepsaná stejným vydavatelem. Zapnout to půjde až od verze, která sama je podepsaná (`publisherName: SignPath Foundation`). Do té doby to nechám vypnuté, jinak by se nepodepsaná 0.3.0 nedokázala aktualizovat na podepsanou verzi.
