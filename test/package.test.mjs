import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const read = (path) => readFileSync(new URL(path, root), 'utf8')

test('manifest: bundle, client, exports and files are complete', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.name, '@ek/dsh-zai-usage-plugin')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-conversation'))
  assert.deepEqual(pkg.scripts?.test, 'node --test test/*.test.mjs')
  for (const exp of Object.values(pkg.exports)) {
    const target = exp.replace(/\*\.json$/, 'en.json')
    assert.ok(existsSync(new URL(target, root)), `export target ${target} exists`)
  }
  for (const file of pkg.files) {
    if (file.includes('*')) {
      const [dir, glob] = file.split('/')
      assert.ok(readdirSync(new URL(dir, root)).some(name => name.endsWith(glob.slice(1))), `files glob ${file} matches`)
    } else assert.ok(existsSync(new URL(file, root)), `files entry ${file} exists`)
  }
  assert.deepEqual(readdirSync(new URL('locale', root)).sort(), ['en.json', 'ru.json', 'zh.json'])
})

test('patch: inserts one row whose module name matches the package and config names zai-coding-cn', () => {
  const pkg = JSON.parse(read('package.json'))
  const patch = read('cordis.patch.yml')
  assert.match(patch, new RegExp(`name: '?${pkg.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'?`))
  assert.match(patch, /defaultProvider: zai-coding-cn/)
  assert.match(patch, /apiKeyEnv: ZAI_CODING_CN_API_KEY/)
  assert.match(patch, /apiRoot: https:\/\/open\.bigmodel\.cn/)
})

test('locales: every locale has a title and description naming the credential policy', () => {
  for (const locale of ['en', 'ru', 'zh']) {
    const meta = JSON.parse(read(`locale/${locale}.json`)).meta
    assert.ok(meta.title.length > 0, `${locale} title`)
    assert.ok(meta.description.length > 20, `${locale} description`)
    assert.equal(meta.detail, 'docs/DETAIL.md')
    assert.ok(existsSync(new URL('docs/DETAIL.md', root)))
  }
})

test('sources: both modules parse and carry no secret material', () => {
  for (const file of ['index.js', 'client.js']) {
    const source = read(file)
    assert.ok(!/\bsk-[A-Za-z0-9]{8,}/.test(source), `${file} has no embedded key`)
    assert.ok(!/localStorage|writeFile|appendFile/.test(source), `${file} persists nothing`)
  }
  const host = read('index.js')
  assert.ok(!/console\.(log|error|warn)\([^)]*apiKey/.test(host), 'the key is never logged')
  const client = read('client.js')
  assert.ok(!/Authorization|Bearer/.test(client), 'the client never handles an Authorization header')
  assert.match(client, /credentials: 'include'/, 'the client relies on the DSH session cookie')
})

test('readme documents every config field the host reads', () => {
  const host = read('index.js')
  const readme = read('README.md')
  const fields = [...host.matchAll(/^\s{2}(\w+): (?=[^,]+,\n)/gm)].map(m => m[1])
  for (const field of ['defaultProvider', 'cacheMs', 'timeoutMs', 'fetchSubscription', 'fetchUsage24h']) {
    assert.ok(fields.includes(field), `${field} has a default`)
    assert.ok(readme.includes(`\`${field}\``), `${field} documented`)
  }
  for (const key of ['label', 'apiRoot', 'apiKeyEnv']) assert.ok(readme.includes(`routes.<id>.${key}`), `routes.<id>.${key} documented`)
  assert.match(readme, /zai-coding-cn/)
  assert.match(readme, /0\.2\.2-rc\.5/)
})
