# Panduan Penggunaan Website SIMPEG Versi Mobile — Role Kepala Sekolah

**Sistem:** SIMPEG (Sistem Informasi Kepegawaian & Presensi) — Yayasan Islam Attin  
**Perangkat Sasaran:** Ponsel Pintar (Android / iOS) dengan tampilan Mobile (`390×844 px`)  
**Role Pengguna:** Kepala Sekolah (`Kepala Sekolah` — Pimpinan Unit Sekolah)

---

## Daftar Isi
1. Akses Website, Pemasangan PWA & Login Pimpinan Unit
2. Beranda Mobile Kepala Sekolah & Navigasi Bawah
3. Persetujuan Izin & Cuti Pegawai (Verifikasi Tahap 1)
4. Monitoring Kehadiran Pegawai Unit (Live)
5. Pengelolaan Laporan Rahasia Sekolah Aman
6. Supervisi & Rekap Jurnal Mengajar Guru
7. Monitoring Akademik: Jadwal, Kelas & Data Siswa Unit
8. Monitoring & Rekap Absensi Siswa Seluruh Kelas
9. Pengaturan Jadwal & Log Piket Gerbang Unit
10. Layanan Mandiri Pimpinan (Presensi, Riwayat, Slip, Izin/Cuti, Kartu ID, QR & Profil)
11. Beralih ke Portal Unit Penuh (Mode Mobile Drawer)

---

## Bab 1: Akses & Login Kepala Sekolah di HP

1. Buka browser HP (Chrome/Safari) lalu kunjungi alamat website resmi SIMPEG sekolah Anda.
2. Pada tampilan mobile **Masuk ke Akun**, masukkan **Username**, **NIY**, atau **Email Dinas** milik akun Kepala Sekolah.
3. Masukkan **Kata Sandi** Anda (ketuk ikon mata untuk memeriksa input, centang **Ingat saya** agar sesi di HP tetap aktif).
4. Ketuk tombol **Masuk ke SIMPEG**. Sistem otomatis mengenali role **Kepala Sekolah** dan mengarahkan Anda ke tampilan khusus pimpinan unit di `/mobile/home`.

> **Catatan:**  
> Akun Kepala Sekolah secara otomatis terkunci pada **unit sekolahnya sendiri** (misalnya TKIT, SDIT, SMPIT, atau SMAIT Attin Sumbar), sehingga seluruh data pegawai, siswa, jurnal, dan pengajuan izin yang tampil merupakan data unit yang Anda pimpin.

---

## Bab 2: Beranda Mobile Kepala Sekolah (`/mobile/home`)

Beranda Kepala Sekolah memadukan **kendali pimpinan unit** dengan **layanan presensi pribadi**:
1. **Header Identitas Pimpinan:** Menampilkan sapaan pimpinan unit, nama lengkap beserta gelar, NIY, lencana role **Kepala Sekolah**, dan unit kerja.
2. **Kartu Utama Presensi Hari Ini:** Jam digital waktu server resmi, status presensi pribadi Kepala Sekolah, dan tombol **Ambil Presensi Sekarang**.
3. **Pengumuman:** Pengumuman resmi terbaru dari Superadmin Yayasan.
4. **Menu Manajemen Kepala Sekolah (Kartu Khusus Pimpinan):**
   - Jika terdapat pengajuan izin/cuti guru yang menunggu persetujuan, muncul banner peringatan kuning **"[N] permohonan izin/cuti menunggu"** lengkap dengan tombol cepat **Tinjau >**.
   - Pintasan grid menuju: **Persetujuan Izin**, **Monitoring Presensi**, **Sekolah Aman**, **Jurnal Guru**, dan **Portal Desktop** (untuk membuka halaman manajemen master unit).
5. **Akademik & Kesiswaan (Monitoring Unit):** Pintasan ke **Jadwal & Kelas**, **Jurnal Mengajar**, **Absensi Siswa**, dan **Piket Gerbang**.
6. **Menu Cepat Pegawai & Bottom Bar:** Berisi **Presensi**, **Riwayat**, **Izin/Cuti**, **Slip**, **Kartu ID**, **QR Presensi**, serta 5 tombol tetap pada *Bottom Bar* (**Beranda, Riwayat, Presensi, Izin/Cuti, Profil**).

---

## Bab 3: Persetujuan Izin & Cuti Pegawai (`/mobile/persetujuan-izin`)

Kepala Sekolah bertugas sebagai **Approver Tahap 1** untuk seluruh permohonan izin dan cuti guru/pegawai di unitnya.

1. Dari Beranda, ketuk kartu **Persetujuan Izin** (atau tombol **Tinjau** pada banner pengingat kuning).
2. Gunakan kolom pencarian untuk mencari **nama pegawai, NIY, atau jenis izin**, dan gunakan tab filter status: **Semua**, **Menunggu**, **Disetujui**, atau **Ditolak**.
3. Pada setiap kartu permohonan:
   - Periksa identitas pemohon, jenis izin/cuti, periode tanggal, durasi hari kerja, serta alasan.
   - Jika ada lampiran surat (misalnya surat dokter), ketuk **Lihat Surat** untuk meninjau dokumen.
   - Untuk pengajuan jenis Cuti, Anda juga dapat mengetuk tombol unduh **Formulir Permohonan Cuti (PDF)** resmi.
4. Untuk menindaklanjuti pengajuan berstatus **Menunggu Kepsek (1/2)**:
   - Ketuk **Setujui** untuk menyetujui pada Tahap 1 — status otomatis berubah menjadi **Menunggu Superadmin (2/2)** dan diteruskan ke Superadmin untuk persetujuan final.
   - Ketuk **Tolak** apabila permohonan ditolak pada Tahap 1 — proses berhenti dan pemohon menerima status **Ditolak**.

---

## Bab 4: Monitoring Kehadiran Pegawai Unit (`/mobile/admin-monitoring`)

1. Ketuk menu **Monitoring Presensi** pada bagian **Menu Manajemen Kepala Sekolah**.
2. Kartu ringkasan di bagian atas menampilkan 4 KPI real-time unit Anda: **Total**, **Hadir**, **Telat**, dan **Belum**.
3. Gunakan kotak pencarian (**Cari nama guru / NIY…**) atau geser tab filter **Semua**, **Hadir**, **Terlambat**, **Izin/Cuti**, dan **Belum**.
4. Setiap baris daftar menampilkan foto/inisial pegawai, nama, jabatan, NIY, lencana status (*Tepat Waktu*, *Terlambat Xm*, *Izin / Cuti*, *Tanpa Keterangan*, atau *Belum Hadir*), serta jam masuk tercatat.

---

## Bab 5: Sekolah Aman — Penanganan Laporan Rahasia (`/mobile/sekolah-aman`)

Halaman **Sekolah Aman** bersifat **sangat rahasia** dan di level unit hanya dapat diakses oleh **Kepala Sekolah** (Admin Unit dan Guru tidak memiliki akses).

1. Ketuk **Sekolah Aman** di Menu Manajemen Kepala Sekolah (badge angka merah menunjukkan jumlah laporan **mendesak** atau **baru**).
2. **Tab Laporan:**
   - Saring laporan berdasarkan kata kunci kode tiket/lokasi, kategori (*Perundungan, Kekerasan Fisik/Psikis/Seksual, Siber, Diskriminasi*), status, tingkat urgensi, atau rentang tanggal.
   - Ketuk satu laporan untuk membuka panel detail, meninjau kronologi dan bukti lampiran, mengubah status (**Masuk → Diverifikasi → Ditangani → Selesai / Tidak Terbukti**), serta mengisi **Catatan Internal** (khusus pimpinan) dan **Catatan Publik** (dapat dilihat pelapor via kode tiket) lalu simpan.
3. **Tab Rekap:** Melihat statistik jumlah laporan per kategori, status, lokasi kejadian, dan bulan, serta mengekspor laporan ke Excel atau PDF.
4. **Tab Setelan:** Mengelola daftar lokasi sekolah, pesan sambutan portal publik `/lapor-sekolah-aman`, dan mengunduh **QR Code** untuk dipasang di area sekolah agar warga sekolah dapat melapor secara aman.

---

## Bab 6: Supervisi & Rekap Jurnal Mengajar Guru (`/mobile/supervisi-jurnal`)

1. Ketuk **Jurnal Guru** di Menu Manajemen Kepala Sekolah.
2. Atur **Periode** (*Harian, Mingguan, Bulanan, Semester Ganjil, Semester Genap, atau Kustom*) dan buka panel filter (*Jenis Jurnal, Guru, Kelas, Mapel, Capaian, Status Pelaksanaan, Status Supervisi*) bila diperlukan.
3. Gunakan 3 tampilan utama:
   - **Jurnal Masuk:** Daftar seluruh jurnal mata pelajaran dan jurnal harian wali kelas. Ketuk salah satu jurnal untuk membaca detail materi, melihat foto dokumentasi, dan menuliskan **Catatan Pembinaan Kepala Sekolah**. Anda juga dapat mencentang beberapa jurnal sekaligus untuk memberi **Catatan Pembinaan Massal**.
   - **Belum Mengisi:** Menampilkan daftar jadwal pelajaran yang sudah lewat/berjalan tetapi belum diisi jurnalnya oleh guru bersangkutan.
   - **Kepatuhan Guru:** Menampilkan persentase kepatuhan pengisian jurnal per guru lengkap dengan jumlah sesi wajib, terisi, dan terlewat.
4. Gunakan tombol ekspor (**Excel**, **Word**, atau **PDF**) untuk mengunduh laporan supervisi & kepatuhan jurnal unit.

---

## Bab 7: Monitoring Akademik Unit (`/mobile/akademik`)

Berbeda dari akun Guru biasa yang hanya melihat kelas/jadwal pribadi, akun Kepala Sekolah pada menu **Jadwal & Kelas** otomatis menampilkan **seluruh kelas, jadwal mengajar, mata pelajaran, dan siswa** di unitnya:
1. **Tab Jadwal:** Melihat seluruh jadwal pelajaran unit per hari beserta nama guru pengajar dan kelasnya.
2. **Tab Kelas & Mapel:** Melihat seluruh kelas aktif unit beserta nama Wali Kelas dan jumlah siswa, serta pintasan langsung **Presensi** dan **Siswa** per kelas.
3. **Tab Siswa:** Mencari dan menyaring seluruh siswa unit berdasarkan kelas, nama, atau NIS.

---

## Bab 8: Monitoring & Rekap Absensi Siswa (`/mobile/kehadiran-siswa`)

1. Ketuk **Absensi Siswa** di bagian Akademik & Kesiswaan.
2. Pada akun Kepala Sekolah, tampilan langsung terbuka pada tab **Pantau Kelas Unit**:
   - Pilih periode (*Harian, Mingguan, Bulanan, Semester Ganjil, Semester Genap*), mode absensi (*Semua Mode, Harian Wali Kelas, Per Mata Pelajaran*), atau cari nama kelas/wali kelas/siswa tidak hadir.
   - Lihat KPI agregat **Kehadiran Rata-rata Unit (%)**, jumlah kelas yang sudah input (`X/Y kelas`), total **H / S / I / A** siswa unit, dan rincian kartu per kelas.
   - Ketuk **Lihat Rekap & Unduh Kelas [Nama Kelas]** pada kartu kelas untuk membuka tab **Rekap & Unduh** dan mengekspor laporan absensi siswa ke **Excel**, **Word**, atau **PDF**.

---

## Bab 9: Piket Gerbang — Atur Jadwal & Pantau Log (`/mobile/piket-gerbang`)

1. Ketuk **Piket Gerbang** di bagian Akademik & Kesiswaan.
2. **Tab Atur Jadwal:** Khusus Kepala Sekolah/Admin/Superadmin, tersedia panel **Pengaturan Jadwal Piket Unit**:
   - Ketuk **+ Atur Jadwal**.
   - Pilih **Guru / Pegawai Bertugas**, pilih hari tugas (mendukung banyak hari sekaligus dengan pintasan **Sen–Jum** atau **Sen–Sab**), atur **Shift** (*Pagi, Siang/Pulang, Sehari Penuh*), jam mulai–selesai, dan catatan pos gerbang, lalu simpan.
3. **Tab Catat Log & Tab Riwayat:** Jika Kepala Sekolah juga terjadwal piket hari itu, dapat mencatat log gerbang; selain itu dapat memantau seluruh riwayat keterlambatan siswa, izin keluar/masuk, dan kejadian harian di tab **Riwayat**.

---

## Bab 10: Layanan Mandiri Pimpinan

Sebagai pegawai aktif unit, Kepala Sekolah tetap memiliki akses penuh ke seluruh layanan mandiri pegawai (alur sama dengan panduan Guru/Pegawai):
- **Presensi Mandiri (`/mobile/presensi`):** Verifikasi geofence, waktu server, pendaftaran wajah 3 tahap, dan presensi wajah/QR harian.
- **Riwayat (`/mobile/riwayat`) & Slip Kehadiran (`/mobile/slip`):** Pantau kehadiran pribadi dan cetak slip bulanan.
- **Izin/Cuti Pribadi (`/mobile/izin-cuti`):** Ajukan izin/cuti pribadi dan unduh Form Cuti PDF resmi.
- **Kartu ID (`/mobile/kartu-id`) & QR Presensi (`/mobile/qr`):** Pratinjau 2 sisi kartu PVC, unduh PDF CR80, dan kode QR presensi.
- **Profil (`/mobile/profil`):** Edit foto & biodata, pendaftaran scan wajah, tema & ukuran huruf, ubah password, serta **Logout**.

---

## Bab 11: Beralih ke Portal Unit Penuh (Mode Mobile Drawer)

Untuk kebutuhan manajemen data induk akademik yang tidak dilakukan di menu ringkas mobile (seperti menambah/mengubah master **Kelas**, **Mata Pelajaran**, **Jadwal Pelajaran**, atau **Data Siswa**):
1. Dari **Beranda**, ketuk tombol **Portal Desktop** di kartu **Menu Manajemen Kepala Sekolah** (atau melalui **Profil > Buka Portal Desktop Penuh**).
2. Di layar HP, portal akan tampil responsif dengan tombol **garis tiga (Hamburger)** di pojok kiri atas untuk membuka **Menu Drawer**.
3. Pada *drawer*, Anda dapat mengakses **Dashboard**, **Akademik (Kelas, Mata Pelajaran, Jadwal Pelajaran, Jurnal Mengajar)**, **Kesiswaan (Data Siswa, Kehadiran Siswa, Sekolah Aman)**, **Piket Gerbang**, **Monitoring Presensi**, dan **Persetujuan Izin/Cuti**.
4. Untuk kembali ke tampilan aplikasi mobile yang ringkas, ketuk tombol **Kembali ke Tampilan Mobile** di bagian bawah menu *drawer* atau pada banner biru di atas halaman Dashboard.
