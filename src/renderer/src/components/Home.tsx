import { aiName } from '@shared/aiServices'
import { useState } from 'react'
import type { DeeplUsage, MtEngine, ResourceStatus, Settings } from '@shared/types'
import type { RecentFile } from '../recent'
import { Icon } from '../icons'
import { MOD, day, num, strings } from '../util'
import { terms } from './Glossaries'
import { __ } from '@shared/i18n'
import { rich } from '../rich'


function ago(iso: string): string {
  const d = (Date.now() - new Date(iso).getTime()) / 1000
  if (d < 60) return __('just now')
  if (d < 3600) return __('%s min ago', Math.round(d / 60))
  if (d < 86400) return __('%s h ago', Math.round(d / 3600))
  if (d < 2 * 86400) return __('yesterday')
  return day(iso)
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
          <div style={{ flex: '1 1 100%' }}>
            <h1>{__('Your translations')}</h1>
            <div className="sub">{__('Open a file you are working on, or start a new translation from a .pot template.')}</div>
          </div>
          <button className="btn primary lg" onClick={onOpen} title={__('Choose a .pot template – Glosa creates the translation and reuses finished translations')}>
            <Icon name="plus" size={16} />{' '}{__('New translation from a template')}
          </button>
          <button className="btn lg" onClick={onOpen} title={`${MOD}+O`}>
            {__('Open .po / .mo')}
          </button>
          <button className="btn lg" onClick={onOpenWporg} title={__('Download a plugin or theme translation from translate.wordpress.org')}>
            <Icon name="download" size={16} />{' '}{__('From WordPress.org…')}
          </button>
        </div>

        <h2 className="section-label">{__('Recent')}</h2>
        <div className="recent">
          {recent.length === 0 && <div className="muted">{__('You have not opened anything in Glosa yet.')}</div>}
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
                <span style={{ flex: 1, minWidth: 0 }}>
                  <div className="name">{r.fileName}</div>
                  <div className="meta">
                    {r.language || __('language not specified')}{' '}{__('· %1$s · opened %2$s', strings(r.total), ago(r.openedAt))}
                  </div>
                </span>
                <span className="prog">
                  <span>
                    <span>{pct} %</span>
                    <span className={left ? 'warn' : 'ok'}>{left ? __('%s left', num(left)) : __('done')}</span>
                  </span>
                  <span className="bar">
                    <div className="g" style={{ width: `${pct}%` }} />
                    <div className="a" style={{ width: `${fz}%` }} />
                  </span>
                </span>
                <button
                  className="btn icon sm x"
                  aria-label={__('Remove from the list')}
                  title={__('Remove from the list')}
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
            {rich('Drop a <1>.po</1>, <2>.pot</2> or <3>.mo</3> file here', [(c) => <b>{c}</b>, (c) => <b>{c}</b>, (c) => <b>{c}</b>])}
          </span>
        </div>
      </div>

      <aside className="home-aside">
        <h2 className="section-label">{__('Ready to work')}</h2>
        <section className="panel">
          <div className="row">
            <b style={{ flex: 1 }}>{__('WordPress.org glossary')}</b>
            {res?.glossaryCount ? <span className="badge green">{__('Downloaded')}</span> : <span className="badge gray">{__('Missing')}</span>}
          </div>
          <div className="muted">{res?.glossaryCount ? `${terms(res.glossaryCount)} · ${settings?.locale ?? ''}` : __('Download it in the Resources and AI section.')}</div>
          <div className="row">
            <b style={{ flex: 1 }}>{__('Translation memory')}</b>
            <span>{num(tmTotal)}</span>
          </div>
          <div className="muted">{res?.tmSources.length ? res.tmSources.map((s) => s.label).join(', ') : __('Empty – start with the WordPress core.')}</div>
        </section>
        <section className="panel">
          <b>{__('Translators')}</b>
          {engines.some((e) => e.id === 'ollama') && (
            <div className="engine-line">
              <span className={`dot ${en('ollama') ? 'on' : 'off'}`} />
              <span className="t">
                {__('Local AI')}
                <small>{settings?.ollamaModel ? __('%s · free', settings.ollamaModel) : __('not set up')}</small>
              </span>
            </div>
          )}
          <div className="engine-line">
            <span className={`dot ${en('deepl') ? 'on' : 'off'}`} />
            <span className="t">
              DeepL
              <small>{deepl ? __('%s characters left', num(deepl.limit - deepl.count)) : en('deepl') ? __('key saved') : __('no key')}</small>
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
                  ? __('no key')
                  : settings?.claudeSubscription
                    ? __('%s · subscription (Claude Code)', settings.claudeModel)
                    : __('%1$s · this month $%2$s', settings?.claudeModel, monthUsd.toFixed(2).replace('.', ','))}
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
            {__('Manage resources and AI →')}
          </button>
        </section>
      </aside>
    </div>
  )
}
