import { spawnSync } from 'node:child_process'
import { access } from 'node:fs/promises'

const { BUCKET, S3_ENDPOINT } = process.env
const aws = process.argv.includes('--aws')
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
// Publish the entry page only after all assets are available.
for (const [file, type] of files) {
  if (dataOnly && file !== 'league.json') continue
  await access('dist/' + file)
  const args = [...prefix, 's3','cp','dist/' + file, `s3://${BUCKET}/${file}`,
    '--no-follow-symlinks', '--content-type', type, '--cache-control', file === 'logos/' ? 'public,max-age=86400' : 'no-cache']
  if (file.endsWith('/')) args.push('--recursive')
  if (dry) {
    console.log(client, ...args)
    continue
  }
  const proc = spawnSync(client, args, {stdio:'inherit', windowsHide:true})
  if (proc.error) throw proc.error
  if (proc.status !== 0) throw Error('Ошибка загрузки ' + file)
}
