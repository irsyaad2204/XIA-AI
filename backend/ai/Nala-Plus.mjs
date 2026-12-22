import { createServer } from 'node:http'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync
} from 'node:fs'
import { join } from 'node:path'
import { createRemoteJWKSet, jwtVerify } from 'jose'

const issuer = 'https://auth.openai.com'
const resource = 'https://api.openai.com/v1'
const direct = 'chatgpt.tokens.use.direct'

const random = () =>
  randomBytes(32).toString('base64url')

const jwks = createRemoteJWKSet(
  new URL(issuer + '/.well-known/jwks.json')
)

// Pertukaran kode OAuth
async function exchange(params) {
  const r = await fetch(
    issuer + '/api/accounts/oauth/token',
    {
      method: 'POST',
      redirect: 'error',
      body: new URLSearchParams({
        ...params,
        resource
      }),
      signal: AbortSignal.timeout(30000)
    }
  )

  if (!r.ok) {
    throw Error('Login ditolak. HTTP ' + r.status)
  }

  const t = await r.json()

  if (
    !t.access_token ||
    t.token_type?.toLowerCase() !== 'bearer' ||
    !(t.expires_in > 0)
  ) {
    throw Error('Token tidak valid')
  }

  return {
    ...t,
    until: Date.now() + t.expires_in * 1000
  }
}

// Membaca jawaban streaming ChatGPT
async function readAnswer(body) {
  let buf = ''
  let text = ''

  for await (
    const chunk of body.pipeThrough(new TextDecoderStream())
  ) {
    const frames = (buf + chunk).split(/\r?\n\r?\n/)
    buf = frames.pop()

    for (const frame of frames) {
      const data = frame
        .split(/\r?\n/)
        .filter(s => s.startsWith('data:'))
        .map(s => s.slice(5).trimStart())
        .join('\n')

      if (!data || data === '[DONE]') continue

      const e = JSON.parse(data)

      if (e.type === 'response.output_text.delta') {
        text += e.delta
      }

      if (e.type === 'response.completed') {
        if (!text) {
          text = (e.response?.output || [])
            .flatMap(m => m.content || [])
            .filter(p => p.type === 'output_text')
            .map(p => p.text)
            .join('\n')
        }

        if (text.trim()) return text

        throw Error('Jawaban kosong')
      }

      if (
        [
          'response.failed',
          'response.incomplete',
          'error'
        ].includes(e.type)
      ) {
        throw Error('Jawaban gagal. Periksa kuota ChatGPT.')
      }
    }
  }

  throw Error('Jawaban terputus')
}

// Login ChatGPT
export async function login(folder) {
  const file = join(folder, 'chatgpt-host.json')

  const saved = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : {
        host: 'urn:uuid:' + randomUUID()
      }

  function save(data) {
    writeFileSync(
      file + '.tmp',
      JSON.stringify(data),
      { mode: 0o600 }
    )

    renameSync(file + '.tmp', file)
  }

  save(saved)

  const state = random()
  const nonce = random()
  const verifier = random()
  const path = '/' + random()

  const server = createServer()

  await new Promise((ok, fail) => {
    server.once('error', fail)
    server.listen(0, '127.0.0.1', ok)
  })

  const host = '127.0.0.1:' + server.address().port
  const base = 'http://' + host
  const redirect_uri = base + '/auth/callback'

  const query = new URLSearchParams({
    client_id: saved.client || 'dynamic_agent_client',
    ext_agent_host_id: saved.host,
    response_type: 'code',
    redirect_uri,
    scope:
      'openid profile email offline_access resource.invoke ' +
      direct,
    resource,
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256')
      .update(verifier)
      .digest('base64url')
  })

  if (!saved.client) {
    query.set('agent_name_hint', 'XIA Agent')
  }

  if (process.argv.includes('--consent')) {
    query.set('prompt', 'consent')
  }

  let used = false
  let timer
  let client_id
  let session
  let model

  try {
    await new Promise((ok, fail) => {
      timer = setTimeout(
        () => fail(Error('Waktu login habis')),
        600000
      )

      server.on('request', async (req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('X-Frame-Options', 'DENY')

        if (req.headers.host !== host || used) {
          return res.writeHead(403).end()
        }

        // Halaman login
        if (req.url === path && req.method === 'GET') {
          res.setHeader(
            'Content-Type',
            'text/html; charset=utf-8'
          )

          return res.end(`
            <!DOCTYPE html>
            <html>
            <head>
              <title>XIA Agent</title>
              <style>
                body {
                  background: #14203a;
                  color: white;
                  font-family: Arial;
                  display: grid;
                  place-items: center;
                  min-height: 100vh;
                  margin: 0;
                }

                .card {
                  background: #202e4a;
                  padding: 40px;
                  border-radius: 24px;
                  text-align: center;
                  max-width: 400px;
                }

                p {
                  color: #aaa;
                  line-height: 1.6;
                }

                button {
                  background: #5548c8;
                  color: white;
                  border: none;
                  border-radius: 30px;
                  padding: 15px 30px;
                  font-weight: bold;
                  cursor: pointer;
                }
              </style>
            </head>
            <body>
              <div class="card">
                <h1>XIA Agent</h1>

                <p>
                  Hubungkan akun ChatGPT untuk menggunakan
                  kuota paket ChatGPT pada tugas GPT.
                </p>

                <form method="post">
                  <button>
                    Continue with ChatGPT
                  </button>
                </form>
              </div>
            </body>
            </html>
          `)
        }

        // Redirect ke OpenAI
        if (req.url === path && req.method === 'POST') {
          res.writeHead(303, {
            Location:
              issuer + '/api/accounts/authorize?' + query
          })

          return res.end()
        }

        // Callback OAuth
        if (
          req.method !== 'GET' ||
          !req.url.startsWith('/auth/callback?')
        ) {
          return res.writeHead(404).end()
        }

        const p = new URL(req.url, base).searchParams

        if (
          p.getAll('state').length !== 1 ||
          p.get('state') !== state
        ) {
          return res.writeHead(403).end('State salah')
        }

        used = true

        try {
          client_id = p.get('client_id') ?? saved.client

          if (
            p.has('error') ||
            !p.get('code') ||
            p.getAll('code').length !== 1 ||
            p.getAll('client_id').length > 1 ||
            !client_id ||
            client_id === 'dynamic_agent_client' ||
            (saved.client && client_id !== saved.client)
          ) {
            throw Error('Login dibatalkan atau registrasi tidak cocok')
          }

          session = await exchange({
            grant_type: 'authorization_code',
            client_id,
            redirect_uri,
            code: p.get('code'),
            code_verifier: verifier
          })

          // Verifikasi identitas akun
          const { payload } = await jwtVerify(
            session.id_token,
            jwks,
            {
              issuer,
              audience: client_id,
              algorithms: ['RS256'],
              requiredClaims: ['exp', 'sub', 'nonce']
            }
          ).catch(() => {
            throw Error('Verifikasi identitas OpenAI gagal')
          })

          if (
            !payload.sub ||
            payload.nonce !== nonce ||
            (payload.azp && payload.azp !== client_id) ||
            (saved.sub && saved.sub !== payload.sub)
          ) {
            throw Error('Akun tidak cocok')
          }

          save({
            host: saved.host,
            client: client_id,
            sub: payload.sub
          })

          // Periksa izin penggunaan paket
          if (!session.scope?.split(/\s+/).includes(direct)) {
            throw Error(
              'Izin paket belum aktif. Ulangi dengan --plus --consent'
            )
          }

          // Mengambil daftar model sesuai akun
          const r = await fetch(resource + '/models', {
            headers: {
              Authorization: 'Bearer ' + session.access_token
            },
            redirect: 'error',
            signal: AbortSignal.timeout(20000)
          })

          if (!r.ok) {
            throw Error('Daftar model gagal. HTTP ' + r.status)
          }

          model = (await r.json()).models.find(
            m => m.visibility === 'list' && m.slug
          )

          if (!model) {
            throw Error('Tidak ada model yang tersedia')
          }

          res.end(
            'ChatGPT tersambung. Buka link Dashboard di PowerShell.'
          )

          ok()
        } catch (err) {
          res.writeHead(400).end(
            'Login gagal. Periksa PowerShell.'
          )

          fail(err)
        }
      })

      console.log('Buka di browser laptop:', base + path)
    })
  } finally {
    clearTimeout(timer)
    server.close()
  }

  const name =
    'ChatGPT · ' + (model.display_name || model.slug)

  console.log('Model aktif:', name)

  // Penghubung antara server XIA Agent dan ChatGPT
  async function transport(url, opts) {
    // Gemini tetap menggunakan API miliknya
    if (
      new URL(url).origin ===
      'https://generativelanguage.googleapis.com'
    ) {
      return fetch(url, opts)
    }

    if (url !== resource + '/responses') {
      throw Error('URL tidak dikenal')
    }

    // Memperbarui token jika hampir kedaluwarsa
    if (Date.now() + 30000 >= session.until) {
      if (!session.refresh_token) {
        return new Response(null, { status: 401 })
      }

      const refresh_token = session.refresh_token

      session.refresh_token = null

      const next = await exchange({
        grant_type: 'refresh_token',
        client_id,
        refresh_token
      })

      if (
        next.scope != null &&
        !next.scope.split(/\s+/).includes(direct)
      ) {
        return new Response(null, { status: 403 })
      }

      session = next
    }

    const { input, instructions } = JSON.parse(opts.body)

    const r = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      signal: opts.signal,
      headers: {
        Authorization: 'Bearer ' + session.access_token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: model.slug,
        store: false,
        stream: true,
        instructions,
        input: [
          {
            role: 'user',
            content: input
          }
        ]
      })
    })

    if (!r.ok) return r

    const text = await readAnswer(r.body)

    return Response.json({
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text
            }
          ]
        }
      ]
    })
  }

  return {
    name,
    transport
  }
}