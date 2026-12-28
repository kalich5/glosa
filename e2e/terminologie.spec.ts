// Vestavěná česká terminologie, pravidla pro AI a jiná služba AI (rozhraní OpenAI) v místním režimu i na serveru.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { connectServer, launch, mock, openSettings, startServer, tmp, type App, type Mock, type Server } from './helpers'

const PO = (lang: string) =>
  `msgid ""\nmsgstr ""\n"Language: ${lang}\\n"\n"Content-Type: text/plain; charset=UTF-8\\n"\n"Plural-Forms: nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;\\n"\n\nmsgid "Please enter a prompt"\nmsgstr ""\n`

/** Služba, která neumí schéma odpovědi: první pokus odmítne, na druhý vrátí JSON obalený v Markdownu. */
const aiMock = () =>
  mock((path, body) => {
    if (path !== '/v1/chat/completions') return undefined
    const b = JSON.parse(body) as { response_format?: unknown; messages: { content: string }[] }
    if (b.response_format) return [400, { error: { message: 'response_format json_schema is not supported' } }]
    const id = b.messages[1].content.match(/"id": (\d+)/)?.[1]
    return [200, { choices: [{ message: { content: '```json\n{"translations":[{"id":' + id + ',"forms":["Zadejte zadání"]}]}\n```' } }], usage: { prompt_tokens: 5, completion_tokens: 5 } }]
  })
const glossaryMock = () => mock((path) => (path.includes('/glossary/-export/') ? [200, 'en,cs,pos,description\nprompt,výzva,noun,\nplease,prosím,adverb,\n'] : undefined))

function file(lang: string): string {
  const p = join(tmp(), `x-${lang}.po`)
  writeFileSync(p, PO(lang))
  return p
}

async function run(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('button', { name: 'Editor' }).click()
  await page.getByRole('button', { name: /Přeložit zbývající/ }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('radiogroup', { name: 'Překladač' }).getByText(name).first().click()
  await dlg.getByRole('button', { name: 'Spustit překlad' }).click()
  await dlg.getByRole('button', { name: 'Zkontrolovat výsledky' }).click()
}

async function wporgGlossary(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Zdroje a AI' }).click()
  const row = page.locator('.tm-row', { hasText: 'Glosář WordPress.org' })
  await row.getByRole('button', { name: 'Stáhnout' }).click()
  await expect(row).toContainText('2 termíny')
}

/** Závazné zadání pro AI: rozhodnutí editora překladu, ne odlišný termín z WordPress.org. */
function checkRequest(ai: Mock): void {
  const { messages } = JSON.parse(ai.requests[ai.requests.length - 1].body) as { messages: { content: string }[] }
  expect(messages[0].content).toContain('Pravidla pro češtinu')
  expect(messages[1].content).toContain('prompt → zadání')
  expect(messages[1].content).not.toContain('výzva')
  expect(messages[1].content).not.toContain('prosím')
}

test('místní režim: terminologie, jiná služba AI a její klíč', async () => {
  const [ai, wp] = [await aiMock(), await glossaryMock()]
  const cs = file('cs_CZ')
  const { app, page, userData }: App = await launch({ file: cs, env: { GLOSA_WPORG_URL: wp.url } })
  try {
    await openSettings(page)
    await page.getByLabel('Služba', { exact: true }).selectOption({ label: 'Jiná (vlastní adresa)' })
    await page.getByLabel('Adresa služby').fill(`${ai.url}/v1`)
    await page.getByLabel(/^API klíč 127/).fill('klic-1')
    await page.getByLabel('Model služby AI').fill('muj-model')
    await page.getByRole('button', { name: 'Uložit nastavení' }).click()
    await wporgGlossary(page)
    await expect(page.locator('.tm-row', { hasText: 'Vestavěná terminologie' })).toBeVisible()
    await run(page, /^127\.0\.0\.1/)
    checkRequest(ai)
    await page.keyboard.press('ControlOrMeta+s')
    await expect.poll(() => readFileSync(cs, 'utf8')).toContain('msgstr "Zadejte zadání"')
    // Překlad bez „prosím“ a se „zadání“ kontrola kvality nehlásí.
    await expect(page.getByText(/Glosář: „(please|prompt)“/)).toHaveCount(0)

    // Po změně služby se uložený klíč smaže, nové službě se nepošle.
    const saved = () => JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8')) as { openaiUrl: string; secrets?: Record<string, string> }
    expect(saved().secrets?.openaiKey).toBeTruthy()
    await openSettings(page)
    await page.getByLabel('Služba', { exact: true }).selectOption({ label: 'Mistral' })
    await page.getByRole('button', { name: 'Uložit nastavení' }).click()
    await expect.poll(() => saved().openaiUrl).toBe('https://api.mistral.ai/v1')
    expect(saved().secrets?.openaiKey).toBeUndefined()
  } finally {
    await app.close()
    await ai.close()
    await wp.close()
  }
})

test('režim Můj server: terminologie a jiná služba AI; jiný jazyk česká pravidla nedostane', async () => {
  const [ai, wp] = [await aiMock(), await glossaryMock()]
  let server: Server | undefined
  let app: App | undefined
  try {
    server = await startServer({ OPENAI_API_KEY: 'klic', OPENAI_BASE_URL: `${ai.url}/v1`, GLOSA_WPORG_URL: wp.url })
    app = await launch({ file: file('cs_CZ') })
    await connectServer(app.page, server)
    await wporgGlossary(app.page)
    // Vestavěné termíny zná aplikace i server sám, do synchronizace nepatří.
    const m = await server.api<{ glossaries: { id: string }[] }>('/api/sync/manifest')
    expect(m.glossaries.map((g) => g.id)).toEqual(['wporg-cs'])
    await run(app.page, /^127\.0\.0\.1/)
    checkRequest(ai)
    const userData = app.userData
    await app.app.close()

    app = await launch({ file: file('sk_SK'), userData })
    await run(app.page, /^127\.0\.0\.1/)
    const last = ai.requests[ai.requests.length - 1].body
    expect(last).not.toContain('Pravidla pro češtinu')
    expect(last).not.toContain('zadání →')
    expect(last).not.toContain('prompt →')
  } finally {
    await app?.app.close()
    await server?.stop()
    await ai.close()
    await wp.close()
  }
})
