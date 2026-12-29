import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { execFileSync } from 'node:child_process'

test('При открытии получаем новый JSON, при сбое показываем резервный снимок',async ({page})=>{
  const data = JSON.parse(await readFile('dist/league.json','utf8'))
  let requests = 0, backups = 0
  const server = createServer(async (req,res)=>{
    const file = req.url.replace(/^\/site\//,'')
    if (file==='league.json') {
      requests++
      if(requests===3) return res.writeHead(503).end()
      if(requests===4) return res.writeHead(200).end('{}')
      data.seasons[0].teams[0].all.points = 110+requests
      res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'public,max-age=3600'})
      return res.end(JSON.stringify(data))
    }
    if(file==='snapshot.js') backups++
    if(!/^(?:logos\/)?[\w-]+\.\w+$/.test(file)) return res.writeHead(404).end()
    const bytes=await readFile('dist/'+file).catch(()=>null)
    if(!bytes) return res.writeHead(404).end()
    const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'}
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'})
    res.end(bytes)
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  try {
    const url=`http://127.0.0.1:${server.address().port}/site/index.html`
    const points=page.locator('tbody .points').first()
    await page.goto(url)
    await expect(points).toHaveText('111')
    await page.goto('about:blank')
    await page.goto(url)
    await expect(points).toHaveText('112')
    expect(backups).toBe(0)
    for (let i=0;i<2;i++) {
      await page.reload()
      await expect(page.locator('#load-status')).toContainText('резервная копия')
      await expect(points).toBeVisible()
    }
    await page.reload()
    await expect(points).toHaveText('115')
    await expect(page.locator('#load-status')).toBeHidden()
    expect(requests).toBe(5)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

test('По расписанию выгружается только JSON',()=>{
  const output=execFileSync(process.execPath,['scripts/deploy.mjs','--aws','--data-only','--dry-run'],{
    env:{...process.env,BUCKET:'yugra-dry-run'}, encoding:'utf8'
  })
  expect(output.trim().split('\n')).toHaveLength(1)
  expect(output).toContain('dist/league.json s3://yugra-dry-run/league.json')
  expect(output).toContain('application/json')
})

test('GitHub OIDC отправляет только файлы сайта, главную страницу последней',()=>{
  const plan=(...flags)=>execFileSync(process.execPath,[
    'scripts/deploy.mjs','--oidc','--verify-public','--dry-run',...flags
  ],{env:{...process.env,BUCKET:'yugra-dry-run'}, encoding:'utf8'}).trim().split(/\r?\n/)
  const prefix='PUT https://storage.yandexcloud.net/yugra-dry-run/'
  expect(plan('--data-only')).toEqual([prefix+'league.json'])
  const full=plan()
  expect(full.at(-1)).toBe(prefix+'index.html')
  expect(full).toContain(prefix+'league.json')
  expect(full).toContain(prefix+'snapshot.js')
  expect(full.some(line=>line.startsWith(prefix+'logos/'))).toBe(true)
  expect(full.every(line=>line.startsWith(prefix))).toBe(true)
  expect(new Set(full).size).toBe(full.length)
})
