import { useEffect, useState } from 'react'
import type { UpdateState } from '@shared/types'
import { api } from '../util'
import { __ } from '@shared/i18n'

export function useUpdateState(): UpdateState | null {
  const [u, setU] = useState<UpdateState | null>(null)
  useEffect(() => {
    api().updateState().then(setU)
    return api().onUpdateState(setU)
  }, [])
  return u
}

export function describeUpdate(u: UpdateState): string {
  switch (u.status) {
    case 'disabled':
      return u.message ?? __('Updates are turned off.')
    case 'idle':
      return __('Not checked yet.')
    case 'checking':
      return __('Looking for a new version…')
    case 'none':
      // The message has no reason, e.g. that there is no release on GitHub yet.
      return u.message ?? __('You have the latest version.')
    case 'available':
      return __('Version %1$s is available.%2$s', u.version, u.portable ? __(' This installation does not update itself – download the new version from GitHub.') : '')
    case 'downloading':
      return __('Downloading version %1$s… %2$s %', u.version, u.percent ?? 0)
    case 'ready':
      return __('Version %s is downloaded. It will be installed after a restart (or the next time the app is closed).', u.version)
    case 'error':
      return __('The check failed: %s', u.message ?? __('unknown error'))
  }
}

/** Restart and installation – with a question if there are unsaved changes. */
export function installNow(dirty: boolean): void {
  if (dirty && !window.confirm(__('You have unsaved changes. Restart without saving?'))) return
  api().installUpdate()
}

export function UpdateSection({ dirty, auto, onAuto }: { dirty: boolean; auto: boolean; onAuto: (v: boolean) => void }) {
  const u = useUpdateState()
  if (!u) return null
  return (
    <div className="settings-section">
      <h3>
        {__('Updates')}{' '}<span className="badge gray">Glosa {u.current}</span>
        {u.portable && <span className="badge gray">{__('updated by hand')}</span>}
      </h3>
      <div className="field">
        <small>{describeUpdate(u)}</small>
        {u.status === 'downloading' && (
          <div className="bar">
            <div className="g" style={{ width: `${u.percent ?? 0}%` }} />
          </div>
        )}
      </div>
      {u.status !== 'disabled' && (
        <>
          <label className="field check">
            <input type="checkbox" checked={auto} onChange={(e) => onAuto(e.target.checked)} />
            <span>{__('Check for updates automatically')}</span>
          </label>
          <small className="muted">{__('Glosa asks GitHub for a new version after start and then every 6 hours. Nothing else is sent. When turned off, it asks only when you click the button.')}</small>
        </>
      )}
      <div className="row">
        {u.status === 'ready' ? (
          <button className="btn primary" onClick={() => installNow(dirty)}>
            {__('Restart and install')}
          </button>
        ) : u.status === 'available' && u.portable ? (
          <a className="btn primary" href={u.url} target="_blank" rel="noreferrer">
            {__('Download from GitHub')}
          </a>
        ) : (
          <button className="btn" disabled={u.status === 'disabled' || u.status === 'checking' || u.status === 'downloading'} onClick={() => api().checkUpdates()}>
            {__('Check for updates')}
          </button>
        )}
      </div>
    </div>
  )
}
