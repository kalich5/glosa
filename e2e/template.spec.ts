// New translation from a .pot template (F5, F7): language, Plural-Forms, reuse of 100% matches from WordPress.org, file name.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fixture, launch, wporgMock } from './helpers'

test('a new translation from a template reuses finished translations and is saved as ukazka-cs_CZ.po', async () => {
  const wporg = await wporgMock()
  const pot = fixture('ukazka.pot')
  const { app, page } = await launch({ file: pot, env: { GLOSA_WPORG_URL: wporg.url } })
  try {
    const target = join(dirname(pot), 'ulozeno.po')
    // The "Save as" dialog is replaced: it remembers the suggested name and saves to the test folder.
    await app.evaluate(({ dialog }, target) => {
      dialog.showSaveDialog = (async (_w: unknown, o: Electron.SaveDialogOptions) => {
        ;(globalThis as { suggested?: string }).suggested = o.defaultPath
        return { canceled: false, filePath: target }
      }) as typeof dialog.showSaveDialog
    }, target)

    const dlg = page.getByRole('dialog')
    await expect(dlg).toContainText('3 řetězce · šablona pluginu')
    await expect(dlg.getByRole('textbox')).toHaveValue('ukazka')
    await dlg.getByRole('button', { name: 'Vytvořit a převzít překlady' }).click()
    await expect(dlg).toContainText('Převzato 1 z 3 řetězců')
    await expect(dlg).toContainText('Zbývá přeložit: 2 řetězce.')
    await dlg.getByRole('button', { name: 'Projít ručně' }).click()

    await page.keyboard.press('ControlOrMeta+s')
    await expect.poll(() => app.evaluate(() => (globalThis as { suggested?: string }).suggested)).toMatch(/ukazka-cs_CZ\.po$/)
    await expect.poll(() => readFileSync(target, 'utf8')).toContain('msgstr "Uložit změny"')
    const po = readFileSync(target, 'utf8')
    expect(po).toContain('"Language: cs_CZ\\n"')
    expect(po).toContain('"Plural-Forms: nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;\\n"')
    expect(po).toContain('msgstr[2] ""')
    // The template had "#, fuzzy" in the header; the finished translation must not have it.
    expect(po.split('msgid ""')[0]).not.toContain('fuzzy')
  } finally {
    await app.close()
    await wporg.close()
  }
})
