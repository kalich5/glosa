import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ExportFormat, GlossaryTerm, MtEngine, PoDocument, SecretUpdate, ServerConnTest, Settings, TranslateItem, WporgList, WporgSuggestion } from '@shared/types'
import { SERVER_SETTING_KEYS } from '@shared/api'
import { loadAny, savePo, stampHeaders, poText } from '../core/po'
import { guessDomain, toCsv, toJed, toMo, toPhp } from '../core/export'
import { readFile, writeFile } from 'node:fs/promises'
import { findLocale } from '@shared/locales'
import { history, historyItems } from './wporgHistory'
import { getLocalSettings, getSecret, getSettings, saveSettings } from './settings'
import * as res from '../core/resources'
import * as gl from '../core/glossary'
import { setDataDir } from '../core/paths'
import { deeplGlossaryInfo, translate as coreTranslate, type EngineConfig } from '../core/translate'
import { deeplUsage } from '../core/mt/deepl'
import { ollamaModels } from '../core/mt/ollama'
import * as remote from './remote'
import * as wporg from './wporg'
import { checkUpdates, initUpdater, installUpdate, setAutoCheck, updateState } from './updater'

let win: BrowserWindow | null = null
let dirty = false
const pendingOpen: string[] = []

function fileArg(argv: string[]): string | undefined {
  const a = argv.slice(1).find((x) => /\.(pot?|mo)$/i.test(x))
  // Správci souborů na Linuxu předávají adresu file://, ne cestu.
  return a?.startsWith('file://') ? fileURLToPath(a) : a
}

/** Otevře soubor v okně; dokud se okno nenačte, soubor počká. */
function openFile(f: string): void {
  if (win && !win.webContents.isLoading()) win.webContents.send('open-request', f)
  else pendingOpen.push(f)
}

/** Na Macu bez nabídky nefunguje ani Cmd+C, Cmd+V a Cmd+Q. */
function macMenu(): Menu {
  return Menu.buildFromTemplate([
    {
      label: 'Glosa',
      submenu: [
        { label: 'O aplikaci Glosa', role: 'about' },
        { type: 'separator' },
        { label: 'Skrýt Glosu', role: 'hide' },
        { label: 'Skrýt ostatní', role: 'hideOthers' },
        { type: 'separator' },
        { label: 'Ukončit Glosu', role: 'quit' }
      ]
    },
    {
      label: 'Úpravy',
      submenu: [
        { label: 'Zpět', role: 'undo' },
        { label: 'Znovu', role: 'redo' },
        { type: 'separator' },
        { label: 'Vyjmout', role: 'cut' },
        { label: 'Kopírovat', role: 'copy' },
        { label: 'Vložit', role: 'paste' },
        { label: 'Vybrat vše', role: 'selectAll' }
      ]
    },
    {
      label: 'Okno',
      submenu: [
        { label: 'Minimalizovat', role: 'minimize' },
        { label: 'Na celou obrazovku', role: 'togglefullscreen' },
        { label: 'Zavřít', role: 'close' }
      ]
    }
  ])
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Glosa',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#101716' : '#123c3a',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  Menu.setApplicationMenu(process.platform === 'darwin' ? macMenu() : null)
  win.on('close', (e) => {
    if (!dirty) return
    const choice = dialog.showMessageBoxSync(win!, {
      type: 'question',
      buttons: ['Zavřít bez uložení', 'Zrušit'],
      defaultId: 1,
      cancelId: 1,
      title: 'Neuložené změny',
      message: 'Překlad obsahuje neuložené změny. Opravdu zavřít?'
    })
    if (choice !== 0) e.preventDefault()
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  applySpellLang()
  win.webContents.on('context-menu', (_e, p) => {
    const wc = win!.webContents
    const items: Electron.MenuItemConstructorOptions[] = p.dictionarySuggestions.map((s) => ({ label: s, click: () => wc.replaceMisspelling(s) }))
    if (p.misspelledWord) {
      if (!items.length) items.push({ label: 'Žádné návrhy', enabled: false })
      items.push({ label: `Přidat „${p.misspelledWord}“ do slovníku`, click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' })
    }
    if (p.isEditable)
      items.push(
        { label: 'Vyjmout', role: 'cut', enabled: p.editFlags.canCut },
        { label: 'Kopírovat', role: 'copy', enabled: p.editFlags.canCopy },
        { label: 'Vložit', role: 'paste', enabled: p.editFlags.canPaste },
        { label: 'Vybrat vše', role: 'selectAll' }
      )
    else if (p.selectionText) items.push({ label: 'Kopírovat', role: 'copy' })
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win! })
  })
  win.webContents.on('did-finish-load', () => {
    for (const p of pendingOpen.splice(0)) win?.webContents.send('open-request', p)
  })
  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

/**
 * Kontrola pravopisu v jazyce z nastavení (cs, pt-br → pt-BR, jinak aspoň pt).
 * shortcut: jazyk z nastavení, ne ze souboru; při překladu do víc jazyků řídit hlavičkou Language.
 */
function applySpellLang(): void {
  const ses = win?.webContents.session
  if (!ses) return
  const want = getSettings().locale.toLowerCase()
  const avail = ses.availableSpellCheckerLanguages
  const lang = avail.find((l) => l.toLowerCase() === want) ?? avail.find((l) => l.toLowerCase() === want.split('-')[0])
  ses.setSpellCheckerLanguages(lang ? [lang] : [])
}

/** Kód GlotPress (cs) z WP locale v hlavičce souboru, jinak výchozí jazyk z nastavení. */
function gpOf(lang?: string): string {
  return findLocale(lang)?.gp ?? getSettings().locale
}

const serverMode = () => getLocalSettings().mode === 'server'

/** Místní data: v režimu serveru zvláštní složka s kopií dat ze serveru, jinak vlastní data aplikace. */
let syncTimer: NodeJS.Timeout | undefined
function activateMode(): void {
  const server = serverMode()
  setDataDir(server ? join(app.getPath('userData'), 'server-cache') : app.getPath('userData'))
  res.loadGlossary()
  res.loadTm()
  clearInterval(syncTimer)
  remote.activate()
  if (server) {
    const run = () => remote.sync().catch(() => undefined)
    run()
    syncTimer = setInterval(run, 10 * 60000)
  }
}

function engineConfig(): EngineConfig {
  const s = getSettings()
  return { ...s, deeplKey: getSecret('deeplKey'), anthropicKey: getSecret('anthropicKey'), openaiKey: getSecret('openaiKey') }
}

/** Hotové (ne fuzzy, všechny tvary vyplněné) řetězce souboru pro paměť překladů. */
function doneUnits(doc: PoDocument): res.TmUnit[] {
  return doc.entries
    .filter((e) => e.msgid && !e.fuzzy && e.msgstr.length && e.msgstr.every((t) => t))
    .map((e) => ({ s: e.msgid, t: e.msgstr, ...(e.msgctxt ? { c: e.msgctxt } : {}), ...(e.msgid_plural ? { p: e.msgid_plural } : {}) }))
}

function wrap<A extends unknown[], R>(fn: (...a: A) => Promise<R> | R) {
  return async (_e: Electron.IpcMainInvokeEvent, ...a: A): Promise<R> => fn(...a)
}

function registerIpc(): void {
  ipcMain.on('set-dirty', (_e, d: boolean) => {
    dirty = d
  })
  ipcMain.handle(
    'open-file',
    wrap(async () => {
      const r = await dialog.showOpenDialog(win!, {
        title: 'Otevřít překlad',
        filters: [
          { name: 'Překlady (PO, POT, MO)', extensions: ['po', 'pot', 'mo'] },
          { name: 'Všechny soubory', extensions: ['*'] }
        ],
        properties: ['openFile']
      })
      if (r.canceled || !r.filePaths[0]) return null
      return loadAny(r.filePaths[0], 3)
    })
  )
  ipcMain.handle('open-path', wrap((p: string) => loadAny(p, 3)))
  const EXT: Record<ExportFormat, string> = { po: 'po', mo: 'mo', json: 'json', php: 'l10n.php', csv: 'csv' }
  const exportBase = (doc: PoDocument) => `${guessDomain(doc)}-${doc.headers['Language'] || getSettings().locale}`
  const exportDir = (doc: PoDocument) => (doc.path ? join(doc.path, '..') : app.getPath('documents'))

  ipcMain.handle(
    'export-plan',
    wrap(async (doc: PoDocument) => ({ dir: exportDir(doc), base: exportBase(doc) }))
  )

  ipcMain.handle(
    'pick-folder',
    wrap(async (defaultPath?: string) => {
      const r = await dialog.showOpenDialog(win!, { title: 'Složka pro export', defaultPath, properties: ['openDirectory', 'createDirectory'] })
      return r.canceled || !r.filePaths[0] ? null : r.filePaths[0]
    })
  )

  ipcMain.handle(
    'export-files',
    wrap(async (doc: PoDocument, formats: ExportFormat[], dir?: string | null) => {
      const target = dir || exportDir(doc)
      const domain = guessDomain(doc)
      const headers = stampHeaders(doc)
      const d = { ...doc, headers }
      const files: string[] = []
      for (const format of formats) {
        const data =
          format === 'po' ? poText(d, headers) : format === 'mo' ? toMo(d) : format === 'json' ? toJed(d) : format === 'php' ? toPhp(d, domain) : toCsv(d)
        const path = join(target, `${exportBase(doc)}.${EXT[format]}`)
        await writeFile(path, data)
        files.push(path)
      }
      if (serverMode()) remote.logEvent({ type: 'export', file: basename(files[0] ?? doc.fileName), items: doc.entries.length, message: formats.join(', ') })
      return { dir: target, files }
    })
  )

  ipcMain.handle(
    'save-file',
    wrap(async (doc: PoDocument, saveAs: boolean) => {
      let target = doc.path
      const isMo = !!target && /\.mo$/i.test(target)
      if (saveAs || !target || doc.isTemplate || isMo) {
        const lang = doc.headers['Language'] || getSettings().locale
        const dir = doc.path ? join(doc.path, '..') : app.getPath('documents')
        const suggested = doc.isTemplate || isMo || !doc.path ? join(dir, `${guessDomain(doc)}-${lang}.po`) : doc.path
        const r = await dialog.showSaveDialog(win!, {
          title: 'Uložit překlad',
          defaultPath: suggested,
          filters: [{ name: 'Gettext PO', extensions: ['po'] }]
        })
        if (r.canceled || !r.filePath) return null
        target = r.filePath
      }
      doc.headers['Language'] ||= findLocale(getSettings().locale)?.wp ?? getSettings().locale
      await savePo(doc, target!, getSettings().compileMoOnSave)
      // Hotové překlady jdou do paměti „Vlastní: projekt“ (v režimu serveru i na server).
      try {
        const units = doneUnits(doc)
        const domain = guessDomain(doc)
        const locale = gpOf(doc.headers['Language'])
        if (serverMode()) {
          remote.contribute(domain, locale, units)
          remote.logEvent({ type: 'save', file: basename(target!), items: units.length })
        } else if (units.length) res.contribute(domain, locale, units)
      } catch (e) {
        console.error('Uložení do paměti překladů selhalo', e)
      }
      return { path: target! }
    })
  )

  ipcMain.handle('get-settings', wrap(() => getSettings()))
  ipcMain.handle(
    'save-settings',
    wrap(async (patch: Partial<Settings>, sec: SecretUpdate) => {
      const before = getLocalSettings()
      const nextMode = patch.mode ?? before.mode
      const local: Partial<Settings> = { ...patch }
      if (nextMode === 'server' && before.mode === 'server') {
        // Nastavení překladačů patří serveru; tady zůstává jen to, co se týká tohoto počítače.
        for (const k of SERVER_SETTING_KEYS) delete local[k]
        delete local.openaiUrl
      }
      saveSettings(local, sec)
      const after = getLocalSettings()
      const reconnect =
        before.mode !== after.mode ||
        before.serverUrl !== after.serverUrl ||
        before.serverLanUrl !== after.serverLanUrl ||
        sec.deviceKey !== undefined ||
        sec.cfAccessClientId !== undefined ||
        sec.cfAccessClientSecret !== undefined
      if (before.autoUpdate !== after.autoUpdate) setAutoCheck(after.autoUpdate)
      nativeTheme.themeSource = after.theme
      if (reconnect) activateMode()
      else if (after.mode === 'server') await remote.saveServerSettings(patch)
      applySpellLang()
      return getSettings()
    })
  )

  ipcMain.handle('resource-status', wrap(() => res.status()))
  ipcMain.handle(
    'download-glossary',
    wrap(async () => {
      if (serverMode()) await remote.refreshGlossary(getSettings().locale)
      else await res.downloadGlossary(getSettings().locale)
      return res.status()
    })
  )
  ipcMain.handle(
    'download-plugin-glossary',
    wrap(async (slug: string) => {
      const locale = getSettings().locale
      if (serverMode()) await remote.downloadPluginGlossary(slug, locale)
      else await gl.downloadPluginGlossary(slug, locale)
      return res.status()
    })
  )
  ipcMain.handle(
    'import-glossary-file',
    wrap(async () => {
      const r = await dialog.showOpenDialog(win!, {
        title: 'Importovat glosář',
        filters: [
          { name: 'Glosáře (TBX, CSV)', extensions: ['tbx', 'xml', 'csv', 'tsv', 'txt'] },
          { name: 'Všechny soubory', extensions: ['*'] }
        ],
        properties: ['openFile', 'multiSelections']
      })
      const locale = getSettings().locale
      let added = 0
      for (const p of r.filePaths) {
        const { kind, terms } = gl.parseGlossaryFile(basename(p), (await readFile(p, 'utf8')).replace(/^\uFEFF/, ''), locale)
        if (serverMode()) await remote.importGlossary(basename(p), kind, locale, terms)
        else gl.importGlossary(basename(p), kind, locale, terms)
        added += terms.length
      }
      return { status: res.status(), added }
    })
  )
  ipcMain.handle(
    'remove-glossary-source',
    wrap(async (id: string) => {
      if (serverMode()) await remote.removeGlossary(id)
      else gl.removeGlossarySource(id)
      return res.status()
    })
  )
  ipcMain.handle('update-state', wrap(() => updateState()))
  ipcMain.handle('update-check', wrap(() => checkUpdates()))
  ipcMain.handle(
    'update-install',
    wrap(() => {
      // Na neuložené změny se zeptal renderer.
      dirty = false
      return installUpdate()
    })
  )
  ipcMain.handle('wporg-status', wrap(() => wporg.wporgStatus()))
  ipcMain.handle('wporg-login', wrap(() => wporg.wporgLogin(win)))
  ipcMain.handle('wporg-logout', wrap(() => wporg.wporgLogout()))
  ipcMain.handle(
    'wporg-open',
    wrap((input: string, kind: 'plugin' | 'theme' | 'core', track: 'stable' | 'dev') => wporg.wporgOpen(input, kind, track, getSettings().locale))
  )
  ipcMain.handle(
    'wporg-submit',
    wrap(async (doc: PoDocument, project?: { path: string; locale: string }, approve?: boolean) => {
      const r = await wporg.wporgSubmit(doc, project, !!approve)
      if (serverMode()) remote.logEvent({ type: 'wporg', file: (project ?? wporg.projectOf(doc))?.path, items: r.sent, message: r.message })
      return r
    })
  )
  ipcMain.handle('wporg-can-approve', wrap((project: { path: string; locale: string }) => wporg.wporgCanApprove(project)))
  ipcMain.handle(
    'wporg-projects',
    wrap((list: WporgList, kind: 'plugins' | 'themes', page: number, search: string) => wporg.wporgProjects(list, kind === 'themes' ? 'themes' : 'plugins', getSettings().locale, page, search))
  )
  ipcMain.handle('wporg-parts', wrap((path: string) => wporg.wporgParts(path, getSettings().locale)))
  ipcMain.handle('wporg-suggestions', wrap((path: string, page: number) => wporg.wporgSuggestions(path, getSettings().locale, page)))
  ipcMain.handle('wporg-review', wrap((path: string, item: WporgSuggestion, status: 'current' | 'rejected') => wporg.wporgReview(path, getSettings().locale, item, status)))
  ipcMain.handle('wporg-consistency', wrap((text: string) => wporg.wporgConsistency(text, getSettings().locale)))
  ipcMain.handle('wporg-history', wrap((search: string) => history(search)))
  ipcMain.handle('wporg-history-items', wrap((id: number) => historyItems(id)))
  ipcMain.handle('own-glossary', wrap(() => gl.ownTerms(getSettings().locale)))
  ipcMain.handle(
    'save-own-glossary',
    wrap((terms: GlossaryTerm[]) => {
      const locale = getSettings().locale
      if (serverMode()) remote.saveOwnGlossary(locale, terms)
      else gl.setOwnTerms(locale, terms)
      return res.status()
    })
  )
  ipcMain.handle(
    'export-own-glossary',
    wrap(async () => {
      const locale = getSettings().locale
      const r = await dialog.showSaveDialog(win!, {
        title: 'Exportovat vlastní glosář',
        defaultPath: join(app.getPath('documents'), `glosar-${locale}.csv`),
        filters: [{ name: 'CSV', extensions: ['csv'] }]
      })
      if (r.canceled || !r.filePath) return null
      await writeFile(r.filePath, '\uFEFF' + gl.termsToCsv(gl.ownTerms(locale)))
      return r.filePath
    })
  )
  ipcMain.handle(
    'download-tm',
    wrap(async (kind: 'core' | 'plugin' | 'theme', slug?: string, lang?: string) => {
      if (serverMode()) await remote.downloadTm(kind, gpOf(lang), slug)
      else await res.downloadTm(kind, gpOf(lang), slug)
      return res.status()
    })
  )
  ipcMain.handle(
    'import-tm-file',
    wrap(async () => {
      const r = await dialog.showOpenDialog(win!, {
        title: 'Importovat překlady do paměti',
        filters: [{ name: 'Gettext PO', extensions: ['po'] }],
        properties: ['openFile', 'multiSelections']
      })
      for (const p of r.filePaths) {
        if (serverMode()) await remote.uploadTm(basename(p), getSettings().locale, res.toUnits(await readFile(p)))
        else res.importTmFile(p, basename(p), getSettings().locale)
      }
      return res.status()
    })
  )
  ipcMain.handle(
    'remove-tm-source',
    wrap(async (id: string) => {
      if (serverMode()) await remote.removeTm(id)
      else res.removeTmSource(id)
      return res.status()
    })
  )
  ipcMain.handle('glossary-for', wrap((t: string, lang?: string, project?: string) => res.glossaryFor(t, gpOf(lang), project)))
  ipcMain.handle(
    'glossary-for-all',
    wrap((texts: string[], lang?: string, project?: string) => texts.map((t) => res.glossaryFor(t, gpOf(lang), project).filter((g) => g.check !== false)))
  )
  ipcMain.handle('tm-for', wrap((id: string, ctx?: string, lang?: string) => res.tmFor(id, ctx, 6, gpOf(lang))))

  ipcMain.handle(
    'deepl-usage',
    wrap(async () => {
      if (serverMode()) return remote.deeplUsage()
      const key = getSecret('deeplKey')
      if (!key) throw new Error('Chybí API klíč pro DeepL.')
      return deeplUsage(key)
    })
  )
  ipcMain.handle('deepl-glossary', wrap((upload?: boolean) => (serverMode() ? remote.deeplGlossary(!!upload) : deeplGlossaryInfo(engineConfig(), !!upload))))
  ipcMain.handle('ollama-models', wrap((url?: string) => (serverMode() ? remote.ollamaModels() : ollamaModels(url ?? getSettings().ollamaUrl))))

  ipcMain.handle(
    'translate',
    wrap(async (engine: MtEngine, items: TranslateItem[], nplurals: number, pluralForms: string, lang?: string, file?: string, project?: string) =>
      serverMode()
        ? remote.translate(engine, items, nplurals, pluralForms, lang, file, project)
        : coreTranslate(engineConfig(), engine, items, nplurals, pluralForms, lang, project)
    )
  )

  // ---------- Můj server ----------
  const needServer = () => {
    if (!serverMode()) throw new Error('Aplikace není v režimu „Můj server“.')
  }
  ipcMain.handle('server-state', wrap(() => remote.currentState()))
  ipcMain.handle('server-status', wrap((fresh?: boolean) => (needServer(), remote.status(fresh))))
  ipcMain.handle('server-test', wrap((c: ServerConnTest) => remote.test(c)))
  ipcMain.handle('server-sync', wrap(() => (needServer(), remote.sync())))
  ipcMain.handle('server-logs', wrap((limit?: number, type?: string) => (needServer(), remote.logs(limit, type))))
  ipcMain.handle(
    'server-backup',
    wrap(async () => {
      needServer()
      const text = await remote.backup()
      const r = await dialog.showSaveDialog(win!, {
        title: 'Uložit zálohu serveru',
        defaultPath: `glosa-zaloha-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: 'Záloha Glosy', extensions: ['json'] }]
      })
      if (r.canceled || !r.filePath) return null
      await writeFile(r.filePath, text)
      return r.filePath
    })
  )
  ipcMain.handle(
    'server-restore',
    wrap(async () => {
      needServer()
      const r = await dialog.showOpenDialog(win!, { title: 'Obnovit server ze zálohy', filters: [{ name: 'Záloha Glosy', extensions: ['json'] }], properties: ['openFile'] })
      if (r.canceled || !r.filePaths[0]) return null
      let data: unknown
      try {
        data = JSON.parse(await readFile(r.filePaths[0], 'utf8'))
      } catch {
        throw new Error('Soubor není záloha Glosy (nejde přečíst jako JSON).')
      }
      return remote.restoreBackup(data)
    })
  )
  ipcMain.handle('log-memory', (_e, n: number, file: string) => {
    if (serverMode() && Number.isInteger(n) && n > 0) remote.logEvent({ type: 'memory', file: basename(String(file)), items: n })
  })
  ipcMain.handle('server-usage', wrap((month?: string) => (needServer(), remote.usage(month))))
  ipcMain.handle('server-devices', wrap(() => (needServer(), remote.devices())))
  ipcMain.handle('server-revoke', wrap((id: number) => (needServer(), remote.revoke(id))))
  remote.onState((st) => win?.webContents.send('server-state', st))
}

// Jen pro testy: oddělená datová složka (i zámek jedné instance).
if (process.env.GLOSA_USER_DATA) app.setPath('userData', process.env.GLOSA_USER_DATA)
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()
else {
  app.on('second-instance', (_e, argv) => {
    const f = fileArg(argv)
    if (f) openFile(f)
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  // Finder na Macu předává soubory touhle událostí, i před spuštěním okna.
  app.on('open-file', (e, f) => {
    e.preventDefault()
    openFile(f)
  })
  app.whenReady().then(() => {
    nativeTheme.themeSource = getLocalSettings().theme
    registerIpc()
    activateMode()
    const f = fileArg(process.argv)
    if (f) pendingOpen.push(f)
    createWindow()
    initUpdater(win!, getLocalSettings().autoUpdate)
  })
  app.on('window-all-closed', () => app.quit())
}
