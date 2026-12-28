// Aktualizace (U1–U3): kontrola nové verze proti napodobenině GitHub Releases (GLOSA_UPDATE_URL).
import { expect, test } from '@playwright/test'
import { launch, mock, openSettings } from './helpers'

const YML = process.platform === 'linux' ? '/latest-linux.yml' : '/latest.yml'
const feed = (version: string) => mock((path) => (path.split('?')[0] === YML ? [200, `version: ${version}\npath: Glosa-Setup-${version}.exe\nsha512: x\n`] : undefined))

test('přenosná verze: najde novější vydání a nabídne stažení z GitHubu', async () => {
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

test('instalační verze: stejná nebo starší verze na GitHubu = nejnovější', async () => {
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

test('bez vydání na GitHubu ukáže srozumitelnou hlášku', async () => {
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

test('automatická kontrola: zapnutá se GitHubu zeptá sama, vypnutá ne', async () => {
  test.setTimeout(60000)
  const gh = await feed('0.0.1')
  const asked = () => gh.requests.filter((r) => r.path.startsWith(YML)).length
  const on = await launch({ env: { GLOSA_UPDATE_URL: gh.url } })
  try {
    // Výchozí stav: první kontrola 8 s po startu.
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
