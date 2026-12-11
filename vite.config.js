import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { networkInterfaces } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const sharedStatePath = resolve(dirname(fileURLToPath(import.meta.url)), 'data/shared-state.json')

function sharedStatePlugin() {
  async function readState() {
    try { return JSON.parse(await readFile(sharedStatePath, 'utf8')) } catch { return null }
  }
  async function writeState(state) {
    await mkdir(dirname(sharedStatePath), { recursive: true })
    await writeFile(sharedStatePath, JSON.stringify(state, null, 2))
  }
  async function readBody(req) {
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 2_000_000) throw new Error('Request body too large')
    }
    return body ? JSON.parse(body) : {}
  }
  function lanOrigins(port) {
    const interfaces = Object.entries(networkInterfaces()).flatMap(([name, entries]) => (entries || []).map((entry) => ({ name, ...entry })))
    const usable = interfaces.filter((entry) => {
      if (entry.family !== 'IPv4' || entry.internal || /^(bridge|utun|awdl|llw|gif|stf)/.test(entry.name)) return false
      const ip = entry.address.split('.').map(Number)
      return ip[0] === 10 || (ip[0] === 172 && ip[1] >= 16 && ip[1] <= 31) || (ip[0] === 192 && ip[1] === 168)
    }).sort((a, b) => (a.name === 'en0' ? -1 : b.name === 'en0' ? 1 : 0))
    return [...new Set(usable.map((entry) => `http://${entry.address}:${port}`))]
  }
  return {
    name: 'little-sums-shared-state',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = new URL(req.url || '/', 'http://localhost').pathname
        if (!pathname.startsWith('/api/')) return next()
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        try {
          if (pathname === '/api/state' && req.method === 'GET') {
            const state = await readState()
            const port = server.httpServer?.address()?.port || 5173
            res.end(JSON.stringify({ state, lanOrigins: lanOrigins(port) }))
            return
          }
          if (pathname === '/api/state' && req.method === 'PUT') {
            const incoming = await readBody(req)
            const existing = await readState() || { settings: incoming.settings, kids: [] }
            const oldKids = new Map((existing.kids || []).map((kid) => [kid.id, kid]))
            const kids = (incoming.kids || []).map((kid) => ({
              id: kid.id,
              name: kid.name,
              results: oldKids.get(kid.id)?.results || kid.results || [],
            }))
            const state = { settings: incoming.settings || existing.settings, kids }
            await writeState(state)
            res.end(JSON.stringify({ ok: true }))
            return
          }
          if (pathname === '/api/backup' && req.method === 'POST') {
            const backup = await readBody(req)
            if (!backup.settings || !Array.isArray(backup.kids) || !backup.kids.length) {
              res.statusCode = 400
              res.end(JSON.stringify({ error: 'Invalid backup data' }))
              return
            }
            await writeState({ settings: backup.settings, kids: backup.kids })
            res.end(JSON.stringify({ ok: true }))
            return
          }
          if (pathname === '/api/results' && req.method === 'POST') {
            const { kidId, result } = await readBody(req)
            const state = await readState()
            const kid = state?.kids?.find((item) => item.id === kidId)
            if (!kid) { res.statusCode = 404; res.end(JSON.stringify({ error: 'Kid not found' })); return }
            kid.results = [result, ...(kid.results || [])].slice(0, 100)
            await writeState(state)
            res.end(JSON.stringify({ ok: true, results: kid.results }))
            return
          }
          if (pathname === '/api/results' && req.method === 'DELETE') {
            const { kidId, recordId } = await readBody(req)
            const state = await readState()
            const kid = state?.kids?.find((item) => item.id === kidId)
            if (kid) {
              kid.results = recordId == null ? [] : (kid.results || []).filter((item) => String(item.id) !== String(recordId))
            }
            if (state) await writeState(state)
            res.end(JSON.stringify({ ok: true }))
            return
          }
          res.statusCode = 404
          res.end(JSON.stringify({ error: 'Not found' }))
        } catch (error) {
          res.statusCode = 400
          res.end(JSON.stringify({ error: error.message }))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [vue(), sharedStatePlugin()],
  server: { host: '0.0.0.0' },
})
