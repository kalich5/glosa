import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ExportFormat, GlossaryTerm, MtEngine, PoDocument, SecretUpdate, ServerConnTest, Settings, TranslateItem, WporgFeedback, WporgList, WporgSuggestion } from '@shared/types'
import { SERVER_SETTING_KEYS } from '@shared/api'
import { mergePot } from '../core/merge'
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
import { clearRecovery, loadRecovery, saveRecovery } from './recovery'
import * as wporg from './wporg'
import { checkUpdates, initUpdater, installUpdate, setAutoCheck, updateState } from './updater'
import { __, _x, setLanguage } from '@shared/i18n'

let win: BrowserWindow | null = null
let dirty = false
const pendingOpen: string[] = []

function fileArg(argv: string[]): string | undefined {
  const a = argv.slice(1).find((x) => /\.(pot?|mo)$/i.test(x))
  // File managers on Linux pass a file:// address, not a path.
  return a?.startsWith('file://') ? fileURLToPath(a) : a
}

/** Opens a file in the window; until the window loads, the file waits. */
function openFile(f: string): void {
  if (win && !win.webContents.isLoading()) win.webContents.send('open-request', f)
  else pendingOpen.push(f)
}

const setMenu = () => Menu.setApplicationMenu(process.platform === 'darwin' ? macMenu() : null)

/** Without a menu, not even Cmd+C, Cmd+V and Cmd+Q work on a Mac. */
function macMenu(): Menu {
  return Menu.buildFromTemplate([
    {
      label: 'Glosa',
      submenu: [
        { label: __('About Glosa'), role: 'about' },
        { type: 'separator' },
        { label: __('Hide Glosa'), role: 'hide' },
        { label: __('Hide Others'), role: 'hideOthers' },
        { type: 'separator' },
        { label: __('Quit Glosa'), role: 'quit' }
      ]
    },
    {
      label: _x('Edit', 'menu'),
      submenu: [
        { label: __('Undo'), role: 'undo' },
        { label: __('Redo'), role: 'redo' },
        { type: 'separator' },
        { label: __('Cut'), role: 'cut' },
        { label: __('Copy'), role: 'copy' },
        { label: __('Paste'), role: 'paste' },
        { label: __('Select All'), role: 'selectAll' }
      ]
    },
    {
      label: __('Window'),
      submenu: [
        { label: __('Minimize'), role: 'minimize' },
        { label: __('Full Screen'), role: 'togglefullscreen' },
        { label: __('Close'), role: 'close' }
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
  setMenu()
  win.on('close', (e) => {
    if (!dirty) return
    const choice = dialog.showMessageBoxSync(win!, {
      type: 'question',
      buttons: [__('Close without saving'), __('Cancel')],
      defaultId: 1,
      cancelId: 1,
      title: __('Unsaved changes'),
      message: __('The translation has unsaved changes. Do you really want to close?')
    })
    if (choice === 0) clearRecovery()
    else e.preventDefault()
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
      if (!items.length) items.push({ label: __('No suggestions'), enabled: false })
      items.push({ label: __('Add “%s” to the dictionary', p.misspelledWord), click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' })
    }
    if (p.isEditable)
      items.push(
        { label: __('Cut'), role: 'cut', enabled: p.editFlags.canCut },
        { label: __('Copy'), role: 'copy', enabled: p.editFlags.canCopy },
        { label: __('Paste'), role: 'paste', enabled: p.editFlags.canPaste },
        { label: __('Select All'), role: 'selectAll' }
      )
    else if (p.selectionText) items.push({ label: __('Copy'), role: 'copy' })
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win! })
  })
  win.webContents.on('did-finish-load', () => {
    for (const p of pendingOpen.splice(0)) win?.webContents.send('open-request', p)
  })
  if (process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else win.loadFile(join(__dirname, '../renderer/index.html'))
}

/**
 * Spell checking in the language from the settings (cs, pt-br → pt-BR, otherwise at least pt).
 * shortcut: the language comes from the settings, not from the file; use the Language header when translating to several languages.
 */
function applySpellLang(): void {
  const ses = win?.webContents.session
  if (!ses) return
  const want = getSettings().locale.toLowerCase()
  const avail = ses.availableSpellCheckerLanguages
  const lang = avail.find((l) => l.toLowerCase() === want) ?? avail.find((l) => l.toLowerCase() === want.split('-')[0])
  ses.setSpellCheckerLanguages(lang ? [lang] : [])
}

/** GlotPress code (cs) from the WP locale in the file header, otherwise the default language from the settings. */
function gpOf(lang?: string): string {
  return findLocale(lang)?.gp ?? getSettings().locale
}

const serverMode = () => getLocalSettings().mode === 'server'

/** Local data: a separate folder with a copy of the server data in server mode, otherwise the app's own data. */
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

/** Finished strings of the file (not fuzzy, all forms filled in) for the translation memory. */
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
  ipcMain.handle('recovery-save', wrap((doc: PoDocument) => saveRecovery(doc)))
  ipcMain.handle('recovery-load', wrap(() => loadRecovery()))
  ipcMain.handle('recovery-clear', wrap(() => clearRecovery()))
  ipcMain.handle(
    'open-file',
    wrap(async () => {
      const r = await dialog.showOpenDialog(win!, {
        title: __('Open translation'),
        filters: [
          { name: __('Translations (PO, POT, MO)'), extensions: ['po', 'pot', 'mo'] },
          { name: __('All files'), extensions: ['*'] }
        ],
        properties: ['openFile']
      })
      if (r.canceled || !r.filePaths[0]) return null
      return loadAny(r.filePaths[0], 3)
    })
  )
  ipcMain.handle(
    'merge-template',
    wrap(async (doc: PoDocument) => {
      const r = await dialog.showOpenDialog(win!, {
        title: __('Select the new template'),
        filters: [
          { name: __('Templates (POT, PO)'), extensions: ['pot', 'po'] },
          { name: __('All files'), extensions: ['*'] }
        ],
        properties: ['openFile']
      })
      if (r.canceled || !r.filePaths[0]) return null
      return { name: basename(r.filePaths[0]), ...mergePot(doc, await loadAny(r.filePaths[0], doc.nplurals)) }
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
      const r = await dialog.showOpenDialog(win!, { title: __('Export folder'), defaultPath, properties: ['openDirectory', 'createDirectory'] })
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
          title: __('Save translation'),
          defaultPath: suggested,
          filters: [{ name: 'Gettext PO', extensions: ['po'] }]
        })
        if (r.canceled || !r.filePath) return null
        target = r.filePath
      }
      doc.headers['Language'] ||= findLocale(getSettings().locale)?.wp ?? getSettings().locale
      await savePo(doc, target!, getSettings().compileMoOnSave)
      // Finished translations go to the memory "Custom: project" (in server mode also to the server).
      try {
        const units = doneUnits(doc)
        const domain = guessDomain(doc)
        const locale = gpOf(doc.headers['Language'])
        if (serverMode()) {
          remote.contribute(domain, locale, units)
          remote.logEvent({ type: 'save', file: basename(target!), items: units.length })
        } else if (units.length) res.contribute(domain, locale, units)
      } catch (e) {
        console.error(__('Saving to the translation memory failed'), e)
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
        // Translator settings belong to the server; only what concerns this computer stays here.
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
      setLanguage(after.uiLang)
      setMenu()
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
        title: __('Import glossary'),
        filters: [
          { name: __('Glossaries (TBX, CSV)'), extensions: ['tbx', 'xml', 'csv', 'tsv', 'txt'] },
          { name: __('All files'), extensions: ['*'] }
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
      // The renderer has already asked about unsaved changes.
      dirty = false
      clearRecovery()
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
  ipcMain.handle('wporg-review', wrap((path: string, item: WporgSuggestion, status: 'current' | 'rejected', feedback?: WporgFeedback) => wporg.wporgReview(path, getSettings().locale, item, status, feedback)))
  ipcMain.handle('wporg-audit', wrap((path: string) => wporg.wporgAudit(path, getSettings().locale)))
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
        title: __('Export custom glossary'),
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
        title: __('Import translations into the memory'),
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
      if (!key) throw new Error(__('The DeepL API key is missing.'))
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

  // ---------- My server ----------
  const needServer = () => {
    if (!serverMode()) throw new Error(__('The app is not in the “My server” mode.'))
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
        title: __('Save server backup'),
        defaultPath: `glosa-zaloha-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: __('Glosa backup'), extensions: ['json'] }]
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
      const r = await dialog.showOpenDialog(win!, { title: __('Restore the server from a backup'), filters: [{ name: __('Glosa backup'), extensions: ['json'] }], properties: ['openFile'] })
      if (r.canceled || !r.filePaths[0]) return null
      let data: unknown
      try {
        data = JSON.parse(await readFile(r.filePaths[0], 'utf8'))
      } catch {
        throw new Error(__('The file is not a Glosa backup (it cannot be read as JSON).'))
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

// Only for tests: a separate data folder (and the single-instance lock).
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
  // Finder on a Mac passes files through this event, even before the window opens.
  app.on('open-file', (e, f) => {
    e.preventDefault()
    openFile(f)
  })
  app.whenReady().then(() => {
    setLanguage(getLocalSettings().uiLang)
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
