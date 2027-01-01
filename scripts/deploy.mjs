import { spawnSync } from 'node:child_process'
import { access, readFile, readdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'

const { BUCKET, S3_ENDPOINT } = process.env
const aws = process.argv.includes('--aws')
const oidc = process.argv.includes('--oidc')
const verifyPublic = process.argv.includes('--verify-public')
const dry = process.argv.includes('--dry-run')
const dataOnly = process.argv.includes('--data-only')
const cards = process.argv.includes('--cards')
const bundled = process.argv.includes('--bundled')
const sourceFile=key=>(bundled && ['club.js','club.css','snapshot.js'].includes(key)?'dist/web/':'dist/')+key
if (!BUCKET || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(BUCKET)) {
  throw Error('Укажите BUCKET — имя отдельного бакета сайта без s3://')
}
const client = aws ? 'aws' : 'yc'
const prefix = aws ? (S3_ENDPOINT ? ['--endpoint-url', S3_ENDPOINT] : []) : ['storage']
// Public reads in the site bucket are limited to PNG for club logos.
const logos = dataOnly ? [] : (await readdir('dist/logos')).filter(name=>/^[a-z0-9-]+\.png$/.test(name))
if (!dataOnly && !logos.length) throw Error('Нет эмблем клубов')
const cardFiles=[]
if(cards){
  const manifest=JSON.parse(await readFile('dist/cards/index.json','utf8'))
  const {updated}=JSON.parse(await readFile('dist/league.json','utf8'))
  if(manifest.updated!==updated)throw Error('Обновите карточки перед публикацией')
  for(const {file} of manifest.cards){
    if(!/^(?:home|away|periods(?:-[123]|-ot)?|(?:stats|poster)(?:-aurora|-pulse)?|(?:league|yugra)-(?:standings|attendance|results|fixtures))\.png$/.test(file))throw Error('Неверное имя карточки')
    cardFiles.push(['cards/'+file,'image/png'])
  }
  cardFiles.push(['cards/index.json','application/json; charset=utf-8'])
}
const skipFile=file=>dataOnly && file!=='league.json' && !file.startsWith('cards/')
const standalone=bundled||dataOnly?[]:[
  ...(await readdir('dist/other-clubs')).filter(name=>/^[a-z0-9-]+\.webp$/.test(name)).map(name=>['other-clubs/'+name,'image/webp']),
  ...(await readdir('dist')).filter(name=>/^faces-\d+\.js$/.test(name)).map(name=>[name,'text/javascript; charset=utf-8']),
  ['russo-latin.woff2','font/woff2'], ['russo-cyrillic.woff2','font/woff2'],
  ['Russo-LICENSE.txt','text/plain; charset=utf-8'], ['arena.png','image/png'],
  ['cards.html','text/html; charset=utf-8']
]
const files = [
  ...logos.map(name=>['logos/'+name, 'image/png']),
  ...standalone,
  ['latin.woff2','font/woff2'], ['cyrillic.woff2','font/woff2'],
  ['Inter-LICENSE.txt','text/plain; charset=utf-8'],
  ['yugra-ornament.svg','image/svg+xml'], ['weave.svg','image/svg+xml'],
  ['style.css','text/css; charset=utf-8'], ['index.js','text/javascript; charset=utf-8'],
  ['snapshot.js','text/javascript; charset=utf-8'],
  ['club.css','text/css; charset=utf-8'], ['club.js','text/javascript; charset=utf-8'],
  ...cardFiles,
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
  const github = await request(url, {
    headers: { Authorization: 'Bearer ' + ACTIONS_ID_TOKEN_REQUEST_TOKEN }
  })
  if (!github.ok) throw Error('GitHub OIDC HTTP ' + github.status)
  const { value } = await github.json()
  if (!value) throw Error('GitHub не вернул токен OIDC')
  const yc = await request('https://auth.yandex.cloud/oauth/token', {
    method: 'POST',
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

// Only retry temporary failures. Never send the IAM token to the public website.
async function request(url, options) {
  const timeout=bundled && new URL(url).pathname.endsWith('/snapshot.js')?90000:30000
  for (let attempt=1; ; attempt++) {
    try {
      const response = await fetch(url, {...options, redirect:'error', signal:AbortSignal.timeout(timeout)})
      if (response.ok) return response
      await response.body?.cancel()
      if (![408,429].includes(response.status) && response.status<500) return response
      if (attempt===3) return response
      console.warn('HTTP',response.status,new URL(url).hostname,'— повтор запроса')
    } catch (error) {
      if (attempt===3) throw error
      console.warn('Сбой соединения с',new URL(url).hostname,'— повтор запроса')
    }
    await delay(1000 * attempt)
  }
}

async function publishSite() {
  // Give IPv4 time to connect before switching to IPv6 on hosted runners.
  setDefaultAutoSelectFamilyAttemptTimeout(3000)
  // Read the complete release before replacing any live objects.
  const release = []
  for (const [key,type] of files) {
    if (skipFile(key)) continue
    const body = await readFile(sourceFile(key))
    if (!body.length) throw Error('Пустой файл ' + key)
    release.push({key,type,body})
  }
  const token = dry ? null : await iamToken()
  for (const {key,type,body} of release) {
    const url = `https://storage.yandexcloud.net/${BUCKET}/${key}`
    console.log('PUT', url)
    if (dry) continue
    const cache = key.startsWith('logos/') ? 'public,max-age=86400' : 'no-cache'
    const response = await request(url, {
      method:'PUT', body,
      headers: { Authorization:'Bearer ' + token, 'Content-Type':type, 'Cache-Control':cache }
    })
    if (!response.ok) throw Error(`${key}: Object Storage HTTP ${response.status}`)
    await response.body?.cancel()
  }
  if (dry || !verifyPublic) return
  for (const {key,body} of release) {
    const path = key === 'index.html' ? '' : key
    const response = await request(`https://${BUCKET}.website.yandexcloud.net/${path}`, {cache:'no-store'})
    if (!response.ok || !body.equals(Buffer.from(await response.arrayBuffer()))) {
      throw Error(`${key}: опубликованный файл не прошёл проверку, HTTP ${response.status}`)
    }
  }
  console.log('Проверено файлов на сайте:', release.length)
}

if (oidc) await publishSite()
// Publish the entry page only after all assets are available.
else for (const [file, type] of files) {
  if (skipFile(file)) continue
  await access(sourceFile(file))
  const cache = file.startsWith('logos/') ? 'public,max-age=86400' : 'no-cache'
  const args = [...prefix, 's3','cp',sourceFile(file), `s3://${BUCKET}/${file}`,
    '--no-follow-symlinks', '--content-type', type, '--cache-control', cache]
  if (dry) {
    console.log(client, ...args)
    continue
  }
  const proc = spawnSync(client, args, {stdio:'inherit', windowsHide:true})
  if (proc.error) throw proc.error
  if (proc.status !== 0) throw Error('Ошибка загрузки ' + file)
}
