// Updates (U1–U3): checking for a new version against a mock of GitHub Releases (GLOSA_UPDATE_URL).
import { expect, test } from '@playwright/test'
import { launch, mock, openSettings } from './helpers'

// On Linux, electron-updater asks for latest-linux.yml.
const YML = /^\/latest(-linux)?\.yml/
const feed = (version: string) => mock((path) => (YML.test(path) ? [200, `version: ${version}\npath: Glosa-Setup-${version}.exe\nsha512: x\n`] : undefined))

test('portable version: finds a newer release and offers a download from GitHub', async () => {
  const gh = await feed('99.0.0')
  const { app, page } = await launch({ env: { GLOSA_UPDATE_URL: gh.url, PORTABLE_EXECUTABLE_DIR: 'C:\\Glosa' } })
  try {
    await openSettings(page)
    await page.getByRole('button', { name: 'Zkontrolovat aktualizace' }).click()
    await expect(page.getByText('Je k dispozici verze 99.0.0.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Stáhnout z GitHubu' })).toBeVisible()
  } finally {
    await app.close()
    await gh.close()
  }
})

test('installed version: the same or an older version on GitHub = up to date', async () => {
  const gh = await feed('0.0.1')
  const { app, page } = await launch({ env: { GLOSA_UPDATE_URL: gh.url } })
  try {
    await openSettings(page)
    await page.getByRole('button', { name: 'Zkontrolovat aktualizace' }).click()
    await expect(page.getByText('Máte nejnovější verzi.')).toBeVisible()
  } finally {
    await app.close()
    await gh.close()
  }
})

test('without a release on GitHub shows a clear message', async () => {
  const gh = await mock(() => undefined)
  const { app, page } = await launch({ env: { GLOSA_UPDATE_URL: gh.url, PORTABLE_EXECUTABLE_DIR: 'C:\\Glosa' } })
  try {
    await openSettings(page)
    await page.getByRole('button', { name: 'Zkontrolovat aktualizace' }).click()
    await expect(page.getByText('Na GitHubu zatím není žádné vydání.')).toBeVisible()
  } finally {
    await app.close()
    await gh.close()
  }
})

test('automatic check: asks GitHub by itself when on, never when off', async () => {
  test.setTimeout(60000)
  const gh = await feed('0.0.1')
  const asked = () => gh.requests.filter((r) => YML.test(r.path)).length
  const on = await launch({ env: { GLOSA_UPDATE_URL: gh.url } })
  try {
    // Default state: the first check 8 s after start.
    await expect.poll(asked, { timeout: 15000 }).toBeGreaterThan(0)
  } finally {
    await on.app.close()
  }
  gh.requests.length = 0
  const off = await launch({ env: { GLOSA_UPDATE_URL: gh.url } })
  try {
    await openSettings(off.page)
    const box = off.page.getByRole('checkbox', { name: 'Kontrolovat aktualizace automaticky' })
    await expect(box).toBeChecked()
    await box.uncheck()
    await off.page.getByRole('button', { name: 'Uložit nastavení' }).click()
    await off.page.waitForTimeout(10000)
    expect(asked()).toBe(0)
  } finally {
    await off.app.close()
    await gh.close()
  }
})
