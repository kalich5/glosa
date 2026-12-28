// Interface language: English by default source, switching without losing unsaved work, server replies per request.
import { expect, test } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, startServer, tmp } from './helpers'

test('the language switches at once and keeps unsaved work', async () => {
  const file = join(tmp(), 'plugin-cs_CZ.po')
  writeFileSync(file, 'msgid ""\nmsgstr ""\n"Language: cs_CZ\\n"\n\nmsgid "Save %s"\nmsgstr ""\n')
  const { app, page } = await launch({ file, language: 'en' })
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.getByRole('textbox', { name: 'Translation', exact: true }).fill('Uložit')
  await expect(page.getByText('Placeholders (%s, %d…) do not match the source.')).toBeVisible()
  await expect(page.getByText('1 string', { exact: false }).first()).toBeVisible()

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Interface language').selectOption('cs')
  await page.getByRole('button', { name: 'Save settings' }).click()

  await expect(page.locator('html')).toHaveAttribute('lang', 'cs')
  await expect(page.getByRole('textbox', { name: 'Překlad', exact: true })).toHaveValue('Uložit')
  await expect(page.getByText('Zástupné symboly (%s, %d…) neodpovídají originálu.')).toBeVisible()
  await app.close()
})

test('every language can be switched on and fits the narrow window', async () => {
  test.setTimeout(120_000)
  const file = join(tmp(), 'plugin-cs_CZ.po')
  writeFileSync(file, 'msgid ""\nmsgstr ""\n"Language: cs_CZ\\n"\n"X-Glosa-Wporg: wp-plugins/demo/stable cs\\n"\n\nmsgid "Save %s"\nmsgstr "Uložit %s"\n')
  const { app, page } = await launch({ file, language: 'en' })
  const settings = page.locator('.rail button').last()
  const select = page.locator('select', { has: page.locator('option[value=system]') })
  await settings.click()
  const codes = await select.locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))
  expect(codes.length).toBe(20)
  const seen = new Set<string>()
  for (const code of codes.filter((c) => c !== 'system')) {
    if (seen.size) await settings.click()
    await select.selectOption(code)
    await page.locator('.modal-foot .btn.primary').click()
    await expect(page.locator('html')).toHaveAttribute('lang', code)
    await expect(select).toHaveCount(0)
    seen.add((await page.locator('.rail button').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')))).join())
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${code}.png` })
    // Nothing may push the page wider than the window.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), code).toBe(true)
    // The toolbar stays on one line inside its column.
    expect(
      await page.locator('.topbar').evaluate((bar) => {
        const boxes = [...bar.querySelectorAll(':scope > .btn')].map((b) => b.getBoundingClientRect())
        return boxes.length === 5 && boxes.every((b) => Math.abs(b.top - boxes[0].top) < 4 && b.right <= bar.getBoundingClientRect().right + 1)
      }),
      code
    ).toBe(true)
  }
  expect(seen.size).toBe(codes.length - 1)
  await app.close()
})

test('an installation from before the language choice stays Czech', async () => {
  const userData = tmp()
  writeFileSync(join(userData, 'settings.json'), JSON.stringify({ locale: 'cs' }))
  const { app, page } = await launch({ userData })
  await expect(page.locator('html')).toHaveAttribute('lang', 'cs')
  await app.close()
})

test('the server answers each device in its own language', async () => {
  const server = await startServer({})
  const error = async (language: string) =>
    ((await (await fetch(server.url + '/api/status', { headers: { 'Accept-Language': language } })).json()) as { error: string }).error
  const replies = await Promise.all(['cs-CZ,cs;q=0.9', 'en', 'xx', 'cs', 'de-AT'].map(error))
  expect(replies).toEqual([
    'Neplatný nebo zneplatněný klíč zařízení.',
    'Invalid or revoked device key.',
    'Invalid or revoked device key.',
    'Neplatný nebo zneplatněný klíč zařízení.',
    expect.stringMatching(/Geräte/)
  ])
  await server.stop()
})
