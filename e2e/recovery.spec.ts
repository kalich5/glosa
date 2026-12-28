// Unsaved work survives a crash: it is kept aside and offered at the next start.
import { expect, test } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fixture, launch } from './helpers'

const alive = (pid: number) => {
  try {
    return process.kill(pid, 0)
  } catch {
    return false
  }
}

test('unsaved work is offered after a crash and disappears once saved or discarded', async () => {
  const po = fixture('ukazka-cs_CZ.po')
  let { app, page, userData } = await launch({ file: po })
  const kept = join(userData, 'recovery.json')
  await page.getByRole('textbox', { name: 'Překlad', exact: true }).fill('Vítejte v %s')
  await expect.poll(() => existsSync(kept) && readFileSync(kept, 'utf8'), { timeout: 8000 }).toContain('Vítejte v %s')
  // The process itself, not the wrapper that Playwright started on Windows.
  const pid = await app.evaluate(() => process.pid)
  process.kill(pid, 'SIGKILL')
  await expect.poll(() => alive(pid), { timeout: 8000 }).toBe(false)
  expect(readFileSync(po, 'utf8')).not.toContain('Vítejte')

  // Restored work counts as unsaved and keeps the structure of the file.
  ;({ app, page } = await launch({ userData }))
  await page.getByRole('dialog', { name: 'Obnovit neuloženou práci?' }).getByRole('button', { name: 'Obnovit' }).click()
  await expect(page.locator('.file-title')).toContainText('● ukazka-cs_CZ.po')
  await page.getByRole('button', { name: 'Uložit', exact: true }).click()
  await expect.poll(() => existsSync(kept)).toBe(false)
  const out = readFileSync(po, 'utf8')
  expect(out).toContain('msgstr "Vítejte v %s"')
  expect(out).toContain('#~ msgid "Old string"')
  expect(out).toContain('# Testovací překlad')

  // Closing without saving is the user's decision, nothing is offered next time.
  await page.getByRole('listbox', { name: 'Řetězce' }).getByText('Save Changes').click()
  await page.getByRole('textbox', { name: 'Překlad', exact: true }).fill('Nechci')
  await expect.poll(() => existsSync(kept), { timeout: 8000 }).toBe(true)
  await app.close()
  expect(existsSync(kept)).toBe(false)
  ;({ app, page } = await launch({ userData }))
  await expect(page.getByRole('heading').first()).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await app.close()
})
