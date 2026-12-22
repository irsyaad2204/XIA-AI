# Menghubungkan akun dan notifikasi XIA Agent

Mulai dari login di browser laptop. Setelah berhasil, hubungkan Android ke proyek Firebase yang sama. XIA Agent mendukung satu pemilik dan satu HP penerima. Server, antrean SQLite, dan model Ollama tetap berada di laptop. Server harus hidup saat tugas dijalankan.

## 1. Buat akun pemilik

1. Buka [Firebase Console](https://console.firebase.google.com/) dan pilih atau buat proyek pribadi. Tidak perlu mengaktifkan Firestore.
2. Di Authentication, aktifkan metode Email/Password. Buat satu pengguna melalui tab Users. Salin UID pengguna itu ke NALA_OWNER_UID. Aplikasi tidak menyediakan pendaftaran akun.
3. Di Project settings, daftarkan aplikasi Web. Ambil projectId, apiKey dan appId dari konfigurasi aplikasi Web. Gunakan nilai appId web, meski nanti masuk dari Android. Kunci Gemini adalah pengaturan lain.
4. Siapkan kredensial Firebase Admin untuk server. Akun layanan membutuhkan akses membaca akun Firebase Authentication dan mengirim pesan Firebase Cloud Messaging. Gunakan izin terbatas dan aktifkan Firebase Cloud Messaging API v1. Jika memakai kunci JSON di laptop, simpan di luar proyek, misalnya di folder .nala-local dalam profil pengguna. Jangan taruh di dist, Git, aplikasi mobile, atau percakapan. Server memakai Application Default Credentials.

## 2. Jalankan server

Hentikan versi lama. Di PowerShell, buka folder yang berisi server.mjs, lalu jalankan perintah berikut.

~~~powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
~~~

Ubah baris yang sudah tersedia. Ganti contoh jalur dengan lokasi file milikmu. Jangan sertakan tanda pagar di depan GOOGLE_APPLICATION_CREDENTIALS bila menggunakan file JSON.

~~~dotenv
NALA_AUTH=firebase
FIREBASE_PROJECT_ID=isi_projectId
FIREBASE_WEB_API_KEY=isi_apiKey_web
FIREBASE_WEB_APP_ID=isi_appId_web
NALA_OWNER_UID=isi_UID_pemilik
GOOGLE_APPLICATION_CREDENTIALS=C:/Users/NAMA/.nala-local/admin.json
~~~

Simpan lalu jalankan server.

~~~powershell
node --env-file=.env server.mjs
~~~

Pastikan terminal menampilkan Firebase aktif. Buka http://127.0.0.1:4321 dan masuk dengan email serta kata sandi pemilik. Password dikirim oleh SDK klien ke Firebase Authentication. Server XIA Agent memverifikasi token dan UID. Hasil verifikasi disimpan sementara hingga 30 detik atau sampai token berakhir. Sesi login hanya di memori. Muat ulang halaman untuk masuk lagi. Ketika NALA_AUTH=firebase, kode akses lokal tidak bisa dipakai. Tanpa file .env, perintah node server.mjs memakai mode lokal.

Jika server gagal memulai, periksa ID proyek, UID, izin akun layanan dan koneksi. Jika masuk gagal, periksa metode Email/Password dan konfigurasi Web. Jangan gunakan opsi --lan bersama mode Firebase. Gunakan localhost atau tempatkan server di belakang proksi HTTPS yang mempertahankan header Host. Jangan membuka port lokal ke internet.

## 3. Notifikasi di Android

1. Daftarkan aplikasi Android dengan nama paket **id.nala.personal** pada proyek Firebase yang sama.
2. Unduh google-services.json untuk Android, lalu simpan di sebelah app.config.js. Berkas ini berbeda dari kunci akun layanan Admin. Konfigurasi Expo membaca file saat build. Jika file baru ditambahkan atau diganti, lakukan build ulang.
3. Gunakan HP Android dengan layanan Google Play, kabel USB, Android Studio, Android SDK, Java yang sesuai dan USB debugging. Aplikasi membutuhkan build Android sendiri untuk push. Expo Go dan dashboard web bisa dipakai untuk mengecek tugas, tetapi tidak menerima push versi ini.
4. Biarkan server berjalan di terminal pertama. Di terminal kedua, dari folder proyek, jalankan perintah berikut. Pilih perangkat fisik milikmu saat diminta.

~~~powershell
adb reverse tcp:4321 tcp:4321
npx expo run:android --device
~~~

5. Untuk koneksi USB, masukkan http://127.0.0.1:4321 di aplikasi dan tekan Periksa server. Masuk dengan akun pemilik. Jika kabel tersambung ulang, jalankan kembali perintah adb reverse. Akses aplikasi di luar jaringan laptop memerlukan endpoint HTTPS yang bisa dijangkau HP.
6. Buka Pengaturan, pilih Aktifkan di HP ini dan berikan izin notifikasi. Coba Uji notifikasi. Pesan yang diterima oleh FCM belum menjamin pesan sudah tampil di perangkat. Periksa izin Android, kanal Tinjauan XIA Agent, kesamaan proyek dan akses API bila pesan tidak tiba.
7. Antrekan tugas contoh. Saat draf siap ditinjau, server mengirim pemberitahuan umum tanpa teks tugas, jawaban atau ID tugas. Pengiriman notifikasi dilakukan satu kali. Bila gagal, draf tetap tersedia di Tinjauan.

Token HP tersimpan di SQLite. Mendaftarkan HP baru mengganti penerima sebelumnya. Jika token berubah setelah instalasi ulang, daftarkan HP kembali. Keluar akun tidak menghapus token. Sebelum berpindah perangkat, pilih Matikan notifikasi di Pengaturan melalui web atau Android.

## Rujukan

- [Login email dan kata sandi](https://firebase.google.com/docs/auth/web/password-auth)
- [Kredensial Admin SDK](https://firebase.google.com/docs/admin/setup)
- [Verifikasi token](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
- [Pengiriman FCM langsung melalui Expo](https://docs.expo.dev/push-notifications/sending-notifications-custom/)
- [Konfigurasi Android](https://docs.expo.dev/push-notifications/fcm-credentials/)
