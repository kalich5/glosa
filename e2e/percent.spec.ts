// A percentage in ordinary text ("50% off") is not a placeholder (Q1, M1): no false error and sent to DeepL whole.
import { expect, test } from '@playwright/test'
import { deeplMock, fixture, launch, openSettings } from './helpers'

test('percentages in text: not reported by the check and DeepL gets the whole word', async () => {
  const deepl = await deeplMock()
  const { app, page } = await launch({ file: fixture('procenta-cs_CZ.po'), env: { GLOSA_DEEPL_URL: deepl.url } })
  try {
    const list = page.getByRole('listbox', { name: 'Řetězce' })
    await page.getByRole('tab', { name: /Upozornění/ }).click()
    // A %s that is really missing is still reported.
    await expect(list.getByRole('option')).toHaveCount(1)
    await expect(list.getByRole('option')).toContainText('Hello %s')
    await page.getByRole('tab', { name: /Vše/ }).click()

    await openSettings(page)
    await page.getByLabel('API klíč DeepL').fill('test-klic:fx')
    await page.getByRole('button', { name: 'Uložit nastavení' }).click()
    await list.getByText('100% free for').click()
    await page.getByRole('button', { name: 'DeepL', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Překlad', exact: true })).toHaveValue('[cs] 100% free for %s')
    const sent = deepl.requests.find((r) => r.path.startsWith('/v2/translate'))
    expect(JSON.parse(sent!.body).text).toEqual(['100% free for <x i="0"/>'])
  } finally {
    await app.close()
    await deepl.close()
  }
})
