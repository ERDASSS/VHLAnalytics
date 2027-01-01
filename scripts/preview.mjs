import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' }
const port = Number(process.env.PORT ?? 4173)
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const file = path === '/' ? '/index.html' : path
  if (/^\/(?:(?:logos|cards|other-clubs)\/)?[\w-]+\.\w+$/.test(file)) {
    const content = await readFile('dist' + file).catch(() => null)
    if (content) {
      res.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'text/plain', 'Cache-Control':'no-cache' })
      return res.end(content)
    }
  }
  res.writeHead(404).end()
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`))
