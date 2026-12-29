import { spawnSync } from 'node:child_process'
import { access, readFile, readdir } from 'node:fs/promises'

const { BUCKET, S3_ENDPOINT } = process.env
const aws = process.argv.includes('--aws')
const oidc = process.argv.includes('--oidc')
const dry = process.argv.includes('--dry-run')
const dataOnly = process.argv.includes('--data-only')
if (!BUCKET || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(BUCKET)) {
  throw Error('Укажите BUCKET — имя отдельного бакета сайта без s3://')
}
const client = aws ? 'aws' : 'yc'
const prefix = aws ? (S3_ENDPOINT ? ['--endpoint-url', S3_ENDPOINT] : []) : ['storage']
const files = [
  ['logos/', 'image/png'],
  ['latin.woff2','font/woff2'], ['cyrillic.woff2','font/woff2'],
  ['Inter-LICENSE.txt','text/plain; charset=utf-8'],
  ['yugra-ornament.svg','image/svg+xml'], ['weave.svg','image/svg+xml'],
  ['style.css','text/css; charset=utf-8'], ['index.js','text/javascript; charset=utf-8'],
  ['club.css','text/css; charset=utf-8'], ['club.js','text/javascript; charset=utf-8'],
  ['snapshot.js','text/javascript; charset=utf-8'],
  ['league.json','application/json; charset=utf-8'],
  ['index.html','text/html; charset=utf-8']
]
// Exchange GitHub's short-lived OIDC token for a Yandex Cloud IAM token.
async function iamToken() {
  const { ACTIONS_ID_TOKEN_REQUEST_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN,
    GITHUB_REPOSITORY, YC_SERVICE_ACCOUNT_ID } = process.env
  if (!ACTIONS_ID_TOKEN_REQUEST_TOKEN || !GITHUB_REPOSITORY || !YC_SERVICE_ACCOUNT_ID) {
    throw Error('Для --oidc нужен GitHub Actions с id-token: write и YC_SERVICE_ACCOUNT_ID')
  }
  const url = new URL(ACTIONS_ID_TOKEN_REQUEST_URL)
  url.searchParams.set('audience', 'https://github.com/' + GITHUB_REPOSITORY)
  const github = await fetch(url, {
    headers: { Authorization: 'Bearer ' + ACTIONS_ID_TOKEN_REQUEST_TOKEN },
    redirect: 'error', signal: AbortSignal.timeout(30000)
  })
  if (!github.ok) throw Error('GitHub OIDC HTTP ' + github.status)
  const { value } = await github.json()
  if (!value) throw Error('GitHub не вернул токен OIDC')
  const yc = await fetch('https://auth.yandex.cloud/oauth/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
      requested_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      audience: YC_SERVICE_ACCOUNT_ID,
      subject_token: value,
      subject_token_type: 'urn:ietf:params:oauth:token-type:id_token'
    })
  })
  if (!yc.ok) throw Error('Yandex Cloud IAM HTTP ' + yc.status)
  const { access_token } = await yc.json()
  if (!access_token) throw Error('Yandex Cloud не вернул IAM-токен')
  return access_token
}

const token = oidc && !dry ? await iamToken() : null
// Publish the entry page only after all assets are available.
for (const [file, type] of files) {
  if (dataOnly && file !== 'league.json') continue
  await access('dist/' + file)
  const cache = file === 'logos/' ? 'public,max-age=86400' : 'no-cache'
  if (oidc) {
    const keys = file === 'logos/'
      ? (await readdir('dist/logos')).filter(name => /^\d+\.png$/.test(name)).map(name => file + name)
      : [file]
    for (const key of keys) {
      const url = `https://storage.yandexcloud.net/${BUCKET}/${key}`
      console.log('PUT', url)
      if (dry) continue
      const response = await fetch(url, {
        method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(60000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': type, 'Cache-Control': cache },
        body: await readFile('dist/' + key)
      })
      if (!response.ok) throw Error(`${key}: Object Storage HTTP ${response.status}`)
      await response.body?.cancel()
    }
    continue
  }
  const args = [...prefix, 's3','cp','dist/' + file, `s3://${BUCKET}/${file}`,
    '--no-follow-symlinks', '--content-type', type, '--cache-control', cache]
  if (file.endsWith('/')) args.push('--recursive')
  if (dry) {
    console.log(client, ...args)
    continue
  }
  const proc = spawnSync(client, args, {stdio:'inherit', windowsHide:true})
  if (proc.error) throw proc.error
  if (proc.status !== 0) throw Error('Ошибка загрузки ' + file)
}
