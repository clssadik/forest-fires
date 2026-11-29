# Ön yüz (React + TypeScript)

Analiz ekranı: 3B sahne (React Three Fiber), katman paneli, zaman paneli, grafikler ve olay listesi.

```bash
npm install     # bağımlılıkları kur
npm run dev     # http://localhost:5173 (/api istekleri 127.0.0.1:8000'e yönlenir)
npm test        # Vitest
npm run lint    # oxlint
npm run build   # tip denetimi + üretim derlemesi
```

## Yapı

| Klasör | İçerik |
|---|---|
| `src/durum/` | Zustand durumları. `zaman.ts` tek zaman kaynağıdır; harita, katmanlar ve olay buradan türetilir |
| `src/bilesenler/` | Üst bar, sol menü, sağ çekmece (özet, katmanlar, analiz), zaman paneli, harita kontrolleri |
| `src/sahne/` | 3B sahne: arazi, çevre arazisi, ağaçlar, bulutlar, gökyüzü, yangın shader'ı, rüzgâr çizgileri, etiketler, kamera |
| `src/olay/` | API istemcisi (`api.ts`), `OlayVerisi` (`veri.ts`) ve ölçek yardımcıları (`olcek.ts`) |
| `src/model/gurultu.ts` | Tohumlu sözde rastgele üreteç ve 2B gürültü yardımcıları |
| `src/i18n/` | Arayüz metinleri (`tr.json`) |

Arayüz metinleri `src/i18n/tr.json` içindedir; koda gömülü metin yazmayın.
