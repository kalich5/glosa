// AI as a proofreader of finished translations, in the local mode and on the server: it only proposes.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { connectServer, launch, mock, openSettings, startServer, tmp } from './helpers'

const PO =
  'msgid ""\nmsgstr ""\n"Language: cs_CZ\\n"\n"Content-Type: text/plain; charset=UTF-8\\n"\n"Plural-Forms: nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;\\n"\n\n' +
  [['Save', 'Uložyt'], ['Hello %s', 'Ahoj %s'], ['Close', 'Zavřít'], ['Cancel', 'Zrušyt'], ['New', '']].map(([a, b]) => `msgid "${a}"\nmsgstr "${b}"\n`).join('\n')

type Item = { id: number; source: string; translation?: string[] }
const aiMock = () =>
  mock((path, body) => {
    if (path !== '/v1/chat/completions') return undefined
    const items = JSON.parse((JSON.parse(body) as { messages: { content: string }[] }).messages[1].content.replace(/^[^[]*/, '')) as Item[]
    const answer: Record<string, string> = { Save: 'Uložit', 'Hello %s': 'Dobrý den', Close: 'Zavřít', Cancel: 'Zrušit' }
    const translations = items.map((i) => ({ id: i.id, forms: [answer[i.source]], note: 'Překlep' }))
    return [200, { choices: [{ message: { content: JSON.stringify({ translations }) } }], usage: { prompt_tokens: 5, completion_tokens: 5 } }]
  })

async function proofread(page: Page, po: string, requests: { body: string }[]): Promise<void> {
  await page.getByRole('button', { name: 'Editor' }).click()
  await page.getByRole('button', { name: 'Nástroje' }).click()
  await page.getByRole('button', { name: 'Korektura s AI…' }).click()
  const dlg = page.getByRole('dialog', { name: 'Korektura s AI' })
  await dlg.getByRole('button', { name: 'Projít 4 řetězce' }).click()
  // Without the unchanged one and the one that would lose its placeholder.
  await expect(dlg.getByText('Projito 4 z 4, návrhů: 2')).toBeVisible()
  await expect(dlg.getByRole('button', { name: /^Změnit/ })).toBeDisabled()
  await dlg.locator('.change', { hasText: 'Save' }).getByRole('checkbox').check()
  await dlg.getByRole('button', { name: 'Změnit 1 řetězec' }).click()
  await page.keyboard.press('ControlOrMeta+s')
  await expect.poll(() => readFileSync(po, 'utf8')).toContain('msgstr "Uložit"')
  expect(readFileSync(po, 'utf8')).toContain('msgstr "Zrušyt"')

  const sent = JSON.parse(requests[requests.length - 1].body) as { messages: { content: string }[] }
  expect(sent.messages[0].content).toContain('proofreading')
  expect(sent.messages[0].content).toContain('Rules for Czech')
  expect(sent.messages[1].content).toContain('Uložyt')
}

const file = () => {
  const p = join(tmp(), 'demo-cs_CZ.po')
  writeFileSync(p, PO)
  return p
}

test('local mode: AI proposes corrections and the user picks', async () => {
  const ai = await aiMock()
  const po = file()
  const { app, page } = await launch({ file: po })
  try {
    await openSettings(page)
    await page.getByLabel('Služba', { exact: true }).selectOption({ label: 'Jiná (vlastní adresa)' })
    await page.getByLabel('Adresa služby').fill(`${ai.url}/v1`)
    await page.getByLabel(/^API klíč 127/).fill('klic-1')
    await page.getByLabel('Model služby AI').fill('m')
    await page.getByRole('button', { name: 'Uložit nastavení' }).click()
    await proofread(page, po, ai.requests)
  } finally {
    await app.close()
    await ai.close()
  }
})

test('My server mode: the server proofreads', async () => {
  const ai = await aiMock()
  const server = await startServer({ OPENAI_API_KEY: 'klic', OPENAI_BASE_URL: `${ai.url}/v1` })
  const po = file()
  const { app, page } = await launch({ file: po })
  try {
    await connectServer(page, server)
    await proofread(page, po, ai.requests)
  } finally {
    await app.close()
    await server.stop()
    await ai.close()
  }
})
