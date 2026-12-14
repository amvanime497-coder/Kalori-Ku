# KaloriKu

## Hosting di Vercel

1. Pastikan Node.js 18 atau lebih baru sudah terpasang.
2. Dari folder aplikasi, jalankan `npx vercel` dan ikuti proses login/setup untuk membuat deployment percobaan.
3. Buka proyek itu di Vercel Dashboard → **Settings → Environment Variables**. Tambahkan `OPENAI_API_KEY` dan pilih environment **Production** (tambahkan **Preview** juga bila ingin menguji preview).
4. Di pengaturan yang sama, opsional tambahkan `OPENAI_MODEL` dengan nilai `gpt-4.1-mini`.
5. Setelah menyimpan environment variable, dari folder aplikasi jalankan `npx vercel --prod`. Buka URL produksi yang diberikan Vercel.
6. Di menu **Scan**, ambil/pilih foto, setujui pengiriman foto ke OpenAI, lalu tekan **Enter · Analisis foto**. Hasil per makanan/minuman dan kalorinya adalah perkiraan; tombol **+** mencatat item dan tombol **−** menolaknya.

Jika Scan menampilkan **Endpoint Scan tidak ditemukan**, pastikan yang di-deploy adalah seluruh folder proyek (termasuk folder `api`), bukan hanya file HTML. Periksa juga **Deployments → Build Logs** dan pastikan `OPENAI_API_KEY` sudah diatur di Environment Variables sebelum deploy ulang.

Jangan masukkan API key ke HTML, GitHub, atau chat. Endpoint Scan memiliki pembatas sederhana per IP, tetapi tetap atur budget/usage limit pada proyek OpenAI dan aktifkan rate limit/firewall di Vercel sebelum membagikan URL secara luas. Foto dikirim ke OpenAI hanya setelah pengguna menyetujuinya di halaman Scan.

## Menjalankan lokal

Salin `.env.example` menjadi `.env`, isi `OPENAI_API_KEY`, jalankan `node server.js`, lalu buka `http://localhost:3000`.

## Memindahkan data dari file HTML lama

Penyimpanan browser untuk `file://`, localhost, dan domain Vercel terpisah. Sebelum pindah, buka halaman HTML lama, masuk ke akun, lalu pilih **Profil → Data → Ekspor akun & data**. Buka halaman login di situs Vercel dan impor file cadangan tersebut.

Cadangan berisi profil, catatan, serta hash password akun. Simpan file dengan aman dan jangan bagikan.

## PWA (PWABuilder)

Aplikasi sudah punya `manifest.webmanifest`, `sw.js` (cache offline untuk halaman & ikon; `/api/*` tidak pernah di-cache), dan ikon (satu folder dengan `index.html`). Setelah deploy ke Vercel (HTTPS), masukkan URL produksi ke https://www.pwabuilder.com. Logo sumber ada di `logo.svg`; versi maskable untuk Android ada di `logo-maskable.svg`. Jika `index.html` atau ikon berubah, naikkan `CACHE` di `sw.js` (mis. `kaloriku-v2`).
