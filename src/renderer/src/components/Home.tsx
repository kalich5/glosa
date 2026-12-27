import { aiName } from '@shared/aiServices'
import { useState } from 'react'
import type { DeeplUsage, MtEngine, ResourceStatus, Settings } from '@shared/types'
import type { RecentFile } from '../recent'
import { Icon } from '../icons'

const cz = (n: number) => n.toLocaleString('cs-CZ')

function ago(iso: string): string {
  const d = (Date.now() - new Date(iso).getTime()) / 1000
  if (d < 60) return 'právě teď'
  if (d < 3600) return `před ${Math.round(d / 60)} min`
  if (d < 86400) return `před ${Math.round(d / 3600)} h`
  if (d < 2 * 86400) return 'včera'
  return new Date(iso).toLocaleDateString('cs-CZ')
}

export function Home({
  recent,
  res,
  settings,
  deepl,
  monthUsd,
  engines,
  onOpen,
  onOpenWporg,
  onOpenPath,
  onForget,
  onResources
}: {
  recent: RecentFile[]
  res: ResourceStatus | null
  settings: Settings | null
  deepl: DeeplUsage | null
  monthUsd: number
  engines: { id: MtEngine; label: string; enabled: boolean }[]
  onOpen: () => void
  onOpenWporg: () => void
  onOpenPath: (p: string) => void
  onForget: (p: string) => void
  onResources: () => void
}) {
  const [drag, setDrag] = useState(false)
  const tmTotal = res?.tmSources.reduce((a, s) => a + s.count, 0) ?? 0
  const en = (id: MtEngine) => engines.find((e) => e.id === id)?.enabled

  return (
    <div className="home">
      <div className="home-main">
        <div className="page-head">
          <div style={{ flex: 1 }}>
            <h1>Vaše překlady</h1>
            <div className="sub">Otevřete rozpracovaný soubor, nebo založte nový překlad ze šablony .pot.</div>
          </div>
          <button className="btn primary lg" onClick={onOpen} title="Vyberte šablonu .pot – Glosa založí překlad a převezme hotové překlady">
            <Icon name="plus" size={16} /> Nový překlad ze šablony
          </button>
          <button className="btn lg" onClick={onOpen} title="Ctrl+O">
            Otevřít .po / .mo
          </button>
          <button className="btn lg" onClick={onOpenWporg} title="Stáhnout překlad pluginu nebo motivu z translate.wordpress.org">
            <Icon name="download" size={16} /> Z WordPress.org…
          </button>
        </div>

        <h2 className="section-label">Nedávné</h2>
        <div className="recent">
          {recent.length === 0 && <div className="muted">Zatím jste v Glose nic neotevřeli.</div>}
          {recent.map((r) => {
            const pct = r.total ? Math.round((r.translated / r.total) * 100) : 0
            const fz = r.total ? (r.fuzzy / r.total) * 100 : 0
            const left = r.untranslated + r.fuzzy
            return (
              <div
                key={r.path}
                className="recent-item"
                role="button"
                tabIndex={0}
                onClick={() => onOpenPath(r.path)}
                onKeyDown={(e) => e.key === 'Enter' && onOpenPath(r.path)}
                title={r.path}
              >
                <span className="av">{r.fileName[0]?.toUpperCase()}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <div className="name">{r.fileName}</div>
                  <div className="meta">
                    {r.language || 'jazyk neuveden'} · {cz(r.total)} řetězců · otevřeno {ago(r.openedAt)}
                  </div>
                </span>
                <span className="prog">
                  <span>
                    <span>{pct} %</span>
                    <span className={left ? 'warn' : 'ok'}>{left ? `${cz(left)} zbývá` : 'hotovo'}</span>
                  </span>
                  <span className="bar">
                    <div className="g" style={{ width: `${pct}%` }} />
                    <div className="a" style={{ width: `${fz}%` }} />
                  </span>
                </span>
                <button
                  className="btn icon sm x"
                  aria-label="Odebrat ze seznamu"
                  title="Odebrat ze seznamu"
                  onClick={(e) => {
                    e.stopPropagation()
                    onForget(r.path)
                  }}
                >
                  <Icon name="close" size={14} />
                </button>
              </div>
            )
          })}
        </div>

        <div
          className={`dropzone ${drag ? 'active' : ''}`}
          onDragEnter={() => setDrag(true)}
          onDragLeave={() => setDrag(false)}
          onDrop={() => setDrag(false)}
        >
          <Icon name="upload" />
          <span>
            Přetáhněte sem soubor <b>.po</b>, <b>.pot</b> nebo <b>.mo</b>
          </span>
        </div>
      </div>

      <aside className="home-aside">
        <h2 className="section-label">Připraveno k práci</h2>
        <section className="panel">
          <div className="row">
            <b style={{ flex: 1 }}>Glosář WordPress.org</b>
            {res?.glossaryCount ? <span className="badge green">Staženo</span> : <span className="badge gray">Chybí</span>}
          </div>
          <div className="muted">{res?.glossaryCount ? `${cz(res.glossaryCount)} termínů · ${settings?.locale ?? ''}` : 'Stáhněte ho v sekci Zdroje a AI.'}</div>
          <div className="row">
            <b style={{ flex: 1 }}>Paměť překladů</b>
            <span>{cz(tmTotal)}</span>
          </div>
          <div className="muted">{res?.tmSources.length ? res.tmSources.map((s) => s.label).join(', ') : 'Prázdná – začněte jádrem WordPressu.'}</div>
        </section>
        <section className="panel">
          <b>Překladače</b>
          {engines.some((e) => e.id === 'ollama') && (
            <div className="engine-line">
              <span className={`dot ${en('ollama') ? 'on' : 'off'}`} />
              <span className="t">
                Lokální AI
                <small>{settings?.ollamaModel ? `${settings.ollamaModel} · zdarma` : 'nenastaveno'}</small>
              </span>
            </div>
          )}
          <div className="engine-line">
            <span className={`dot ${en('deepl') ? 'on' : 'off'}`} />
            <span className="t">
              DeepL
              <small>{deepl ? `zbývá ${cz(deepl.limit - deepl.count)} znaků` : en('deepl') ? 'klíč uložen' : 'bez klíče'}</small>
              {deepl && (
                <span className="bar" style={{ height: 4, marginTop: 6 }}>
                  <div className="g" style={{ width: `${Math.min(100, ((deepl.limit - deepl.count) / deepl.limit) * 100)}%` }} />
                </span>
              )}
            </span>
          </div>
          <div className="engine-line">
            <span className={`dot ${en('claude') ? 'on' : 'off'}`} />
            <span className="t">
              Claude
              <small>
                {!en('claude')
                  ? 'bez klíče'
                  : settings?.claudeSubscription
                    ? `${settings.claudeModel} · předplatné (Claude Code)`
                    : `${settings?.claudeModel} · tento měsíc $${monthUsd.toFixed(2).replace('.', ',')}`}
              </small>
            </span>
          </div>
          {en('openai') && (
            <div className="engine-line">
              <span className="dot on" />
              <span className="t">
                {aiName(settings?.openaiUrl)}
                <small>{settings?.openaiModel}</small>
              </span>
            </div>
          )}
          <button className="link" style={{ alignSelf: 'flex-start' }} onClick={onResources}>
            Spravovat zdroje a AI →
          </button>
        </section>
      </aside>
    </div>
  )
}
