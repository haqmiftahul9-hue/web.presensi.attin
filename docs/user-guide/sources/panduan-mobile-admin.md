# Panduan Penggunaan Website SIMPEG Versi Mobile — Role Admin (Superadmin)

**Sistem:** SIMPEG (Sistem Informasi Kepegawaian & Presensi) — Yayasan Islam Attin  
**Perangkat Sasaran:** Ponsel Pintar (Android / iOS) dengan tampilan Mobile Responsif (`390×844 px`)  
**Role Pengguna:** Admin Pusat / **Superadmin** (`Superadmin`)

---

## Daftar Isi
1. Akses Website, Login & Navigasi Mobile Drawer
2. Utama: Dashboard Pusat (`/superadmin`)
3. Manajemen Data: Unit, Admin & Hak Akses, Guru/Pegawai, Cetak Kartu ID
4. Modul Akademik: Kelas, Mata Pelajaran, Jadwal & Jurnal Mengajar
5. Modul Kesiswaan: Data Siswa, Kehadiran Siswa & Sekolah Aman
6. Presensi & Operasional: Piket Gerbang, Monitoring, Scan Kios, Manual, Persetujuan & Edit Presensi
7. Laporan & Izin: Rekap & Laporan, Ranking Kehadiran & Persetujuan Final Izin/Cuti
8. Sistem: Log Aktivitas & Pengaturan Global (7 Tab Konfigurasi)

---

## Bab 1: Login & Navigasi Mobile Drawer Superadmin

### 1.1 Masuk sebagai Superadmin di HP
1. Buka peramban (*browser*) di HP Anda dan kunjungi alamat website SIMPEG.
2. Pada halaman **Masuk ke Akun**, masukkan **Username** (`superadmin`) atau **Email Dinas** pusat, lalu masukkan **Kata Sandi** Anda.
3. Ketuk tombol **Masuk ke SIMPEG**. Khusus role **Superadmin**, sistem selalu mengarahkan langsung ke **Portal Pusat** (`/superadmin`) dalam tata letak responsif mobile (tidak dialihkan ke modul `/mobile/*`).

> **Catatan Sesi & Keamanan Akun Pusat:**  
> Demi keamanan akses lintas seluruh unit, sesi Superadmin tidak disimpan permanen setelah tab/browser ditutup. Jika salah kata sandi 5 kali beruntun, login dikunci sementara selama 5 menit. Akun Superadmin tidak memiliki menu *Ganti Password* di menu pengguna; perubahan sandi dikelola oleh pengelola sistem pusat.

### 1.2 Cara Menggunakan Header & Menu Drawer Mobile
Pada layar ponsel (`< 1024 px`), sidebar utama berubah menjadi **Menu Drawer** agar ruang baca tetap lega:
1. **Header Atas:**
   - **Tombol Hamburger (`☰`)** di kiri atas: ketuk untuk membuka *Menu Drawer*.
   - **Pencarian Global:** kolom cari cepat pegawai, NIY, atau data presensi yang sinkron di seluruh halaman portal.
   - **Kontrol Kanan:** tombol **Tema Terang/Gelap**, **Pengaturan Tampilan**, dan **Notifikasi sistem**.
2. **Pemilih Unit Terpilih (Khusus Superadmin):** Di bagian atas *drawer*, ketuk dropdown **Unit Terpilih** untuk beralih antara **Semua Unit** (gabungan yayasan) atau menyaring ke satu unit tertentu (*TKIT, SDIT, SMPIT, SMAIT Attin Sumbar*).
3. **Kartu Pengguna & Menu Titik Tiga (`⋮`):** Di bagian bawah *drawer* terdapat nama akun, identifier, lencana **Superadmin**, dan tombol titik tiga berisi **Aktivitas Saya** serta **Keluar** (dengan dialog **Konfirmasi Keluar**).

---

## Bab 2: Dashboard Pusat (`/superadmin`)

1. Ketuk **Dashboard** di kelompok **Utama** pada *drawer*.
2. Bagian atas menampilkan lencana role **Superadmin**, indikator unit aktif (**Semua Unit Sekolah** atau unit terpilih), serta jam server langsung.
3. Di bawahnya terdapat **Kartu KPI Kehadiran** (*Sudah Presensi, Terlambat Hari Ini, Belum Presensi*), grafik **Tren Mingguan**, **Ringkasan per Unit**, dan tabel **Aktivitas Terbaru**. Pada layar HP, seluruh kartu otomatis tersusun vertikal agar mudah digulir.

---

## Bab 3: Manajemen Data

### 3.1 Manajemen Unit (`/unit-sd-islam-rj`)
*Menu eksklusif Superadmin untuk mengelola unit sekolah di bawah naungan yayasan.*
1. Buka *drawer* > **Manajemen Data > Manajemen Unit**.
2. Lihat daftar unit (*TKIT, SDIT, SMPIT, SMAIT Attin Sumbar*) beserta kode unit, alamat, radius geofence, jumlah pegawai, dan admin.
3. Ketuk tombol tambah untuk mendaftarkan unit baru, atau ketuk ikon aksi pada baris unit untuk **Detail**, **Ubah** (nama, alamat, koordinat *latitude/longitude*, radius geofence, aktif/nonaktif geofence), atau **Hapus**.
4. Ketuk **Ekspor** untuk mengunduh daftar unit beserta ringkasan jam kerja global dalam format `.csv`.

### 3.2 Manajemen Admin & Matriks Hak Akses (`/manajemen-admin-user`)
*Menu eksklusif Superadmin untuk mengelola Admin Unit, Kepala Sekolah, Petugas Presensi, dan izin peran.*
1. Buka **Manajemen Data > Manajemen Admin**.
2. Saring daftar berdasarkan **Unit**, **Role** (*Admin Unit, Kepala Sekolah, Petugas Presensi*), atau **Status**.
3. Gunakan tombol aksi pada setiap baris akun untuk melihat **Detail**, **Aktifkan / Nonaktifkan Akun**, **Reset Kata Sandi** (dengan sandi baru + konfirmasi), atau **Cabut Hak Admin** (mengembalikan akun menjadi Guru/Pegawai biasa).
4. Ketuk tombol **Matriks Hak Akses** untuk mengatur hak `Lihat / Tambah / Ubah / Hapus` per modul untuk masing-masing role.

### 3.3 Data Guru/Pegawai (`/data-guru-dan-pegawai`)
1. Buka **Manajemen Data > Data Guru/Pegawai**.
2. Gunakan kolom pencarian atas, filter status (**Aktif / Nonaktif**), atau pemilih unit di *drawer* untuk menyaring pegawai.
3. Ketuk **Tambah Pegawai** untuk mengisi data pegawai baru (NIY, nama, gelar, jabatan, unit, status kepegawaian, kontak, foto, dll.), atau ketuk **Impor** untuk mengunggah data pegawai massal dari spreadsheet Excel/CSV.
4. Pada tabel (geser mendatar di layar HP untuk melihat kolom kanan), ketuk tombol aksi untuk **Detail**, **Edit**, **Reset Password**, atau **Hapus** pegawai.

### 3.4 Cetak Kartu ID (`/cetak-kartu-id`)
1. Buka **Manajemen Data > Cetak Kartu ID**.
2. Filter pegawai berdasarkan unit, status kepegawaian, atau status aktif, lalu pilih tata letak cetak: **CR80 (ukuran kartu PVC)** atau **A4**.
3. Centang satu atau beberapa kartu (atau gunakan **Pilih Semua**).
4. Ketuk **Cetak** atau **Unduh PDF** untuk menghasilkan berkas kartu ID 2 sisi (depan dan belakang lengkap dengan QR & Barcode).

---

## Bab 4: Modul Akademik

1. **Kelas (`/akademik/kelas`):** Tambah/edit/hapus rombongan belajar (nama kelas, tingkat, tahun ajaran, ruang, kapasitas, dan penunjukan **Wali Kelas** dari daftar pegawai unit).
2. **Mata Pelajaran (`/akademik/mata-pelajaran`):** Kelola kode mapel, nama mata pelajaran, jenjang/tingkat, dan deskripsi per unit.
3. **Jadwal Pelajaran (`/akademik/jadwal-pelajaran`):** Susun jadwal mengajar berdasarkan unit, kelas, mata pelajaran, guru pengajar, hari (Senin–Sabtu), jam mulai–selesai, dan tahun ajaran; dilengkapi filter hari/kelas/guru/mapel.
4. **Jurnal Mengajar (`/akademik/jurnal-mengajar`):** Pantau seluruh **Jurnal Masuk** (Mapel & Wali Kelas), tab **Belum Mengisi**, dan tab **Kepatuhan Guru** lintas unit. Superadmin dapat menambahkan **Catatan Pembinaan** individual maupun massal serta mengekspor laporan ke **Excel**, **Word**, atau **PDF**.

---

## Bab 5: Modul Kesiswaan

1. **Data Siswa (`/kesiswaan/data-siswa`):** Kelola data induk siswa (*NIS, NISN, Nama Lengkap, Kelas, Jenis Kelamin, Status, Nama & No. HP Orang Tua/Wali*). Mendukung **Impor Spreadsheet** massal dan **Unduh Template**.
2. **Kehadiran Siswa (`/kesiswaan/kehadiran-siswa`):** Pantau rekap absensi siswa lintas unit/kelas, lakukan input/koreksi absensi tingkat unit, lihat pratinjau dokumen, dan unduh laporan periode (*Harian, Mingguan, Bulanan, Semester Ganjil & Genap*) dalam format **Excel**, **Word**, atau **PDF**.
3. **Sekolah Aman (`/kesiswaan/sekolah-aman`):** *Menu rahasia khusus Superadmin & Kepala Sekolah.*
   - **Tab Laporan:** Tinjau tiket laporan masuk (diurutkan dengan prioritas laporan **Mendesak**), buka detail kronologi & bukti foto/dokumen, perbarui status (**Masuk → Diverifikasi → Ditangani → Selesai / Tidak Terbukti**), serta tulis **Catatan Internal** dan **Catatan Publik**.
   - **Tab Rekap:** Statistik berdasarkan kategori, status, lokasi, dan bulan, plus ekspor **Excel / PDF**.
   - **Tab Setelan:** Atur pilihan lokasi kejadian, pesan sambutan portal pelaporan publik `/lapor-sekolah-aman`, dan unduh poster/gambar **QR Code**.

---

## Bab 6: Presensi & Operasional

1. **Piket Gerbang (`/piket-gerbang`):** Kelola **Pencatatan Log Gerbang** (*Siswa Terlambat, Izin Keluar, Izin Masuk, Kejadian Harian*), atur **Jadwal Piket** multi-hari/shift per unit, dan ekspor **Rekap** ke Excel/PDF.
2. **Presensi / Monitoring Real-Time (`/presensi`):** Pantau kehadiran hari ini secara langsung dengan **Auto-Refresh** (`5 detik`, `15 detik`, `30 detik`, `1 menit`), filter tab (**Semua, Tepat Waktu, Terlambat, Face Recognition, QR / Mobile**), serta indikator radius geofence per unit.
3. **Scan Presensi (Kios) (`/presensi-scan`):** Mode terminal pemindai di pos/kios sekolah. Pilih mode verifikasi **QR** atau **Wajah**, arahkan kamera (atau ketik NIY manual), lalu catat **Presensi Masuk** atau **Presensi Pulang**.
4. **Presensi Manual (`/presensi-manual`):** Form untuk mengajukan pencatatan presensi manual bagi pegawai yang terkendala perangkat, lengkap dengan daftar riwayat pengajuan manual.
5. **Persetujuan Presensi (`/attendance-approvals`):** *Menu eksklusif Superadmin.* Meninjau pengajuan presensi manual yang berstatus *pending*, lalu menekan **Setujui** (otomatis masuk ke tabel kehadiran & rekap resmi) atau **Tolak** dengan alasan penolakan.
6. **Edit Presensi (`/edit-presensi`):** *Menu khusus Admin/Superadmin.* Mengoreksi jam masuk, jam pulang, status kehadiran, metode, menit keterlambatan, atau catatan pada catatan presensi yang sudah tersimpan.

---

## Bab 7: Laporan & Izin

1. **Rekap & Laporan (`/rekap-dan-laporan`):**
   - Pilih jenis laporan (**Rekap Presensi** atau **Rekap Izin / Cuti**) dan periode (**Harian, Mingguan, Bulanan, Tahunan**).
   - Gunakan **Cetak Langsung**, **Ekspor PDF**, atau **Ekspor Excel** — seluruh laporan otomatis dilengkapi **Kop Surat Yayasan/Unit** dan **Blok Tanda Tangan** resmi sesuai pengaturan penandatangan.
2. **Ranking Kehadiran (`/ranking-kehadiran`):**
   - Menampilkan daftar peringkat pegawai paling tepat waktu dan daftar keterlambatan terbanyak berdasarkan periode (*Harian/Mingguan/Bulanan/Tahunan*) dan unit, serta tombol **Ekspor Excel**.
3. **Pengajuan Izin/Cuti (`/pengajuan-izin-dan-cuti`):**
   - Superadmin berperan sebagai **Approver Final (Tahap 2)**. Gunakan filter **Menunggu Superadmin (Tahap 2)** atau tab **Menunggu / Disetujui / Ditolak**.
   - Ketuk aksi untuk melihat detail, meninjau lampiran/surat dokter, mengunduh **Formulir Cuti PDF**, lalu menekan **Setujui** (status menjadi **Disetujui Penuh**) atau **Tolak** disertai catatan keputusan. Tersedia pula fitur ekspor rekap Excel.

---

## Bab 8: Sistem

### 8.1 Log Aktivitas (`/log-aktivitas`)
1. Buka **Sistem > Log Aktivitas**.
2. Pantau seluruh jejak audit sistem (*Login, Tambah, Ubah, Hapus, Reset Password, Approval, Konfigurasi*) termasuk catatan **Keamanan Waktu** atau **Lokasi** jika ada anomali presensi pegawai.
3. Saring berdasarkan jenis aksi, pengguna, atau rentang tanggal, dan ekspor ke CSV.

### 8.2 Pengaturan Global (`/pengaturan-global`)
*Menu eksklusif Superadmin dengan 7 tab konfigurasi pusat (geser tab secara horizontal di layar HP):*
1. **Informasi Aplikasi:** Nama aplikasi, tagline, logo utama, logo per unit (*TK/SD/SMP/SMA*), nama & SK yayasan, email sekretariat, alamat, WhatsApp, zona waktu (**WIB/WITA/WIT**), dan format/simulator **NIY**.
2. **Informasi Penandatangan Dokumen:** Mengisi nama dan jabatan resmi penandatangan laporan (*Ketua Yayasan, Kepala Sekolah tiap unit, Petugas Presensi, Kepala TU, & Operator Sistem*).
3. **Parameter Operasional:** Pengaturan jam kerja referensi, status aktif lokasi presensi, radius geofence default & per unit, format nomor laporan, dan toggle notifikasi Email/WhatsApp/Approval Izin.
4. **Kebijakan Keamanan:** Panjang minimal kata sandi (`>= 8` karakter), wajib ganti password pertama kali login, durasi sesi (jam), dan *auto-logout* tidak aktif (menit).
5. **Default Sistem:** Pengaturan awal sistem & daftar hari libur.
6. **Backup & Restore:** Ekspor cadangan data pengaturan/sistem atau memulihkan dari berkas cadangan JSON.
7. **Pengumuman:** Menerbitkan pengumuman resmi baru (ditargetkan ke semua unit atau unit tertentu) yang langsung tampil di Beranda Mobile seluruh pegawai, serta menghapus pengumuman lama.
