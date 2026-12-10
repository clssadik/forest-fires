#!/usr/bin/env node
/**
 * Giriş sayfasındaki 3 canvas sahnesini headless Chrome + ffmpeg ile
 * deterministik (kare atlamadan) MP4 + WebP poster olarak kaydeder.
 *
 * Kullanım (Vite dev sunucusu http://localhost:5173 üzerinde çalışırken):
 *   node frontend/scripts/sahneleri-kaydet.mjs [hero|model|iha ...]
 */

import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const CIKTI_DIZIN = resolve(__dirname, '../public/videolar')
const TABAN_URL = process.env.VITE_URL || 'http://localhost:5173'
const CHROME =
  process.env.CHROME_BIN ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const FPS = 30

const SAHNELER = [
  { ad: 'hero', dosya: 'hero-yayilim', w: 960, h: 600, dpr: 2, sure: 18, gecis: 0, crf: 20 },
  // küçük ekranlar için: nokta ızgarası küçültülünce girişim deseni (moiré) oluşmasın diye ayrı çözünürlük
  { ad: 'hero', dosya: 'hero-yayilim-kucuk', w: 640, h: 400, dpr: 1.5, sure: 18, gecis: 0, crf: 20 },
  { ad: 'model', dosya: 'model-vitrin', w: 720, h: 720, dpr: 2, sure: 16, gecis: 0, crf: 18 },
  { ad: 'iha', dosya: 'iha-vitrin', w: 720, h: 540, dpr: 2, sure: 24, gecis: 1, crf: 15 },
]

function chromeBaslat() {
  return new Promise((resolvePromise, reject) => {
    const proc = spawn(
      CHROME,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--remote-debugging-port=0',
        '--window-size=1400,900',
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    )
    let stderr = ''
    const dinle = (chunk) => {
      stderr += chunk.toString()
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/)
      if (m) {
        proc.stderr.off('data', dinle)
        resolvePromise({ proc, wsUrl: m[1] })
      }
    }
    proc.stderr.on('data', dinle)
    proc.on('exit', (code) => reject(new Error(`Chrome erken kapandı (${code}): ${stderr}`)))
  })
}

async function cdpBaglan(browserWsUrl) {
  const port = new URL(browserWsUrl).port
  const listRes = await fetch(`http://127.0.0.1:${port}/json/list`)
  const pages = await listRes.json()
  const page = pages.find((p) => p.type === 'page')
  if (!page) throw new Error('Chrome sayfası bulunamadı')

  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true })
    ws.addEventListener('error', rej, { once: true })
  })

  let nextId = 1
  const bekleyen = new Map()
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && bekleyen.has(msg.id)) {
      const { res, rej } = bekleyen.get(msg.id)
      bekleyen.delete(msg.id)
      if (msg.error) rej(new Error(msg.error.message))
      else res(msg.result)
    }
  })

  const gonder = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = nextId++
      bekleyen.set(id, { res, rej })
      ws.send(JSON.stringify({ id, method, params }))
    })

  const evalJs = async (expression) => {
    const r = await gonder('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (r.exceptionDetails) {
      throw new Error(r.exceptionDetails.text || JSON.stringify(r.exceptionDetails))
    }
    return r.result?.value
  }

  return { ws, gonder, evalJs }
}

async function sahneyiBekle(evalJs) {
  for (let i = 0; i < 120; i++) {
    const hazir = await evalJs('Boolean(window.__sahneKayit)')
    if (hazir) return
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('window.__sahneKayit zaman aşımına uğradı')
}

async function sahneKaydet(cdp, sahne) {
  const { ad, dosya, w, h, dpr, sure, gecis, crf } = sahne
  const url = `${TABAN_URL}/?sahne-kayit=${ad}`
  const mp4Yol = resolve(CIKTI_DIZIN, `${dosya}.mp4`)
  const posterYol = resolve(CIKTI_DIZIN, `${dosya}.webp`)

  await cdp.gonder('Emulation.setDeviceMetricsOverride', {
    width: w,
    height: h,
    deviceScaleFactor: dpr,
    mobile: false,
  })

  // 1) Poster karesi
  await cdp.gonder('Page.navigate', { url })
  await sahneyiBekle(cdp.evalJs)
  const posterDataUrl = await cdp.evalJs(`(() => {
    window.__sahneKayit.poster()
    return window.__sahneKayit.tuval.toDataURL('image/webp', 0.96)
  })()`)
  await writeFile(posterYol, Buffer.from(posterDataUrl.split(',')[1], 'base64'))
  console.log(`✓ Poster kaydedildi: ${dosya}.webp`)

  // 2) Temiz başlangıçtan kare kare MP4 kaydı
  await cdp.gonder('Page.navigate', { url: 'about:blank' })
  await cdp.gonder('Page.navigate', { url })
  await sahneyiBekle(cdp.evalJs)

  const toplamKare = Math.round((sure + gecis) * FPS)
  const ffmpegArgs = [
    '-y',
    '-f', 'image2pipe',
    '-vcodec', 'png',
    '-r', String(FPS),
    '-i', '-',
  ]

  if (gecis > 0) {
    const f =
      `[0:v]split[main][tail];` +
      `[tail]trim=start=${sure}:end=${sure + gecis},setpts=PTS-STARTPTS[fade_in];` +
      `[main]trim=start=0:end=${sure},setpts=PTS-STARTPTS[base];` +
      `[base]split[b_head][b_rest];` +
      `[b_head]trim=start=0:end=${gecis},setpts=PTS-STARTPTS[h0];` +
      `[b_rest]trim=start=${gecis}:end=${sure},setpts=PTS-STARTPTS[rest];` +
      `[fade_in][h0]xfade=transition=fade:duration=${gecis}:offset=0[blended];` +
      `[blended][rest]concat=n=2:v=1:a=0,scale=out_color_matrix=bt709:out_range=tv[v]`
    ffmpegArgs.push('-filter_complex', f, '-map', '[v]')
  } else {
    ffmpegArgs.push('-vf', 'scale=out_color_matrix=bt709:out_range=tv')
  }

  ffmpegArgs.push(
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-profile:v', 'high',
    '-crf', String(crf),
    '-preset', 'veryslow',
    '-x264-params', 'aq-mode=3:aq-strength=0.9:deblock=-1,-1',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'bt709',
    '-color_range', 'tv',
    '-movflags', '+faststart',
    '-an',
    mp4Yol,
  )

  const ff = spawn('ffmpeg', ffmpegArgs, { stdio: ['pipe', 'ignore', 'pipe'] })
  let ffErr = ''
  ff.stderr.on('data', (c) => {
    ffErr += c.toString()
  })
  const ffBitti = new Promise((res, rej) => {
    ff.on('exit', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg hata (${code}): ${ffErr}`))))
  })

  const dt = 1 / FPS
  for (let i = 0; i < toplamKare; i++) {
    const dataUrl = await cdp.evalJs(`(() => {
      window.__sahneKayit.adim(${dt})
      return window.__sahneKayit.tuval.toDataURL('image/png')
    })()`)
    const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
    if (!ff.stdin.write(buf)) {
      await new Promise((r) => ff.stdin.once('drain', r))
    }
    if ((i + 1) % 60 === 0 || i + 1 === toplamKare) {
      process.stdout.write(`\r  ${dosya}: ${i + 1}/${toplamKare} kare`)
    }
  }
  process.stdout.write('\n')
  ff.stdin.end()
  await ffBitti
  console.log(`✓ Video kaydedildi: ${dosya}.mp4`)
}

async function main() {
  await mkdir(CIKTI_DIZIN, { recursive: true })
  const { proc, wsUrl } = await chromeBaslat()
  try {
    const cdp = await cdpBaglan(wsUrl)
    await cdp.gonder('Page.enable')
    const secim = process.argv.slice(2)
    const sahneler = secim.length ? SAHNELER.filter((s) => secim.includes(s.ad)) : SAHNELER
    if (!sahneler.length) throw new Error(`Bilinmeyen sahne: ${secim.join(', ')}`)
    for (const sahne of sahneler) {
      await sahneKaydet(cdp, sahne)
    }
    cdp.ws.close()
  } finally {
    proc.kill('SIGTERM')
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
