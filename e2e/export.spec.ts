// Export (F4): PO, MO, .l10n.php, JSON (Jed) a CSV vedle zdrojového souboru; do MO/PHP/JSON jen hotové řetězce.
import { expect, test } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { mo } from 'gettext-parser'
import { fixture, launch } from './helpers'

test('export do všech formátů', async () => {
  const file = fixture('ukazka-cs_CZ.po')
  const { app, page } = await launch({ file })
  await expect(page.getByRole('listbox', { name: 'Řetězce' })).toBeVisible()

  const dlg = page.getByRole('dialog', { name: 'Export překladu' })
  // Hned po vykreslení seznamu ještě nemusí být zkratky napojené: stisk se zopakuje.
  await expect(async () => {
    await page.keyboard.press('ControlOrMeta+e')
    await expect(dlg).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 10_000 })
  // Výchozí jsou .po, .mo a .l10n.php; přidáme JSON a CSV.
  for (const name of ['JSON (Jed)', 'Tabulka CSV']) await dlg.getByRole('button', { name: new RegExp(name.replace(/[()]/g, '\\$&')) }).click()
  await dlg.getByRole('button', { name: 'Exportovat 5 souborů' }).click()
  await expect(dlg).toBeHidden()

  const out = (ext: string) => join(dirname(file), `ukazka-cs_CZ${ext}`)
  for (const ext of ['.po', '.mo', '.l10n.php', '.json', '.csv']) expect(existsSync(out(ext)), ext).toBe(true)
  // MO: hotový řetězec ano, nejasný („Delete“ je fuzzy) ne.
  const t = mo.parse(readFileSync(out('.mo'))).translations['']
  expect(t['Save Changes'].msgstr).toEqual(['Uložit změny'])
  expect(t['Delete']).toBeUndefined()
  expect(readFileSync(out('.l10n.php'), 'utf8')).toContain('Uložit změny')
  expect(JSON.parse(readFileSync(out('.json'), 'utf8')).locale_data.messages['Save Changes']).toEqual(['Uložit změny'])
  expect(readFileSync(out('.csv'), 'utf8')).toContain('Uložit změny')
  await app.close()
})
