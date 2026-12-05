import { useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { sahneY, type OlayVerisi } from '../olay/veri'
import { AraziMalzemesi } from './Arazi'
import type { Cevre, CevreOrgusu } from './cevre'

/**
 * Karenin dışındaki yapay çevre arazisi (yalnızca görünüm). Örgü kenarda gerçek arazinin
 * köşelerinden geçer ve bir hücre içeri taşıp gerçek arazinin biraz altında kalır: dikişte
 * boşluk görünmez. Yükseklik ve boya karenin aynalanmış karşılığından gelir (`Cevre.ayna`,
 * `aAyna` niteliği); yangın katmanları burada hiçbir şey çizmez.
 */

/** İçeri taşan eteğin üstteki örgünün ne kadar altında kalacağı (sahne birimi). */
const ETEK_ALTI = 0.03
/** Uzak örgünün eteği kaba olduğu için ince örgünün vadilerinden taşmasın diye çok daha derinde. */
const UZAK_ETEK_ALTI = 0.8

export function CevreArazisi({ cevre }: { veri: OlayVerisi; cevre: Cevre }) {
  const yakin = useMemo(() => orguKur(cevre, cevre.yakin, ETEK_ALTI), [cevre])
  const uzak = useMemo(() => orguKur(cevre, cevre.uzak, UZAK_ETEK_ALTI), [cevre])
  return (
    <>
      <mesh geometry={yakin} raycast={() => null}>
        <AraziMalzemesi geri />
      </mesh>
      <mesh geometry={uzak} raycast={() => null}>
        <AraziMalzemesi geri />
      </mesh>
    </>
  )
}

/** Delikli dikdörtgen örgü: aynalanmış yükseklik, normal ve gölgelendiricinin aynalama niteliği. */
function orguKur(cevre: Cevre, orgu: CevreOrgusu, etekAlti: number) {
  const { xs, zs, delikX, delikZ } = orgu
  const nx = xs.length
  const nz = zs.length
  const n = nx * nz
  const konum = new Float32Array(n * 3)
  const normal = new Float32Array(n * 3)
  const ayna = new Float32Array(n * 4)
  const deniz = new Float32Array(n)
  const yDizi = new Float32Array(n)

  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < nx; j++) {
      const k = i * nx + j
      const p = cevre.nokta(xs[j], zs[i])
      yDizi[k] = p.su > 0.5 ? Math.max(sahneY(p.hM), 0) : sahneY(p.hM)
      deniz[k] = p.deniz
      if (p.d > 0) ayna.set(cevre.ayna(xs[j], zs[i]), k * 4)
      else ayna.set([xs[j], zs[i], 1, 1], k * 4)
    }
  }
  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < nx; j++) {
      const k = i * nx + j
      const ic = Math.abs(xs[j]) < delikX - 1e-6 && Math.abs(zs[i]) < delikZ - 1e-6
      konum.set([xs[j], yDizi[k] - (ic ? etekAlti : 0), zs[i]], k * 3)
      // Normal: komşu köşelerden merkezi fark (aralık eşit değil)
      const j0 = Math.max(j - 1, 0)
      const j1 = Math.min(j + 1, nx - 1)
      const i0 = Math.max(i - 1, 0)
      const i1 = Math.min(i + 1, nz - 1)
      const dydx = (yDizi[i * nx + j1] - yDizi[i * nx + j0]) / (xs[j1] - xs[j0])
      const dydz = (yDizi[i1 * nx + j] - yDizi[i0 * nx + j]) / (zs[i1] - zs[i0])
      const l = Math.hypot(dydx, 1, dydz)
      normal.set([-dydx / l, 1 / l, -dydz / l], k * 3)
    }
  }

  // İçteki dörtgenler atlanır; kenar şeridi (bir dörtgen) gerçek arazinin altında etek olur.
  const icX = (j: number) => Math.abs(xs[j]) < delikX - 1e-6
  const icZ = (i: number) => Math.abs(zs[i]) < delikZ - 1e-6
  const indis: number[] = []
  for (let i = 0; i < nz - 1; i++) {
    for (let j = 0; j < nx - 1; j++) {
      if (icX(j) && icX(j + 1) && icZ(i) && icZ(i + 1)) {
        // Eteğin bir dörtgen içinde kalması için: komşu dörtgenlerden biri dışarıdaysa çiz
        const kenarda = !icX(j - 1) || !icX(j + 2) || !icZ(i - 1) || !icZ(i + 2)
        if (!kenarda) continue
      }
      const a = i * nx + j
      const b = a + 1
      const dd = a + nx
      const e = dd + 1
      indis.push(a, dd, b, b, dd, e)
    }
  }

  const g = new BufferGeometry()
  g.setIndex(indis)
  g.setAttribute('position', new BufferAttribute(konum, 3))
  g.setAttribute('normal', new BufferAttribute(normal, 3))
  g.setAttribute('aAyna', new BufferAttribute(ayna, 4))
  g.setAttribute('aDeniz', new BufferAttribute(deniz, 1))
  g.computeBoundingSphere()
  return g
}
