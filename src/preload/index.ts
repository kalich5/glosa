import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { GlosaApi, UpdateState } from '../shared/types'

// A file from the command line arrives before React registers its listener: until then it waits in a queue.
const pendingOpen: string[] = []
let openCb: ((p: string) => void) | null = null
ipcRenderer.on('open-request', (_e, p: string) => (openCb ? openCb(p) : pendingOpen.push(p)))

const api: GlosaApi = {
  openFile: () => ipcRenderer.invoke('open-file'),
  openPath: (p) => ipcRenderer.invoke('open-path', p),
  mergeTemplate: (doc) => ipcRenderer.invoke('merge-template', doc),
  saveFile: (doc, saveAs) => ipcRenderer.invoke('save-file', doc, saveAs),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (s, sec) => ipcRenderer.invoke('save-settings', s, sec),
  resourceStatus: () => ipcRenderer.invoke('resource-status'),
  downloadGlossary: () => ipcRenderer.invoke('download-glossary'),
  downloadPluginGlossary: (slug) => ipcRenderer.invoke('download-plugin-glossary', slug),
  downloadTm: (kind, slug, lang) => ipcRenderer.invoke('download-tm', kind, slug, lang),
  importTmFile: () => ipcRenderer.invoke('import-tm-file'),
  removeTmSource: (id) => ipcRenderer.invoke('remove-tm-source', id),
  glossaryFor: (t, lang, project) => ipcRenderer.invoke('glossary-for', t, lang, project),
  glossaryForAll: (texts, lang, project) => ipcRenderer.invoke('glossary-for-all', texts, lang, project),
  importGlossaryFile: () => ipcRenderer.invoke('import-glossary-file'),
  removeGlossarySource: (id) => ipcRenderer.invoke('remove-glossary-source', id),
  ownGlossary: () => ipcRenderer.invoke('own-glossary'),
  saveOwnGlossary: (terms) => ipcRenderer.invoke('save-own-glossary', terms),
  wporgStatus: () => ipcRenderer.invoke('wporg-status'),
  wporgLogin: () => ipcRenderer.invoke('wporg-login'),
  wporgLogout: () => ipcRenderer.invoke('wporg-logout'),
  wporgOpen: (input, kind, track) => ipcRenderer.invoke('wporg-open', input, kind, track),
  wporgSubmit: (doc, project, approve) => ipcRenderer.invoke('wporg-submit', doc, project, approve),
  wporgCanApprove: (project) => ipcRenderer.invoke('wporg-can-approve', project),
  wporgProjects: (list, kind, page, search) => ipcRenderer.invoke('wporg-projects', list, kind, page, search),
  wporgParts: (path) => ipcRenderer.invoke('wporg-parts', path),
  wporgSuggestions: (path, page) => ipcRenderer.invoke('wporg-suggestions', path, page),
  wporgReview: (path, item, status, feedback) => ipcRenderer.invoke('wporg-review', path, item, status, feedback),
  wporgAudit: (path) => ipcRenderer.invoke('wporg-audit', path),
  wporgConsistency: (text) => ipcRenderer.invoke('wporg-consistency', text),
  wporgHistory: (search) => ipcRenderer.invoke('wporg-history', search),
  wporgHistoryItems: (id) => ipcRenderer.invoke('wporg-history-items', id),
  exportOwnGlossary: () => ipcRenderer.invoke('export-own-glossary'),
  tmFor: (id, ctx, lang) => ipcRenderer.invoke('tm-for', id, ctx, lang),
  translate: (engine, items, n, pf, lang, file, project) => ipcRenderer.invoke('translate', engine, items, n, pf, lang, file, project),
  exportPlan: (doc) => ipcRenderer.invoke('export-plan', doc),
  pickFolder: (p) => ipcRenderer.invoke('pick-folder', p),
  exportFiles: (doc, formats, dir) => ipcRenderer.invoke('export-files', doc, formats, dir),
  deeplUsage: () => ipcRenderer.invoke('deepl-usage'),
  deeplGlossary: (upload) => ipcRenderer.invoke('deepl-glossary', upload),
  ollamaModels: (url) => ipcRenderer.invoke('ollama-models', url),
  serverState: () => ipcRenderer.invoke('server-state'),
  serverStatus: (fresh) => ipcRenderer.invoke('server-status', fresh),
  serverTest: (c) => ipcRenderer.invoke('server-test', c),
  serverSync: () => ipcRenderer.invoke('server-sync'),
  serverLogs: (limit, type) => ipcRenderer.invoke('server-logs', limit, type),
  serverUsage: (month) => ipcRenderer.invoke('server-usage', month),
  serverBackup: () => ipcRenderer.invoke('server-backup'),
  serverRestore: () => ipcRenderer.invoke('server-restore'),
  logMemory: (n, file) => ipcRenderer.invoke('log-memory', n, file),
  serverDevices: () => ipcRenderer.invoke('server-devices'),
  serverRevoke: (id) => ipcRenderer.invoke('server-revoke', id),
  onServerState: (cb) => {
    const h = (_e: unknown, s: Parameters<typeof cb>[0]) => cb(s)
    ipcRenderer.on('server-state', h)
    return () => ipcRenderer.removeListener('server-state', h)
  },
  onOpenRequest: (cb) => {
    openCb = cb
    for (const p of pendingOpen.splice(0)) cb(p)
    return () => {
      if (openCb === cb) openCb = null
    }
  },
  updateState: () => ipcRenderer.invoke('update-state'),
  checkUpdates: () => ipcRenderer.invoke('update-check'),
  installUpdate: () => ipcRenderer.invoke('update-install'),
  onUpdateState: (cb) => {
    const h = (_e: unknown, s: UpdateState) => cb(s)
    ipcRenderer.on('update-state', h)
    return () => ipcRenderer.removeListener('update-state', h)
  },
  getPathForFile: (f) => webUtils.getPathForFile(f),
  recoverySave: (doc) => ipcRenderer.invoke('recovery-save', doc),
  recoveryLoad: () => ipcRenderer.invoke('recovery-load'),
  recoveryClear: () => ipcRenderer.invoke('recovery-clear'),
  setDirty: (d) => ipcRenderer.send('set-dirty', d)
}

contextBridge.exposeInMainWorld('glosa', api)
