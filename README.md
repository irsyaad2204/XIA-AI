# XIA Agent · Firebase dan mode lokal

Satu server di laptop menerima permintaan dari dashboard web dan aplikasi Expo. Keduanya membaca antrean SQLite yang sama. Server harus berjalan saat menerima atau mengerjakan tugas. Mode lokal memakai kode akses dan tidak memerlukan Firebase. Untuk login pemilik dan notifikasi Android, ikuti [panduan Firebase](docs/FIREBASE.md). Versi ini belum di-host.

| Pilihan otomatis | Model | Tujuan teks |
|---|---|---|
| Coding | GPT-5.4 mini | OpenAI setelah konfirmasi |
| Kuliah | Gemini 3.1 Flash-Lite | Google setelah konfirmasi |
| Pribadi | Qwen3 4B Instruct | Ollama di laptop |

Saat kunci tujuan kosong atau anggaran habis, mode otomatis memilih Qwen3 sebelum tugas dibuat. Untuk Coding dan Kuliah kamu bisa mengganti model lewat tombol di bawah kolom tugas. Pilihan Pribadi selalu lokal. Satu tugas hanya memakai satu model. Setelah disetujui dan masuk antrean, tujuan tidak berubah otomatis. Saat model cloud gagal, kamu bisa mencoba lagi atau memilih Qwen3. Catatan yang belum diproses dapat dimasukkan ke antrean lokal.

## Persiapan

1. Gunakan Node.js 22.22.2 atau 24 LTS dan [Ollama untuk Windows](https://ollama.com/download/windows). Jalankan Ollama. Unduh model sekali lewat PowerShell dengan perintah di bawah.
2. Hentikan server XIA Agent versi sebelumnya dengan Ctrl+C. Jika pernah memakai versi awal, buat salinan folder .nala-local di profil pengguna sebelum migrasi. Versi ini menggunakan SQLite yang sama. Tugas yang sudah memiliki pilihan model akan mempertahankannya. Tugas lama tanpa informasi model diproses secara lokal.
3. Ekstrak arsip, lalu buka PowerShell di folder berisi server.mjs. Dashboard siap pakai ada di dist. Tidak perlu memasang paket npm untuk menjalankan dashboard dalam mode lokal.

~~~powershell
ollama pull qwen3:4b-instruct
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
~~~

Isi kunci lewat [Google AI Studio](https://aistudio.google.com/api-keys) dan [OpenAI Platform](https://platform.openai.com/api-keys). Salin hanya ke file .env lokal. Jangan membagikan file, menempelkan kunci di kolom tugas, atau memasukkannya ke aplikasi Expo. Gunakan kunci khusus proyek agar mudah memeriksa pemakaian. Jika hanya ingin Qwen3, biarkan kedua kunci kosong.

~~~dotenv
GEMINI_API_KEY=
OPENAI_API_KEY=
NALA_API_LIMIT_IDR=80000
~~~

Simpan lalu jalankan server. Biarkan NALA_AUTH=local untuk mencoba mode lokal terlebih dahulu.

~~~powershell
node --env-file=.env server.mjs
~~~

Buka tautan Dashboard dari terminal termasuk bagian sesudah tanda pagar. Kode akses berubah saat server dimulai ulang. Tunggu hingga 15 detik untuk mendeteksi Ollama. Periksa Pengaturan untuk melihat kunci yang sudah dipasang. Keberhasilan panggilan cloud bergantung pada validitas kunci, kuota, akses model, dan saldo penyedia. ChatGPT Plus tidak mencakup tagihan API ini. Tidak ada pembelian atau pengisian saldo otomatis oleh XIA Agent.

## Uji penggunaan

- Pilih Pribadi. Minta draf pesan bimbingan dan klik Kerjakan. Saat model belum terhubung, tugas akan menunggu di antrean lokal.
- Pilih Coding atau Kuliah. Periksa model di bawah kolom tugas, lalu tekan Lanjut untuk melihat tujuan. Pilih Kembali jika teks sensitif. Klik Setujui dan antrekan hanya jika kamu mengizinkan penggunaan API. Untuk akun Gemini gratis, Google dapat memakai konten untuk memperbaiki produknya.
- Buka Tinjauan untuk memeriksa jawaban sebelum disalin. Periksa khususnya referensi ilmiah dan kode. Sistem hanya menerima teks dan tidak melakukan pencarian web, mengirim pesan, atau menjalankan kode.
- Pilih 15 menit lagi, 1 jam lagi, atau 3 jam lagi untuk menunda waktu mulai. Jadwal adalah waktu paling awal pengerjaan. Tugas yang terlewat diproses saat server aktif. Proses yang terputus perlu dicoba lagi secara manual.

## Anggaran

XIA Agent membatasi estimasi API gabungan hingga Rp80.000 per bulan kalender WIB secara bawaan, menyisakan Rp20.000 dari target Rp100.000. NALA_API_LIMIT_IDR dapat diturunkan hingga nol. Angka ini hanya mencakup pemakaian API lewat database XIA Agent tersebut. Listrik, internet, pajak, kurs aktual, saldo prabayar, dan aktivitas lain di akun penyedia tidak termasuk.

XIA Agent mencadangkan biaya sebelum setiap permintaan, dengan perkiraan konservatif berdasarkan byte input ditambah 1.024 token cadangan dan batas keluaran 1.800 token. Jika pemakaian dilaporkan, biaya dihitung ulang berdasarkan token. Jika jaringan gagal atau data token tidak tersedia, cadangan tetap tercatat. Menghapus tugas tidak menghapus pemakaian. Penghitungan menggunakan asumsi Rp21.000 per USD dan tarif standar, termasuk ketika layanan memberi kuota gratis. Periksa tagihan langsung di penyedia. Batas aplikasi tidak menjamin nominal tagihan akhir.

Tarif teks yang dipakai per sejuta token input dan output, dicek 21 Desember 2026, tersedia di [OpenAI](https://developers.openai.com/api/docs/models/gpt-5.4-mini) sebesar USD 0,75 dan USD 4,50 serta [Google](https://ai.google.dev/gemini-api/docs/pricing) sebesar USD 0,25 dan USD 1,50. Perbarui cloudModels di server.mjs jika tarif berubah.

## Hubungkan HP Android dalam mode lokal

Untuk uji termudah di Wi-Fi privat yang kamu percaya, hentikan server lama lalu jalankan dari folder proyek.

~~~powershell
node --env-file=.env server.mjs --lan
~~~

Dari browser HP, buka alamat IP laptop yang tercetak di baris Alamat HP. Pilih IP Wi-Fi laptop jika ada beberapa alamat. Masukkan kode akses baru dari terminal. Jangan gunakan 127.0.0.1 dari HP karena alamat itu mengarah ke HP sendiri. Jika koneksi gagal, cek jaringan kedua perangkat dan pembatasan firewall jaringan privat.

**Aplikasi React Native lewat Expo Go** memerlukan proyek lengkap. Biarkan server LAN berjalan. Buka terminal kedua di folder proyek.

~~~powershell
npm ci
npx expo start --lan
~~~

Pindai QR dengan Expo Go yang kompatibel dengan SDK 58. Masukkan alamat server yang berakhiran port 4321. Pilih Periksa server lalu masukkan kode akses. QR hanya membuka aplikasi. Jika Expo Go di HP tidak kompatibel, gunakan dulu dashboard lewat browser. Sumber proyek ini belum menyertakan APK siap pasang. [Panduan Expo](https://docs.expo.dev/get-started/start-developing/)

## Batas penggunaan

- Mode standar hanya mendengarkan di 127.0.0.1. Mode LAN menggunakan HTTP tanpa enkripsi. Pakai sebatas tes di jaringan privat tepercaya dengan data contoh. Jangan buka port 4321 ke internet. Jangan bagikan kode akses atau tangkapan layar terminal. Memulai ulang server mengganti kode untuk semua perangkat.
- Database ada di folder .nala-local dalam profil pengguna laptop. Hasil dan permintaan tersimpan sebagai teks biasa di tasks.sqlite. Keluar dari aplikasi tidak menghapusnya. Hapus tugas dari detail untuk menghapus barisnya. Jangan masukkan kata sandi, API key, data jemaah, atau rekam medis.
- Hanya teks, maksimal 6.000 karakter per tugas dan 250 tugas tersimpan. Tiap permintaan berdiri sendiri. Pecah materi panjang. Model dapat keliru dan tidak memverifikasi rujukan. XIA Agent tidak mengeksekusi kode, membaca repo atau email, mengirim pesan, mengumpulkan tugas, atau menjelajah internet.
- Mode lokal dapat dipakai tanpa kunci cloud atau VPS. Unduhan model sekitar 2,5 GB. Perhitungkan kuota unduhan dan listrik laptop. Lama proses tergantung perangkat. Waktu tunggu satu permintaan dibatasi lima menit. Jika model gagal, periksa ollama list, RAM yang tersedia, dan coba prompt lebih pendek.
- Untuk menonaktifkan fitur cloud di Ollama, ikuti [panduan lokal](https://docs.ollama.com/faq). Sistem ini menggunakan [model lokal Qwen3 4B Instruct](https://ollama.com/library/qwen3:4b-instruct) di 127.0.0.1 port 11434.

## Pengembangan

- src/App.js memuat tampilan web dan mobile. src/components/Art.js berisi ilustrasi SVG. Ubah sapaan Irsyad di App.js sesuai kebutuhan.
- server.mjs mengatur antrean, kebijakan tiap kategori, koneksi Ollama, dan API. Penggantian model lokal melalui variabel NALA_MODEL memerlukan nama dan tag yang sama seperti di ollama list.
- Jalankan npm ci untuk memasang dependensi pengembangan. Gunakan npm run build setelah mengubah antarmuka web. Perbarui NOTICES.txt bila dependensi berubah. 
- Jalankan npm test untuk pengujian lokal tanpa model. Perintah node smoke.mjs menjalankan tiga tugas contoh dengan model asli, menggunakan database di memori. Perintah npx expo export --platform android memeriksa bundel JavaScript Android. Pembuatan APK membutuhkan tahap kompilasi native terpisah.

## Status pengujian

Lima belas pengujian otomatis lulus. Alur login di browser diuji dengan layanan Firebase simulasi. Respons OpenAI, Gemini dan FCM juga disimulasikan. Bundel web dan Android berhasil diekspor. Paket ini tidak berisi kredensial, APK atau hasil pengujian pengiriman ke HP fisik.
