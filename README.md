# Dashboard Liga Indonesia

Dashboard informasi sepak bola Indonesia untuk diputar di **browser Android TV**
tanpa klik. Gaya layar saham: gelap, angka besar, ticker berjalan.

Empat liga bergilir otomatis **12 detik per liga** dengan transisi:

1. **Super League** (BRI Super League 2026-27)
2. **Championship** (Pegadaian Championship 2026-27) — Grup A/B bergantian tiap putaran
3. **Liga Nusantara** (2026-27) — Grup A/B/C bergantian tiap putaran
4. **Women's League** (Indonesia Women's League 2026-27)

Tiap layar menampilkan:

- **Klasemen** dengan logo klub asli, warna zona (promosi / playoff / degradasi /
  semifinal), form 5 laga terakhir, dan bar poin.
- **Hasil Hari Ini** kalau ada pertandingan hari ini, atau **Jadwal Terdekat**
  kalau tidak ada.
- **Top skor** 5 besar dengan foto resmi pemain (peringkat 1 kartu besar;
  kalau foto pemain belum ada di ileague.id, dipakai logo klubnya).
- Jam WIB, ticker hasil/jadwal semua liga, dan progress bar ganti liga.

Layar didesain 1920×1080 dan **auto-scale** ke ukuran TV apa pun (HD sampai 4K).
Animasi sengaja ringan supaya mulus di browser Android TV yang tenaganya pas-pasan.

## Cara data update otomatis

```
ileague.id ──(GitHub Actions, tiap 15 menit)──> scripts/fetch_data.py
                                                        │
                                                        v
                                              data.json (commit kalau berubah)
                                                        │
GitHub Pages menyajikan index.html + data.json ────────┘
                                                        │
Browser Android TV polling data.json tiap 1 menit <─────┘
```

- `scripts/fetch_data.py` (Python standard library saja, tanpa dependensi)
  mengambil klasemen, jadwal/hasil, dan top skor dari halaman publik
  ileague.id: `/table/index/<liga>`, `/fixtures/index/<liga>`,
  widget GOALS di `/home/index/<liga>`, dan foto pemain dari
  `/clubs/singleplayer/<liga>/<pemain>` (foto di-cache di `data.json`,
  jadi tidak diambil ulang tiap run).
- Workflow `.github/workflows/update-data.yml` menjalankannya tiap 15 menit
  dan hanya commit `data.json` kalau isinya berubah.
- Halaman di TV mengecek `data.json` tiap menit (cache-busted). Kalau ada data
  baru, tampilan langsung berubah **tanpa mengganggu rotasi 12 detik**.
  Kalau internet putus, data terakhir tetap tampil dengan label
  "data per <waktu> WIB • menunggu koneksi".

Catatan: jadwal GitHub Actions bisa terlambat beberapa menit dari jadwal
cron-nya, jadi data di TV berubah paling lambat sekitar 15–20 menit setelah
ileague.id memperbarui datanya.

## Menjalankan lokal (preview)

```bash
python3 scripts/fetch_data.py          # perbarui data.json dari ileague.id
python3 -m http.server 8000            # sajikan halaman
# buka http://localhost:8000
```

Parameter URL untuk pengujian (opsional):
`?league=0..3` mulai dari liga tertentu, `?group=0..2` paksa grup,
`?static=1` matikan rotasi, `?poll=0` matikan polling.

## Deploy ke GitHub Pages (sekali saja)

1. Buat repo baru di GitHub bernama **`dashboard-liga-indonesia`**
   (public, tanpa README awal supaya tidak bentrok).
2. Push isi folder project ini ke repo tersebut:

   ```bash
   git init
   git add .
   git commit -m "Dashboard Liga Indonesia"
   git branch -M main
   git remote add origin https://github.com/yni-code/dashboard-liga-indonesia.git
   git push -u origin main
   ```

3. Di repo GitHub: **Settings → Pages → Build and deployment**,
   Source: **Deploy from a branch**, Branch: **main**, folder **/ (root)**,
   lalu **Save**. Tunggu 1–2 menit sampai alamatnya muncul:
   `https://yni-code.github.io/dashboard-liga-indonesia/`
4. Di repo GitHub: **Settings → Actions → General → Workflow permissions**,
   pilih **Read and write permissions** supaya workflow bisa commit
   `data.json`. (Workflow juga bisa dijalankan manual dari tab **Actions →
   Update data liga → Run workflow** untuk tes pertama.)

## Membuka di Android TV

1. Buka browser di Android TV, masukkan alamat
   `https://yni-code.github.io/dashboard-liga-indonesia/`
2. Simpan sebagai bookmark / shortcut di home screen TV supaya berikutnya
   tinggal sekali pencet remote.
3. Atur browser ke mode fullscreen bila ada, dan matikan screensaver /
   mode hemat layar TV supaya dashboard tidak tertutup saat lama menyala
   (ticker yang terus bergerak biasanya sudah cukup mencegahnya).
4. Selesai — dashboard bergilir sendiri dan datanya update sendiri.

## Struktur project

```
index.html                        halaman dashboard (satu halaman)
assets/styles.css                 gaya dark layar saham, skala TV
assets/app.js                     rotasi 12 detik, polling data.json, render
data.json                         data liga terakhir (dibuat fetcher)
scripts/fetch_data.py             pengambil data ileague.id
.github/workflows/update-data.yml jadwal update tiap 15 menit
preview-*.png                     screenshot preview 1920×1080
```

Data: [ileague.id](https://ileague.id) — logo klub dan foto pemain adalah
milik ileague.id / klub masing-masing; project ini untuk tampilan informasi.
