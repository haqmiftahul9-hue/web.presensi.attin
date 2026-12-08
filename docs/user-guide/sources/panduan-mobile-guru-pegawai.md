# Panduan Penggunaan Website SIMPEG Versi Mobile — Role Guru / Pegawai

**Sistem:** SIMPEG (Sistem Informasi Kepegawaian & Presensi) — Yayasan Islam Attin  
**Perangkat Sasaran:** Ponsel Pintar (Android / iOS) dengan tampilan Mobile (`390×844 px`)  
**Role Pengguna:** Guru & Pegawai (`Guru / Pegawai`)

---

## Daftar Isi
1. Akses Website, Pemasangan PWA & Login
2. Mengenal Tampilan Beranda & Navigasi Bawah (*Bottom Bar*)
3. Presensi Kehadiran (Wajah, QR/Barcode & Validasi Geofence)
4. Pendaftaran Biometrik Wajah (*Face Enrollment* 3 Tahap)
5. Riwayat Presensi Harian & Bulanan
6. Pengajuan Izin & Cuti (Termasuk PDF Form Cuti Otomatis)
7. Slip Kehadiran Bulanan
8. Kartu ID Pegawai Digital (CR80 2 Sisi & Unduh PDF)
9. QR Presensi & Barcode Cadangan
10. Akademik: Jadwal Mengajar, Kelas & Data Siswa
11. Jurnal Mengajar (Guru Mapel, Guru Pengganti/Inval & Wali Kelas)
12. Absensi / Kehadiran Siswa & Unduh Rekap
13. Piket Gerbang (Jadwal Piket & Catat Log)
14. Profil Pegawai, Pengaturan Tampilan, Ganti Kata Sandi & Logout

---

## Bab 1: Akses Website & Login di HP

### 1.1 Membuka Aplikasi & Memasang di Layar Utama (PWA)
1. Buka peramban (*browser*) di ponsel Anda (Google Chrome di Android atau Safari di iPhone), lalu buka alamat website resmi SIMPEG sekolah Anda.
2. Jika muncul ajakan **Pasang SIMPEG** di bagian bawah layar:
   - **Pengguna Android (Chrome):** Ketuk tombol **Pasang** agar ikon SIMPEG tersimpan di layar utama HP seperti aplikasi native.
   - **Pengguna iPhone (Safari):** Ketuk ikon **Bagikan (Share)** di bilah bawah Safari, lalu pilih **Tambahkan ke Layar Utama (Add to Home Screen)**.
3. Anda tetap dapat menutup ajakan tersebut dengan menekan **Nanti** jika ingin mengaksesnya langsung dari browser.

### 1.2 Langkah Login Akun Guru / Pegawai
1. Pada halaman **Masuk ke Akun**, masukkan **Username atau NIY** (Anda juga dapat menggunakan email dinas yang terdaftar di sekolah).
2. Masukkan **Kata Sandi** Anda. Untuk akun pegawai baru yang belum pernah diubah kata sandinya, kata sandi awal bawaan adalah **NIY** milik Anda sendiri.
3. Ketuk ikon **mata** di sebelah kanan kolom kata sandi jika ingin memeriksa ketikan kata sandi.
4. Pastikan opsi **Ingat saya** tercentang agar sesi login di HP tetap tersimpan dan Anda tidak perlu login berulang kali setiap hari.
5. Ketuk tombol biru **Masuk ke SIMPEG** untuk masuk ke Beranda Mobile (`/mobile/home`).

> **Catatan Keamanan Akun:**  
> Jika terjadi kesalahan kata sandi sebanyak **5 kali berturut-turut**, sistem akan mengunci percobaan login sementara selama **5 menit** demi keamanan akun. Apabila Anda lupa kata sandi, ketuk tautan **Lupa kata sandi?** dan hubungi **Superadmin** sekolah untuk melakukan reset.

---

## Bab 2: Beranda & Navigasi Utama Mobile (`/mobile/home`)

### 2.1 Anatomi Layar Beranda
Setelah berhasil login, Anda akan langsung diarahkan ke halaman **Beranda**:
1. **Bilah Atas (*Top Bar*):** Menampilkan logo & judul **SIMPEG Kepegawaian** di sisi kiri, serta 4 kontrol cepat di kanan: **Mode Terang/Gelap**, **Pengaturan Tampilan/Tema Warna**, **Notifikasi**, dan **Avatar Profil**.
2. **Kartu Identitas Pegawai:** Menampilkan sapaan salam sesuai waktu, nama lengkap beserta gelar, jabatan, **NIY**, lencana role **Guru / Pegawai**, dan **Unit Kerja** sekolah.
3. **Kartu Utama Presensi Hari Ini (Kartu Biru `#323d8f`):** Menampilkan tanggal hari ini, jadwal **Jam Kerja**, jam digital waktu server resmi (`WIB`/`WITA`/`WIT`) dengan tanda centang hijau terverifikasi, status masuk/pulang hari ini, batas jam masuk, lokasi unit kerja, dan tombol utama **Ambil Presensi Sekarang** (atau **Ambil Presensi Pulang** setelah absen masuk).
4. **Ringkasan Presensi:** Menampilkan dua kotak besar **Jam Masuk** dan **Jam Pulang** beserta tautan cepat **Riwayat >**.
5. **Pengumuman:** Menampilkan pengumuman resmi terbaru yang diterbitkan oleh Superadmin Yayasan (jika ada).
6. **Akademik & Kesiswaan:** 4 menu cepat menuju **Jadwal & Kelas**, **Jurnal Mengajar**, **Absensi Siswa**, dan **Piket Gerbang**.
7. **Menu Cepat Pegawai:** 6 menu layanan mandiri: **Presensi Sekarang**, **Riwayat Presensi**, **Pengajuan Izin/Cuti**, **Slip Kehadiran**, **Kartu ID**, dan **QR Presensi**.

### 2.2 Navigasi Bawah (*Bottom Bar*)
Di bagian paling bawah layar terdapat 5 menu navigasi tetap agar mudah berpindah halaman dengan satu ibu jari:
- **Beranda** (`/mobile/home`)
- **Riwayat** (`/mobile/riwayat`)
- **Presensi** (`/mobile/presensi`) — tombol bulat utama di tengah
- **Izin/Cuti** (`/mobile/izin-cuti`)
- **Profil** (`/mobile/profil`)

---

## Bab 3: Presensi Kehadiran (`/mobile/presensi`)

Menu ini digunakan untuk mencatat kehadiran **Masuk** dan **Pulang** harian secara aman dengan tiga lapis validasi otomatis: **Lokasi (Geofence)**, **Waktu Server Resmi**, dan **Biometrik Wajah / QR Kartu ID**.

### Langkah Mengambil Presensi (Masuk & Pulang)
1. Dari Beranda, ketuk tombol **Ambil Presensi Sekarang** atau ketuk ikon tengah **Presensi** pada *bottom bar*.
2. Periksa panel **Status Sensor** dan kartu **Geofencing**:
   - Pastikan **Lokasi** berstatus **Dalam radius** (hijau). Jika masih berada di luar area sekolah, dekatilah area gerbang/gedung unit kerja Anda hingga indikator jarak berada dalam batas radius unit.
   - Pastikan **Waktu** sinkron dengan **Waktu server resmi** dan **Kamera** berstatus **Aktif**.
3. Pilih metode presensi pada tombol pemilih di atas bingkai kamera:
   - **Wajah** *(rekomendasi utama)*: Pastikan wajah terlihat jelas di dalam bingkai kamera (gunakan ikon balik kamera bila diperlukan).
   - **QR / Barcode**: Arahkan kamera ke Kartu ID fisik Anda, atau jika kamera terkendala, ketikkan kode `SIMPEG-NIY` pada kolom **Kode Kartu ID** lalu ketuk **Verifikasi**.
4. Ketuk tombol biru **Ambil Presensi Sekarang** (untuk masuk) atau **Absen Pulang Sekarang** (untuk pulang).
5. Pantau panel **Langkah Validasi** (*Lokasi → Waktu → Biometrik*). Setelah seluruh langkah centang hijau, lembar konfirmasi **Presensi Berhasil** akan muncul beserta waktu tercatat dan status ketepatan waktu.

> **Aturan Penting Presensi:**  
> - **Jam Kerja Global:** Senin–Kamis (`07:10–16:00`), Jumat (`07:10`, jam pulang bebas tanpa batas minimal), Sabtu (`07:30–13:00`).  
> - **Anti-Fake GPS & Anti-Manipulasi Jam:** Sistem otomatis memblokir presensi jika mendeteksi lokasi palsu (*Mock Location*), mode pesawat/offline, atau jam HP yang diubah manual tidak sesuai zona waktu server.

---

## Bab 4: Pendaftaran Biometrik Wajah (`/mobile/presensi?enroll=1`)

Jika Anda belum pernah mendaftarkan wajah, pada halaman Presensi akan tampil kartu peringatan **Wajah Belum Terdaftar**.

1. Ketuk tombol **Daftarkan Wajah Sekarang** (atau buka melalui menu **Profil > Pendaftaran Scan Wajah**).
2. Tunggu beberapa detik hingga model AI wajah selesai dimuat dan kamera depan aktif.
3. Ikuti **3 Tahap Verifikasi Keaktifan (*Liveness*)** secara berurutan:
   - **Langkah 1/3 — Hadap Depan:** Posisikan wajah lurus di tengah lingkaran hingga jarum indikator berada di zona hijau **Depan**.
   - **Langkah 2/3 — Hadap Samping:** Tolehkan kepala perlahan ke kiri atau kanan hingga indikator masuk zona kuning **Samping kiri/kanan**.
   - **Langkah 3/3 — Tersenyum:** Tersenyumlah alami ke arah kamera hingga bilah persentase senyuman mencapai target.
4. Setelah tahap ke-3 selesai, data biometrik wajah Anda tersimpan otomatis ke server dan siap digunakan untuk presensi harian.

---

## Bab 5: Riwayat Presensi (`/mobile/riwayat`)

Menu **Riwayat** menampilkan rekapitulasi kehadiran pribadi beserta rincian setiap harinya.

1. Ketuk ikon **Riwayat** di *bottom bar* atau **Riwayat Presensi** di Beranda.
2. Pada bagian atas terdapat kartu ringkasan angka **Hadir**, **Tepat**, **Terlambat**, dan **Izin/Cuti** untuk periode aktif.
3. Gunakan kartu **Periode Presensi** untuk menyaring data:
   - Pilih tab **Bulanan**, lalu ketuk *chip* **Bulan** dan **Tahun** yang diinginkan, atau
   - Pilih tab **Rentang Tanggal**, isi **Tanggal mulai** dan **Tanggal akhir** dengan format `dd/mm/yyyy`.
4. Ketuk tombol **Tampilkan** untuk memperbarui daftar.
5. Pada daftar **Presensi Harian**, ketuk **Detail presensi** pada salah satu kartu tanggal untuk melihat rincian lengkap (jam masuk, jam pulang, keterlambatan, metode, lokasi, koordinat, dan radius geofence).

---

## Bab 6: Pengajuan Izin & Cuti (`/mobile/izin-cuti`)

Menu **Izin/Cuti** memudahkan Anda mengajukan permohonan ketidakhadiran secara daring dan memantau status persetujuan berjenjang.

### 6.1 Memantau Kuota & Status Pengajuan
- Bagian atas menampilkan ringkasan jumlah pengajuan **Menunggu**, **Disetujui**, dan **Ditolak**.
- Kartu **Sisa Kuota Cuti** menampilkan sisa hari untuk **Tahunan**, **Menikah**, dan **Melahirkan**.
- Setiap pengajuan mengikuti alur persetujuan **2 Tahap**: **Tahap 1 oleh Kepala Sekolah** (`Menunggu Kepsek`) → **Tahap 2 oleh Superadmin** (`Menunggu Superadmin`) → **Disetujui / Ditolak**.

### 6.2 Cara Mengajukan Izin atau Cuti Baru
1. Ketuk tombol besar **Buat Pengajuan**.
2. Pada **Form Pengajuan**, pilih **Jenis Pengajuan** di bawah kelompok **Cuti** atau **Izin**.
   - Jika memilih **Cuti Dispensasi**, pilih sub-jenis dispensasi resmi (dan isi anak ke-berapa jika memilih cuti melahirkan).
3. Isi **Tanggal mulai** dan **Tanggal selesai**. Sistem menghitung **Durasi hari kerja** secara otomatis (hari Minggu tidak dihitung).
4. **Jika memilih jenis Cuti:**
   - Periksa atau ubah **Tanggal Masuk Kerja Kembali**, **No. Telp/HP Selama Cuti**, dan **Alamat Selama Cuti**.
   - Tidak perlu mengunggah surat terpisah: sistem akan membuat **Formulir Permohonan Cuti resmi (PDF)** secara otomatis setelah pengajuan dikirim.
5. **Jika memilih jenis Izin (termasuk Sakit Pribadi):**
   - Isi **Alasan** dengan jelas.
   - Unggah dokumen pendukung pada kolom lampiran (format `.pdf`, `.jpg`, `.jpeg`, `.png`, `.doc`, `.docx`). Khusus **Izin Sakit**, **Surat Keterangan Dokter wajib dilampirkan** dan izin sakit **tidak memotong** kuota Cuti Tahunan Anda.
6. Ketuk **Kirim Pengajuan**. Setelah terkirim, Anda dapat langsung menekan **Download Form Cuti (PDF)** untuk pengajuan cuti atau **Lihat Surat** untuk memeriksa lampiran.

---

## Bab 7: Slip Kehadiran (`/mobile/slip`)

1. Buka **Menu Cepat Pegawai > Slip Kehadiran**.
2. Pilih bulan pada deretan tombol di atas (tersedia 6 bulan terakhir).
3. Periksa dokumen slip yang memuat identitas pegawai, ringkasan **Hadir / Tepat / Telat / Izin**, daftar hadir harian, rata-rata keterlambatan, dan kolom tanda tangan Kepala Unit & Pegawai.
4. Ketuk tombol **Cetak Slip** untuk mencetak langsung atau menyimpan sebagai PDF melalui dialog cetak HP Anda.

---

## Bab 8: Kartu ID Pegawai (`/mobile/kartu-id`)

1. Buka **Menu Cepat Pegawai > Kartu ID** (atau dari menu **Profil > Kartu ID Pegawai**).
2. Gunakan pemilih tab **Depan**, **Belakang**, atau **2 Sisi** untuk melihat pratinjau kartu berstandar **CR80 (53,98 × 85,6 mm)**. Anda juga dapat mengetuk kartu atau tombol **Balik ke QR & Barcode** untuk membalik sisi kartu secara interaktif.
3. Periksa metadata kartu di bawah pratinjau (*Nomor kartu, Terbit, Dicetak, Barcode, Payload QR*).
4. Ketuk tombol **Download Kartu ID** untuk mengunduh berkas PDF 2 halaman (muka depan & belakang) yang siap cetak pada kartu PVC.

---

## Bab 9: QR Presensi (`/mobile/qr`)

1. Buka **Menu Cepat Pegawai > QR Presensi** (atau dari **Profil > QR Presensi**).
2. Halaman menampilkan **QR Code** besar yang payload-nya identik dengan QR pada Kartu ID Anda, beserta **Barcode 1D** di bagian bawah sebagai cadangan pemindaian.
3. Tunjukkan layar HP ini kepada petugas atau perangkat pemindai/kios sekolah saat melakukan presensi di pos/gerbang unit.

---

## Bab 10: Akademik — Jadwal, Kelas & Siswa (`/mobile/akademik`)

Menu ini tersedia di bagian **Akademik & Kesiswaan** pada Beranda untuk melihat penugasan mengajar Anda:
1. **Tab Jadwal Saya:** Menampilkan jadwal mengajar Anda dikelompokkan per hari (Senin–Sabtu) dengan penanda **Hari Ini**, nama mata pelajaran, kelas, ruangan, dan jam pelajaran.
2. **Tab Kelas & Mapel:** Menampilkan daftar kelas yang Anda ampu (dilengkapi lencana **Wali Kelas** dan/atau **Guru Mapel**) serta daftar mata pelajaran yang Anda ampu. Ketuk tombol **Siswa** pada suatu kelas untuk langsung menyaring daftar siswa kelas tersebut.
3. **Tab Siswa:** Memungkinkan Anda mencari nama siswa atau NIS, memfilter berdasarkan kelas ampuhan, serta melihat status aktif dan kontak orang tua/wali siswa.

---

## Bab 11: Jurnal Mengajar (`/mobile/jurnal-mengajar`)

Sistem mendeteksi otomatis peran akademik Anda (Guru Mapel saja, Wali Kelas saja, atau Peran Ganda keduanya).

1. **Tab Jurnal Mapel:**
   - Pilih tanggal pada pemilih tanggal. Jadwal mengajar Anda pada hari tersebut akan tampil otomatis.
   - Ketuk jadwal untuk mengisi jurnal (**Quick fill**). Sistem menarik otomatis ringkasan absensi siswa jika absensi mapel hari itu sudah diisi.
   - Isi **Status Pelaksanaan** (`Terlaksana`, dll.), **Topik/Materi**, **Kegiatan & Metode**, **Capaian Pembelajaran**, **Catatan/Kendala**, dan unggah maksimal **2 foto dokumentasi** (otomatis dikompres ringan).
   - Jika menggantikan guru lain yang berhalangan, gunakan tombol **Jurnal Manual / Guru Pengganti (Inval)** dan pilih nama guru yang digantikan.
2. **Tab Jurnal Wali Kelas:**
   - Centang **Kegiatan Pembiasaan / Harian Kelas**, tulis **Ringkasan Kondisi & Suasana Kelas**, tambahkan **Catatan Khusus Siswa** (apresiasi, pembinaan, kesehatan, dll.) bila perlu, lalu ketuk **Simpan Jurnal Wali Kelas**.
   - Jika Kepala Sekolah telah memberikan catatan pembinaan, kotak **Catatan Kepala Sekolah** akan tampil di bagian atas form.
3. **Tab Riwayat & Cetak Pribadi:**
   - Filter riwayat berdasarkan periode (*Harian, Mingguan, Bulanan, Semester Ganjil/Genap*), jenis jurnal, dan kelas.
   - Ketuk tombol **Word** atau **PDF** untuk melihat pratinjau dokumen dan mengunduh laporan jurnal pribadi Anda.

---

## Bab 12: Absensi / Kehadiran Siswa (`/mobile/kehadiran-siswa`)

1. Buka **Akademik & Kesiswaan > Absensi Siswa**.
2. Jika Anda merangkap **Wali Kelas** dan **Guru Mapel**, pilih mode absensi di bagian paling atas: **Wali Kelas** (absensi harian kelas) atau **Guru Mapel** (per sesi mata pelajaran).
3. **Tab Input Kehadiran:**
   - Pilih kelas/jadwal dan **Tanggal Absensi**.
   - Secara bawaan seluruh siswa aktif tercentang **Hadir (H)** agar input lebih cepat. Anda cukup mengetuk status **S** (Sakit), **I** (Izin), atau **A** (Alpa) pada siswa yang tidak hadir, atau gunakan tombol cepat **Semua Hadir** / **Kosongkan**.
   - Anda dapat beralih antara **Mode Tabel** dan **Mode Kartu**, serta mengetuk ikon catatan pada nama siswa untuk menulis keterangan (misalnya surat sakit).
   - Ketuk tombol simpan untuk merekam kehadiran siswa (data langsung terhubung dengan Jurnal Mengajar).
4. **Tab Rekap & Unduh:**
   - Pilih periode (*Harian, Mingguan, Bulanan, Semester Ganjil, Semester Genap*), lalu ekspor rekap kehadiran siswa ke format **Excel**, **Word**, atau **PDF**.

---

## Bab 13: Piket Gerbang (`/mobile/piket-gerbang`)

1. Buka **Akademik & Kesiswaan > Piket Gerbang**.
2. **Tab Catat Log:** Jika Anda terjadwal piket gerbang pada hari berjalan, pilih **Kategori Log** (*Siswa Terlambat, Izin Keluar, Izin Masuk, Kejadian Harian*), pilih siswa (dan menit keterlambatan bila terlambat), isi **Keterangan / Alasan** dan **Tindak Lanjut**, lalu ketuk **Simpan Catatan Gerbang**.
3. **Tab Jadwal Saya:** Melihat hari, shift, jam mulai–selesai, dan catatan pos gerbang penugasan piket Anda.
4. **Tab Riwayat:** Melihat daftar catatan piket gerbang yang telah direkam di unit sekolah Anda.

---

## Bab 14: Profil Pegawai & Pengaturan (`/mobile/profil`)

Ketuk ikon **Profil** di ujung kanan *bottom bar* atau foto avatar di kanan atas:
1. **Foto & Identitas Pegawai:** Ketuk ikon kamera pada avatar atau tombol **Ganti Foto / Tambah Foto** (serta **Hapus Foto** jika ingin menghapus) untuk memperbarui foto profil resmi.
2. **Metadata & Jam Kerja Global:** Melihat status akun aktif, jenis kepegawaian, NIY, unit sekolah, batas presensi, dan tabel jadwal Jam Kerja Global.
3. **Menu Pengelolaan Akun:**
   - **Ubah data pribadi:** Mengedit nama, nomor HP, email, alamat, tempat & tanggal lahir.
   - **Data pribadi:** Membuka rincian biodata, pendidikan asal, dan tanggal masuk.
   - **Kartu ID Pegawai** & **QR Presensi:** Pintasan cepat ke halaman kartu dan kode QR.
   - **Pendaftaran Scan Wajah:** Memeriksa status biometrik wajah terdaftar atau mendaftar ulang.
   - **Tampilan:** Mengatur **Tema Aplikasi** (Terang/Gelap & warna aksen) serta **Ukuran font** (*Kecil, Normal, Besar, Sangat besar*).
   - **Ubah password:** Mengganti kata sandi akun Anda secara mandiri.
   - **Logout:** Keluar dari sesi akun di HP dengan dialog konfirmasi **Ya, Keluar**.
