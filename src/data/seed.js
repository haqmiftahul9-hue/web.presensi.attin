// Single source of truth Attin Smartschool System.
// Empat unit terdaftar: TK 1 + SD 18 + SMP 2 + SMA 2 (total 23 pegawai).
// Unit SD menggunakan data resmi 18 guru, pegawai TU/operator, dan kepala sekolah.
//
// Unit TIDAK lagi menyimpan jam masuk/pulang sendiri: jam kerja bersifat global
// per hari (Senin-Kamis 07:10-16:00, Jumat 07:10 tanpa batas pulang, Sabtu
// 07:30-13:00) dan dibaca dari data/jamKerja.js.

import {
  calculateAttendanceStatus, jamKerjaRules, jamKeMenit, JAM_MASUK_SENIN_KAMIS,
} from './jamKerja.js'

export const UNITS = [
  { id: 'tk', kode: 'UNT-TK-01', nama: 'TKIT Attin Sumbar', alamat: 'Jl. Cendekia No. 41', radius: 50, total: 2, hadir: 2, icon: 'child_care', latitude: -6.28945, longitude: 106.79234, geofenceActive: true },
  { id: 'sd', kode: 'UNT-SD-02', nama: 'SDIT Attin Sumbar', alamat: 'Jl. Cendekia No. 43, Cilandak', radius: 75, total: 18, hadir: 18, icon: 'school', latitude: -6.28955, longitude: 106.79244, geofenceActive: true },
  { id: 'smp', kode: 'UNT-SMP-03', nama: 'SMPIT Attin Sumbar', alamat: 'Jl. Cendekia No. 45', radius: 50, total: 2, hadir: 2, icon: 'school', latitude: -6.28965, longitude: 106.79254, geofenceActive: true },
  { id: 'sma', kode: 'UNT-SMA-04', nama: 'SMAIT Attin Sumbar', alamat: 'Jl. Cendekia No. 47', radius: 80, total: 2, hadir: 1, icon: 'school', latitude: -6.28975, longitude: 106.79264, geofenceActive: true },
]

// Field `foto` dibaca lewat cardPhotoOf() (dipakai Cetak Kartu ID dan modul
// mobile). Pegawai yang fotonya belum lengkap tetap bisa login dan presensi —
// komponen hanya jatuh ke inisial bila foto kosong.
export const STAFF = [
  { id: 1, niy: '049005069', name: 'Erianto, S.Ag, M.Pd.I', role: 'Guru PAI', unitId: 'smp', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: 'https://lh3.googleusercontent.com/aida-public/AB6AXuC-MXuXRJ1EkWzJfim-TRUn9IhLY4FXRcPPOKetAaBGaR0u1mXy0qUOI_BpbYA1kMEDTU0QXAELQtN9SS9yUyIprZfrmP-2ylcZFGaU4J6mevGOdNZpcD7Os20qPRgstQAMVYBmXD_SWIFMuTUF_-cxXaQMSJDc8cLOvemGLZ4fZ4tpqXETOfHJ9V3Ha1gTOXyP54p21_TqTb6iYUYVOt2GhPChIN_619NWaWfGc3GV1xmeFg-b_XvH', pendidikanAsal: 'UIN Imam Bonjol', nomorIdentitas: '3174012345678901', kontak: '081234567890', email: 'erianto@simpres.sch.id', gelar: 'S.Ag, M.Pd.I', tempatLahir: 'Jakarta', tanggalLahir: '1985-01-01', jenisKelamin: 'Laki-laki', agama: 'Islam', alamat: 'Jl. Cendekia No. 45, Jakarta Selatan', statusPegawai: 'Guru Tetap Yayasan', tanggalMasuk: '2005-01-01', pendTerakhir: 'S2 Pendidikan Islam', jurusan: 'Pendidikan Agama Islam', npwp: '12.345.678.9-012.000', bpjsKesehatan: '1234567890', bpjsKetenagakerjaan: '0987654321', rekeningBank: 'BCA - 1234567890', namaRekening: 'Erianto, S.Ag, M.Pd.I' },
  { id: 5, niy: '029011052', name: 'Irmawati, S.Pd', role: 'Guru Sentra', unitId: 'tk', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAErGf59KRZdYfRNLNdlmpkXGa5j9VodsvW9IRQifB4TyvBErE96-O2fTll8QeORfSkrgDLyPkcihNMjYS_IL9StJ5CvC00HjvGar8zzdcML9dpnx7Ft2Bgq-D7lHmiNgnpfC82SZnpRh2R3bfWtaVGD9h5-Po7Hv8UaCWaRqjnPJCYF66Rtoj1Ahmp8uuJ7IFyUljXKmHGpz45QoRdfwL745jycsBIuVyPh7yQ1t__vwUZQRwXIJO2', pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '3174012345678905', kontak: '081234567894', email: 'irmawati@simpres.sch.id', gelar: 'S.Pd', tempatLahir: 'Jakarta', tanggalLahir: '1995-05-25', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Cendekia No. 41', statusPegawai: 'Guru Magang', tanggalMasuk: '2018-05-01', pendTerakhir: 'S1 Pendidikan Anak Usia Dini', jurusan: 'PAUD', npwp: '12.345.678.9-012.004', bpjsKesehatan: '1234567894', bpjsKetenagakerjaan: '0987654325', rekeningBank: 'BCA - 1234567894', namaRekening: 'Irmawati, S.Pd' },
  { id: 6, niy: '029012056', name: 'Risa Fadillah, S.Pd', role: 'Guru Biologi & Laboran', unitId: 'sma', status: 'Nonaktif', masuk: null, method: null, lateMinutes: 0, foto: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAbu7OLsBLkoyJ8OZpawNAqI7xd451RkNs9K0c_yDYsZnHJbbwwxMZAW-C1LJNc3Z0Q9sIGpEf77y0K6jOxaQyIjfR-PCKwr9Q45Y4lRqtPsIRPtUOBSp001rUNcpuo_fAxRf0zOckiHZqHBnoQRi-wrohmT-PbS_RcSHEDza_AHB445QyPvtomv5dzBtxuTuQy1IOQwv3syqjpre3Zl0SCanOmnRGl2o2NMV5JQ44Vc5CuQ6f6bVRv', pendidikanAsal: 'Universitas Andalas', nomorIdentitas: '3174012345678906', kontak: '081234567895', email: 'risa@simpres.sch.id', gelar: 'S.Pd', tempatLahir: 'Jakarta', tanggalLahir: '1982-06-15', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Cendekia No. 47', statusPegawai: 'Guru Kontrak', tanggalMasuk: '2008-01-01', pendTerakhir: 'S1 Biologi', jurusan: 'Biologi', npwp: '12.345.678.9-012.005', bpjsKesehatan: '1234567895', bpjsKetenagakerjaan: '0987654326', rekeningBank: 'BRI - 1234567895', namaRekening: 'Risa Fadillah, S.Pd' },
  { id: 8, niy: '049023183', name: 'Silvana Monica, S.Ak', role: 'Staf Administrasi', unitId: 'sma', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, outsideRadius: false, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '3174012345678908', kontak: '081234567897', email: 'silvana@simpres.sch.id', gelar: 'S.Ak', tempatLahir: 'Jakarta', tanggalLahir: '1989-08-30', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Cendekia No. 47', statusPegawai: 'Pegawai Tetap Yayasan', tanggalMasuk: '2014-08-01', pendTerakhir: 'S1 Akuntansi', jurusan: 'Akuntansi', npwp: '12.345.678.9-012.007', bpjsKesehatan: '1234567897', bpjsKetenagakerjaan: '0987654328', rekeningBank: 'Mandiri - 1234567897', namaRekening: 'Silvana Monica, S.Ak' },
  { id: 13, niy: '019001014', name: 'Dra. Hj. Nurhasanah, M.Pd', role: 'Kepala Sekolah', unitId: 'smp', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, kontak: '081234567814', email: 'kepala.smp@simpres.sch.id', gelar: 'M.Pd', jenisKelamin: 'Perempuan', statusPegawai: 'Pegawai Tetap Yayasan' },
  { id: 14, niy: '019001015', name: 'Dr. Hendri Saputra, M.Pd', role: 'Kepala Sekolah', unitId: 'sma', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, kontak: '081234567815', email: 'kepala.sma@simpres.sch.id', gelar: 'M.Pd', jenisKelamin: 'Laki-laki', statusPegawai: 'Pegawai Tetap Yayasan' },
  { id: 15, niy: '019001016', name: 'Hj. Irmawati Rahayu, S.Pd', role: 'Kepala Sekolah', unitId: 'tk', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, kontak: '081234567816', email: 'kepala.tk@simpres.sch.id', gelar: 'S.Pd', jenisKelamin: 'Perempuan', statusPegawai: 'Pegawai Tetap Yayasan' },

  // ===== UNIT SD (SDIT Attin Sumbar) — 18 Pegawai Resmi =====
  // Format NIY 9 digit: [02: SD][17: Tahun Yayasan][YY: Tahun Masuk][001..018]
  { id: 101, niy: '021717001', name: 'Yulmaidar, S.Pd', role: 'Kepala Sekolah', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '1377014101780001', kontak: '081267001001', email: 'yulmaidar@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Pariaman', tanggalLahir: '1978-05-14', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Soekarno Hatta No. 12, Pariaman', statusPegawai: 'Pegawai Tetap Yayasan', tanggalMasuk: '2017-07-01', pendTerakhir: 'S1 Pendidikan Guru Sekolah Dasar', jurusan: 'PGSD', rekeningBank: 'BSI - 7100170001', namaRekening: 'Yulmaidar, S.Pd' },
  { id: 102, niy: '021719002', name: 'Mega Puspa Rina, S.Pd', role: 'Pegawai TU', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '1377014503930002', kontak: '081267001002', email: 'mega.puspa@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Padang', tanggalLahir: '1993-03-15', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Diponegoro No. 21, Pariaman', statusPegawai: 'Pegawai Tetap Yayasan', tanggalMasuk: '2019-07-01', pendTerakhir: 'S1 Administrasi Pendidikan', jurusan: 'Administrasi Pendidikan', rekeningBank: 'BSI - 7100190002', namaRekening: 'Mega Puspa Rina, S.Pd' },
  { id: 103, niy: '021722003', name: 'Gea Ovitriyani, S.Pd', role: 'Pegawai TU', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Bung Hatta', nomorIdentitas: '1377014808970003', kontak: '081267001003', email: 'gea.ovitriyani@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Padang Pariaman', tanggalLahir: '1997-08-08', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Sudirman No. 8, Pariaman', statusPegawai: 'Pegawai Kontrak', tanggalMasuk: '2022-07-01', pendTerakhir: 'S1 Pendidikan Ekonomi', jurusan: 'Pendidikan Ekonomi', rekeningBank: 'BSI - 7100220003', namaRekening: 'Gea Ovitriyani, S.Pd' },
  { id: 104, niy: '021720004', name: 'Elisa Pitriani, S.Pd', role: 'Admin Unit', jabatanAsli: 'Operator/Pegawai', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'STKIP PGRI Sumatera Barat', nomorIdentitas: '1377014411940004', kontak: '081267001004', email: 'elisa.pitriani@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Pariaman', tanggalLahir: '1994-11-04', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Imam Bonjol No. 17, Pariaman', statusPegawai: 'Pegawai Tetap Yayasan', tanggalMasuk: '2020-07-01', pendTerakhir: 'S1 Pendidikan Informatika', jurusan: 'Pendidikan Informatika', rekeningBank: 'BSI - 7100200004', namaRekening: 'Elisa Pitriani, S.Pd' },
  { id: 105, niy: '021719005', name: 'Safira Martin, S.Pd', role: 'Guru Kelas 1', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '1377015004920005', kontak: '081267001005', email: 'safira.martin@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Bukittinggi', tanggalLahir: '1992-04-10', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Ahmad Yani No. 5, Pariaman', statusPegawai: 'Guru Tetap Yayasan', tanggalMasuk: '2019-07-01', pendTerakhir: 'S1 Pendidikan Guru Sekolah Dasar', jurusan: 'PGSD', rekeningBank: 'BSI - 7100190005', namaRekening: 'Safira Martin, S.Pd' },
  { id: 106, niy: '021720006', name: 'Yesi Dania, S.Pd', role: 'Guru Kelas 2', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '1377015206930006', kontak: '081267001006', email: 'yesi.dania@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Pariaman', tanggalLahir: '1993-06-12', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Rohana Kudus No. 19, Pariaman', statusPegawai: 'Guru Tetap Yayasan', tanggalMasuk: '2020-07-01', pendTerakhir: 'S1 Pendidikan Guru Sekolah Dasar', jurusan: 'PGSD', rekeningBank: 'BSI - 7100200006', namaRekening: 'Yesi Dania, S.Pd' },
  { id: 107, niy: '021721007', name: 'Silfha Al Jannah, S.Pd', role: 'Guru Kelas 3', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'UIN Imam Bonjol Padang', nomorIdentitas: '1377015509950007', kontak: '081267001007', email: 'silfha.jannah@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Padang', tanggalLahir: '1995-09-15', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Syech Burhanuddin No. 3, Pariaman', statusPegawai: 'Guru Tetap Yayasan', tanggalMasuk: '2021-07-01', pendTerakhir: 'S1 Pendidikan Guru Madrasah Ibtidaiyah', jurusan: 'PGMI', rekeningBank: 'BSI - 7100210007', namaRekening: 'Silfha Al Jannah, S.Pd' },
  { id: 108, niy: '021723008', name: 'Rahayu Nuraisyah, S.Pd', role: 'Guru Kelas 4', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '1377015801980008', kontak: '081267001008', email: 'rahayu.nuraisyah@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Pariaman', tanggalLahir: '1998-01-18', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Pahlawan No. 24, Pariaman', statusPegawai: 'Guru Kontrak', tanggalMasuk: '2023-07-01', pendTerakhir: 'S1 Pendidikan Guru Sekolah Dasar', jurusan: 'PGSD', rekeningBank: 'BSI - 7100230008', namaRekening: 'Rahayu Nuraisyah, S.Pd' },
  { id: 109, niy: '021720009', name: 'Rima Melati, S.Pd', role: 'Guru Kelas 5', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Bung Hatta', nomorIdentitas: '1377016107910009', kontak: '081267001009', email: 'rima.melati@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Solok', tanggalLahir: '1991-07-21', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. M. Yamin No. 11, Pariaman', statusPegawai: 'Guru Tetap Yayasan', tanggalMasuk: '2020-07-01', pendTerakhir: 'S1 Pendidikan Guru Sekolah Dasar', jurusan: 'PGSD', rekeningBank: 'BSI - 7100200009', namaRekening: 'Rima Melati, S.Pd' },
  { id: 110, niy: '021718010', name: 'Aprilia Sri Wayhuni, S.Pd', role: 'Guru Kelas 6', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '1377016404900010', kontak: '081267001010', email: 'aprilia.wayhuni@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Padang', tanggalLahir: '1990-04-24', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Agus Salim No. 9, Pariaman', statusPegawai: 'Guru Tetap Yayasan', tanggalMasuk: '2018-07-01', pendTerakhir: 'S1 Pendidikan Matematika', jurusan: 'Pendidikan Matematika', rekeningBank: 'BSI - 7100180010', namaRekening: 'Aprilia Sri Wayhuni, S.Pd' },
  { id: 111, niy: '021722011', name: 'Nova Putri Ayu, S.Pd', role: 'Guru Tematik & Literasi', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'STKIP PGRI Sumatera Barat', nomorIdentitas: '1377016611960011', kontak: '081267001011', email: 'nova.putri@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Padang Pariaman', tanggalLahir: '1996-11-26', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. By Pass No. 14, Pariaman', statusPegawai: 'Guru Kontrak', tanggalMasuk: '2022-07-01', pendTerakhir: 'S1 Pendidikan Bahasa Indonesia', jurusan: 'Pendidikan Bahasa & Sastra Indonesia', rekeningBank: 'BSI - 7100220011', namaRekening: 'Nova Putri Ayu, S.Pd' },
  { id: 112, niy: '021723012', name: 'Bella Shantika, S.Pd', role: 'Guru Bahasa Inggris', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '1377016902970012', kontak: '081267001012', email: 'bella.shantika@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Payakumbuh', tanggalLahir: '1997-02-28', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Hamka No. 32, Pariaman', statusPegawai: 'Guru Kontrak', tanggalMasuk: '2023-07-01', pendTerakhir: 'S1 Pendidikan Bahasa Inggris', jurusan: 'Pendidikan Bahasa Inggris', rekeningBank: 'BSI - 7100230012', namaRekening: 'Bella Shantika, S.Pd' },
  { id: 113, niy: '021718013', name: 'Nasrul, S.Pd.I.Gr', role: 'Guru PAI', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'UIN Imam Bonjol Padang', nomorIdentitas: '1377011208880013', kontak: '081267001013', email: 'nasrul@sdit.attinsumbar.sch.id', gelar: 'S.Pd.I.Gr', tempatLahir: 'Padang Pariaman', tanggalLahir: '1988-08-12', jenisKelamin: 'Laki-laki', agama: 'Islam', alamat: 'Jl. Rasuna Said No. 6, Pariaman', statusPegawai: 'Guru Tetap Yayasan', tanggalMasuk: '2018-07-01', pendTerakhir: 'S1 Pendidikan Agama Islam (PPG)', jurusan: 'Pendidikan Agama Islam', rekeningBank: 'BSI - 7100180013', namaRekening: 'Nasrul, S.Pd.I.Gr' },
  { id: 114, niy: '021721014', name: 'Reni Defrianti, S.Pd', role: 'Guru Tahfidz', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'UIN Imam Bonjol Padang', nomorIdentitas: '1377014712940014', kontak: '081267001014', email: 'reni.defrianti@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Pariaman', tanggalLahir: '1994-12-07', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. M. Hatta No. 18, Pariaman', statusPegawai: 'Guru Tetap Yayasan', tanggalMasuk: '2021-07-01', pendTerakhir: 'S1 Ilmu Al-Quran & Tafsir', jurusan: 'Pendidikan Islam / Tahfidz', rekeningBank: 'BSI - 7100210014', namaRekening: 'Reni Defrianti, S.Pd' },
  { id: 115, niy: '021719015', name: 'Diana Mardatillah, S.Pd.GSD', role: 'Guru Kelas', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '1377015305910015', kontak: '081267001015', email: 'diana.mardatillah@sdit.attinsumbar.sch.id', gelar: 'S.Pd.GSD', tempatLahir: 'Padang', tanggalLahir: '1991-05-13', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Siti Manggopoh No. 27, Pariaman', statusPegawai: 'Guru Tetap Yayasan', tanggalMasuk: '2019-07-01', pendTerakhir: 'S1 Pendidikan Guru Sekolah Dasar', jurusan: 'PGSD', rekeningBank: 'BSI - 7100190015', namaRekening: 'Diana Mardatillah, S.Pd.GSD' },
  { id: 116, niy: '021720016', name: 'Budi Prabowo, S.Pd.Gr', role: 'Guru PJOK', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '1377011910900016', kontak: '081267001016', email: 'budi.prabowo@sdit.attinsumbar.sch.id', gelar: 'S.Pd.Gr', tempatLahir: 'Padang', tanggalLahir: '1990-10-19', jenisKelamin: 'Laki-laki', agama: 'Islam', alamat: 'Jl. Tuanku Imam Bonjol No. 41, Pariaman', statusPegawai: 'Guru Tetap Yayasan', tanggalMasuk: '2020-07-01', pendTerakhir: 'S1 Pendidikan Jasmani Kesehatan & Rekreasi (PPG)', jurusan: 'PJOK', rekeningBank: 'BSI - 7100200016', namaRekening: 'Budi Prabowo, S.Pd.Gr' },
  { id: 117, niy: '021725017', name: 'Shinta Harzona, S.Pd', role: 'Guru Seni Budaya', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'Universitas Negeri Padang', nomorIdentitas: '1377016003000017', kontak: '081267001017', email: 'shinta.harzona@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Pariaman', tanggalLahir: '2000-03-20', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Khatib Sulaiman No. 15, Pariaman', statusPegawai: 'Guru Magang', tanggalMasuk: '2025-01-06', pendTerakhir: 'S1 Pendidikan Seni Rupa', jurusan: 'Pendidikan Seni Budaya', rekeningBank: 'BSI - 7100250017', namaRekening: 'Shinta Harzona, S.Pd' },
  { id: 118, niy: '021725018', name: 'Tazkia Febrina, S.Pd', role: 'Guru Tahfidz & Kelas', unitId: 'sd', status: 'Aktif', masuk: null, method: null, lateMinutes: 0, foto: null, pendidikanAsal: 'UIN Imam Bonjol Padang', nomorIdentitas: '1377014202010018', kontak: '081267001018', email: 'tazkia.febrina@sdit.attinsumbar.sch.id', gelar: 'S.Pd', tempatLahir: 'Bukittinggi', tanggalLahir: '2001-02-14', jenisKelamin: 'Perempuan', agama: 'Islam', alamat: 'Jl. Kampung Baru No. 7, Pariaman', statusPegawai: 'Guru Magang', tanggalMasuk: '2025-01-06', pendTerakhir: 'S1 Pendidikan Agama Islam', jurusan: 'PAI / Tahfidz', rekeningBank: 'BSI - 7100250018', namaRekening: 'Tazkia Febrina, S.Pd' },
]

export const LEAVES = [
  {
    id: 1,
    staffId: 108,
    niy: '021723008',
    unitId: 'sd',
    jenis: 'Cuti Sakit',
    mulai: '2026-12-03',
    selesai: '2026-12-04',
    periode: '03 Des 2026 - 04 Des 2026',
    durasi: '2 Hari',
    durasiHari: 2,
    durasi_hari: 2,
    alasan: 'Demam tinggi dan radang tenggorokan, anjuran istirahat dokter 2 hari',
    keterangan: 'Demam tinggi dan radang tenggorokan, anjuran istirahat dokter 2 hari',
    lampiran: 'surat_keterangan_dokter_rahayu.pdf',
    lampiranUkuran: 1024 * 195,
    status: 'Disetujui',
    tahapApproval: 3,
    approvalKepsek: {
      status: 'Disetujui',
      approverName: 'Yulmaidar, S.Pd',
      approverRole: 'Kepala Sekolah',
      tanggal: '2026-12-03T06:45:00Z',
      catatan: 'Disetujui. Kelas 4A Al-Mulk digantikan sementara oleh Diana Mardatillah, S.Pd.GSD.',
    },
    approvalSuperadmin: {
      status: 'Disetujui',
      approverName: 'Bambang Hidayat, S.Kom',
      approverRole: 'Superadmin',
      tanggal: '2026-12-03T08:15:00Z',
      catatan: 'Disetujui penuh oleh Yayasan. Surat dokter terverifikasi.',
    },
    createdAt: '2026-12-03T06:10:00Z',
  },
  {
    id: 2,
    staffId: 103,
    niy: '021722003',
    unitId: 'sd',
    jenis: 'Izin Pribadi',
    mulai: '2026-12-08',
    selesai: '2026-12-08',
    periode: '08 Des 2026',
    durasi: '1 Hari',
    durasiHari: 1,
    durasi_hari: 1,
    alasan: 'Mengurus administrasi kependudukan keluarga di Disdukcapil Pariaman',
    keterangan: 'Mengurus administrasi kependudukan keluarga di Disdukcapil Pariaman',
    lampiran: '',
    lampiranUkuran: null,
    status: 'Disetujui',
    tahapApproval: 3,
    approvalKepsek: {
      status: 'Disetujui',
      approverName: 'Yulmaidar, S.Pd',
      approverRole: 'Kepala Sekolah',
      tanggal: '2026-12-07T14:20:00Z',
      catatan: 'Disetujui, tugas layanan TU dikoordinasikan bersama Mega Puspa Rina, S.Pd.',
    },
    approvalSuperadmin: {
      status: 'Disetujui',
      approverName: 'Bambang Hidayat, S.Kom',
      approverRole: 'Superadmin',
      tanggal: '2026-12-07T16:05:00Z',
      catatan: 'Disetujui Yayasan.',
    },
    createdAt: '2026-12-07T11:30:00Z',
  },
  {
    id: 3,
    staffId: 112,
    niy: '021723012',
    unitId: 'sd',
    jenis: 'Cuti Tahunan',
    mulai: '2026-12-14',
    selesai: '2026-12-15',
    periode: '14 Des 2026 - 15 Des 2026',
    durasi: '2 Hari',
    durasiHari: 2,
    durasi_hari: 2,
    alasan: 'Keperluan keluarga penting ke luar kota',
    keterangan: 'Keperluan keluarga penting ke luar kota',
    lampiran: 'surat_pengajuan_cuti_bella.pdf',
    lampiranUkuran: 1024 * 220,
    status: 'Menunggu Superadmin',
    tahapApproval: 2,
    approvalKepsek: {
      status: 'Disetujui',
      approverName: 'Yulmaidar, S.Pd',
      approverRole: 'Kepala Sekolah',
      tanggal: '2026-12-10T09:00:00Z',
      catatan: 'Disetujui tahap 1. Jadwal Bahasa Inggris dialihkan ke penugasan mandiri.',
    },
    approvalSuperadmin: {
      status: 'Menunggu',
      approverName: null,
      approverRole: 'Superadmin',
      tanggal: null,
      catatan: null,
    },
    createdAt: '2026-12-10T07:45:00Z',
  },
  {
    id: 4,
    staffId: 113,
    niy: '021718013',
    unitId: 'sd',
    jenis: 'Izin Dinas',
    mulai: '2026-12-15',
    selesai: '2026-12-15',
    periode: '15 Des 2026',
    durasi: '1 Hari',
    durasiHari: 1,
    durasi_hari: 1,
    alasan: 'Mengikuti Workshop Kurikulum Merdeka KKG PAI Tingkat Kota',
    keterangan: 'Mengikuti Workshop Kurikulum Merdeka KKG PAI Tingkat Kota',
    lampiran: 'surat_tugas_kkg_pai_nasrul.pdf',
    lampiranUkuran: 1024 * 280,
    status: 'Menunggu Kepsek',
    tahapApproval: 1,
    approvalKepsek: {
      status: 'Menunggu',
      approverName: null,
      approverRole: 'Kepala Sekolah',
      tanggal: null,
      catatan: null,
    },
    approvalSuperadmin: {
      status: 'Menunggu',
      approverName: null,
      approverRole: 'Superadmin',
      tanggal: null,
      catatan: null,
    },
    createdAt: '2026-12-10T10:15:00Z',
  },
  {
    id: 5,
    staffId: 107,
    niy: '021721007',
    unitId: 'sd',
    jenis: 'Cuti Menikah',
    mulai: '2026-12-02',
    selesai: '2026-12-04',
    periode: '02 Des 2026 - 04 Des 2026',
    durasi: '3 Hari',
    durasiHari: 3,
    durasi_hari: 3,
    alasan: 'Pernikahan sepupu keluarga di luar kota',
    keterangan: 'Pernikahan sepupu keluarga di luar kota',
    lampiran: '',
    lampiranUkuran: null,
    status: 'Ditolak',
    tahapApproval: 3,
    rejectedStage: 'kepsek',
    approvalKepsek: {
      status: 'Ditolak',
      approverName: 'Yulmaidar, S.Pd',
      approverRole: 'Kepala Sekolah',
      tanggal: '2026-12-01T10:30:00Z',
      catatan: 'Cuti menikah hanya diperuntukkan bagi pernikahan pegawai sendiri sesuai SK Yayasan. Untuk acara keluarga silakan ajukan Izin Pribadi.',
    },
    approvalSuperadmin: {
      status: 'Menunggu',
      approverName: null,
      approverRole: 'Superadmin',
      tanggal: null,
      catatan: null,
    },
    createdAt: '2026-12-01T08:00:00Z',
  },
]

// Kata sandi default untuk seluruh akun pegawai (role Guru/Pegawai) adalah
// NIY milik masing-masing pegawai. Akun pegawai TIDAK ber-wajibGantiSandi:
// setelah login guru langsung masuk ke aplikasi mobile. Pengguna tetap bisa
// mengganti sendiri lewat menu "Ubah password" di Profil.
export const ACCOUNT_STATUS_AKTIF = 'Aktif'
export const ACCOUNT_STATUS_NONAKTIF = 'Nonaktif'

// Superadmin TIDAK punya unit: ia oversee seluruh unit (unitId null = pusat).
// Role selain Superadmin selalu terikat ke satu unit sesuai akunnya.
//
// Field tambahan pada akun:
// - username  : nama_pengguna alternatif untuk login (NIY & email tetap berlaku).
// - password  : kata sandi awal akun ini; bila kosong, dipakai konstanta
//               INITIAL_ACCOUNT_PASSWORD milik auth store.
// - mustChangePassword : wajib mengganti kata sandi sebelum bisa memakai sistem.
// - demo      : akun bawaan untuk pengujian role/unit (ditampilkan di halaman login).
export const ADMIN_USERS = [
  { id: 1, name: 'Bambang Hidayat, S.Kom', niy: '019001001', email: 'bambang.h@simpres.sch.id', role: 'Superadmin', unitId: null, status: 'Aktif' },
  { id: 3, name: 'Reki Gusman, S.E.', niy: '029010036', email: 'reki.g@smp.rj.sch.id', role: 'Admin Unit', unitId: 'smp', status: 'Aktif' },
  { id: 4, name: 'Silvana Monica, S.Ak', niy: '049023183', email: 'silvana.m@simpres.sch.id', role: 'Superadmin', unitId: null, status: 'Aktif' },
  { id: 6, name: 'Marni Andayani, S.Kom', niy: '049066311', email: 'marni.a@smp.rj.sch.id', role: 'Petugas Presensi', unitId: 'smp', status: 'Aktif' },

  // ===== Akun default untuk pengujian (role & unit) =====
  // Superadmin: oversee semua unit, unit terpilih default "Semua Unit".
  { id: 7, name: 'Superadmin Pusat', niy: '019001007', username: 'superadmin', email: 'superadmin@simpres.sch.id', role: 'Superadmin', unitId: null, status: 'Aktif', password: 'superadmin1234!', mustChangePassword: false, demo: true },

  // Admin Unit: terkunci ke unit akunnya, tidak bisa melihat unit lain.
  { id: 8, name: 'Elisa Pitriani, S.Pd', niy: '021720004', username: 'adminsd1', email: 'adminsd1@simpres.sch.id', role: 'Admin Unit', unitId: 'sd', staffId: 104, status: 'Aktif', password: 'SDit@2026', mustChangePassword: false, demo: true, gelar: 'S.Pd' },
  { id: 10, name: 'Aisyah Putri, S.Pd', niy: '019001010', username: 'admintk', email: 'admintk@simpres.sch.id', role: 'Admin Unit', unitId: 'tk', status: 'Aktif', password: 'TKattin@2026', mustChangePassword: false, demo: true, gelar: 'S.Pd' },
  { id: 11, name: 'Reki Gusman, S.E.', niy: '019001011', username: 'adminsmp', email: 'adminsmp@simpres.sch.id', role: 'Admin Unit', unitId: 'smp', status: 'Aktif', password: 'SMPattin@2026', mustChangePassword: false, demo: true, gelar: 'S.E.' },
  { id: 12, name: 'Ilham Hidayat, S.Kom', niy: '019001012', username: 'adminsma', email: 'adminsma@simpres.sch.id', role: 'Admin Unit', unitId: 'sma', status: 'Aktif', password: 'SMAattin@2026', mustChangePassword: false, demo: true, gelar: 'S.Kom' },

  // Kepala Sekolah: mode mobile, persetujuan izin/cuti
  { id: 13, name: 'Yulmaidar, S.Pd', niy: '021717001', username: 'kepalasd', email: 'kepala.sd@simpres.sch.id', role: 'Kepala Sekolah', unitId: 'sd', staffId: 101, status: 'Aktif', password: 'KepalaSekolah@2026', mustChangePassword: false, demo: true, gelar: 'S.Pd' },
  { id: 14, name: 'Dra. Hj. Nurhasanah, M.Pd', niy: '019001014', username: 'kepalasmp', email: 'kepala.smp@simpres.sch.id', role: 'Kepala Sekolah', unitId: 'smp', status: 'Aktif', password: 'KepalaSekolah@2026', mustChangePassword: false, demo: true, gelar: 'M.Pd' },
  { id: 15, name: 'Dr. Hendri Saputra, M.Pd', niy: '019001015', username: 'kepalasma', email: 'kepala.sma@simpres.sch.id', role: 'Kepala Sekolah', unitId: 'sma', status: 'Aktif', password: 'KepalaSekolah@2026', mustChangePassword: false, demo: true, gelar: 'M.Pd' },
  { id: 16, name: 'Hj. Irmawati Rahayu, S.Pd', niy: '019001016', username: 'kepalatk', email: 'kepala.tk@simpres.sch.id', role: 'Kepala Sekolah', unitId: 'tk', status: 'Aktif', password: 'KepalaSekolah@2026', mustChangePassword: false, demo: true, gelar: 'S.Pd' },
]

export const INITIAL_LOGS = [
  { id: 1, time: '10 Des 2026, 09:05', actor: 'Yulmaidar, S.Pd', role: 'Kepala Sekolah', unitId: 'sd', action: 'Setujui Tahap 1', target: 'Cuti • Bella Shantika, S.Pd', desc: 'Persetujuan tahap 1 Cuti Tahunan 14–15 Des 2026' },
  { id: 2, time: '09 Des 2026, 08:15', actor: 'Elisa Pitriani, S.Pd', role: 'Admin Unit', unitId: 'sd', action: 'Sinkron', target: 'Data Pegawai • SDIT Attin Sumbar', desc: 'Pembaruan data 18 guru, pegawai TU, dan kepala sekolah SD' },
  { id: 3, time: '07 Des 2026, 16:05', actor: 'Bambang Hidayat, S.Kom', role: 'Superadmin', unitId: 'sd', action: 'Setujui', target: 'Izin • Gea Ovitriyani, S.Pd', desc: 'Setujui izin pribadi tanggal 08 Des 2026' },
  { id: 4, time: '03 Des 2026, 08:15', actor: 'Bambang Hidayat, S.Kom', role: 'Superadmin', unitId: 'sd', action: 'Setujui', target: 'Sakit • Rahayu Nuraisyah, S.Pd', desc: 'Verifikasi surat dokter & setujui cuti sakit 2 hari' },
  { id: 5, time: '01 Des 2026, 10:30', actor: 'Yulmaidar, S.Pd', role: 'Kepala Sekolah', unitId: 'sd', action: 'Tolak', target: 'Cuti • Silfha Al Jannah, S.Pd', desc: 'Penolakan cuti menikah untuk keluarga sesuai SK Yayasan' },
]

export const INITIAL_SETTINGS = {
  namaAplikasi: 'Attin Smartschool System',
  tagline: 'Sistem Presensi Kepegawaian Terpadu',
  logo: '/icons/logo-simpeg.png',
  logoPerUnit: {
    tk: null,
    sd: null,
    smp: null,
    sma: null,
  },
  namaYayasan: 'Yayasan Islam Attin Indonesia',
  emailSekretariat: 'sekretariat@attinsumbar.sch.id',
  alamatYayasan: 'Jl. Raya Cendekia No. 45, Jakarta Selatan',
  noWhatsapp: '+62 811-9876-5432',
  zonaWaktu: 'WIB',
  niy: {
    tahunBerdiriYayasan: '17',
    panjangNomorUrut: 3,
    kodeUnit: {
      tk: '01',
      sd: '02',
      smp: '03',
      sma: '04',
    },
  },
  presensi: {
    // ATURAN JAM KERJA GLOBAL — lihat data/jamKerja.js (sumber kebenaran).
    //   Senin - Kamis : jam masuk 07:10, jam pulang 16:00
    //   Jumat         : jam masuk 07:10, jam pulang bebas (tanpa batas minimal)
    //   Sabtu         : jam masuk 07:30, jam pulang 13:00
    // Field di bawah hanya disimpan agar data lama tidak rusak; presensi tidak
    // lagi membacanya — status selalu dihitung calculateAttendanceStatus().
    jamMasukDefault: '07:10',
    jamPulangDefault: '16:00',
    // Radius geofence default (meter)
    radiusGeofenceDefault: 50,
    // Aktif/nonaktif lokasi presensi
    lokasiAktif: true,
    // Radius geofence per unit (override)
    radiusGeofencePerUnit: {
      tk: 50,
      sd: 75,
      smp: 50,
      sma: 80,
    },
  },
  rekap: {
    // Format nomor laporan
    formatNomorLaporan: 'LPR/{UNIT}/{TAHUN}/{BULAN}/{URUT:04d}',
    // Prefix dokumen
    prefixDokumen: 'Attin Smartschool System',
    // Default periode laporan
    defaultPeriodeLaporan: 'Bulanan',
  },
  notifikasi: {
    // Aktifkan notifikasi email
    emailAktif: true,
    // Aktifkan notifikasi WhatsApp
    whatsappAktif: true,
    // Notifikasi approval izin
    approvalIzinAktif: true,
  },
  keamanan: {
    // Minimal password
    minimalPassword: 8,
    // Wajib ganti password pertama kali login
    wajibGantiPasswordPertama: true,
    // Durasi session login (jam)
    durasiSession: 8,
    // Auto logout (menit tidak aktif)
    autoLogout: 30,
  },
  penandatangan: {
    kepalaYayasan: {
      nama: '',
      jabatan: 'Ketua Yayasan',
    },
    kepalaSekolah: {
      tk: { nama: 'Hj. Irmawati Rahayu, S.Pd', jabatan: 'Kepala TKIT Attin Sumbar' },
      sd: { nama: 'Yulmaidar, S.Pd', jabatan: 'Kepala SDIT Attin Sumbar' },
      smp: { nama: 'Dra. Hj. Nurhasanah, M.Pd', jabatan: 'Kepala SMPIT Attin Sumbar' },
      sma: { nama: 'Dr. Hendri Saputra, M.Pd', jabatan: 'Kepala SMAIT Attin Sumbar' },
    },
    petugasPresensi: {
      yayasan: { nama: '', jabatan: 'Petugas Presensi Yayasan' },
      tk: { nama: '', jabatan: 'Petugas Presensi TKIT' },
      sd: { nama: 'Elisa Pitriani, S.Pd', jabatan: 'Operator / Petugas Presensi SDIT' },
      smp: { nama: '', jabatan: 'Petugas Presensi SMPIT' },
      sma: { nama: '', jabatan: 'Petugas Presensi SMAIT' },
    },
    adminTU: {
      kepalaTU: { nama: 'Mega Puspa Rina, S.Pd', jabatan: 'Kepala Tata Usaha SDIT' },
      operatorSistem: { nama: 'Elisa Pitriani, S.Pd', jabatan: 'Operator Sistem SDIT' },
    },
  },
}

export const WEEKLY_TREND = [
  { day: 'Sen', hadir: 182, terlambat: 12 },
  { day: 'Sel', hadir: 187, terlambat: 14 },
  { day: 'Rab', hadir: 190, terlambat: 9 },
  { day: 'Kam', hadir: 178, terlambat: 16 },
  { day: 'Jum', hadir: 184, terlambat: 11 },
  { day: 'Sab', hadir: 96, terlambat: 5 },
]

const WEEKDAY_INIT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
const WEEKLY_MAP = {
  Min: { hadir: 95, terlambat: 4 },
  Sen: { hadir: 182, terlambat: 12 },
  Sel: { hadir: 187, terlambat: 14 },
  Rab: { hadir: 190, terlambat: 9 },
  Kam: { hadir: 178, terlambat: 16 },
  Jum: { hadir: 184, terlambat: 11 },
  Sab: { hadir: 96, terlambat: 5 },
}
const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

export function buildTrend30() {
  const out = []
  for (let i = 0; i < 30; i++) {
    const d = new Date(2026, 7, 17 + i)
    const wd = WEEKDAY_INIT[d.getDay()]
    const base = WEEKLY_MAP[wd] || WEEKLY_MAP.Sab
    const jitterH = ((d.getDate() * 7) % 5) - 2
    const jitterL = ((d.getDate() * 3) % 4) - 1
    out.push({
      day: `${d.getDate()} ${MONTHS_ID[d.getMonth()]}`,
      wd,
      hadir: Math.max(80, Math.min(195, base.hadir + jitterH)),
      terlambat: Math.max(0, base.terlambat + jitterL),
    })
  }
  return out
}

export const TREND_30 = buildTrend30()

export const HOLIDAYS = [
  { date: '17 Agu 2026', name: 'Hari Kemerdekaan RI' },
  { date: '05 Sep 2026', name: 'Maulid Nabi Muhammad SAW' },
  { date: '25 Des 2026', name: 'Hari Raya Natal' },
]

export function initialsOf(name) {
  if (!name) return '?'
  const parts = String(name).split(/[\s,]+/).filter(Boolean)
  return (parts.slice(0, 2).map((w) => w[0]).join('') || '?').toUpperCase()
}

const FIRST = ['Ahmad', 'Budi', 'Citra', 'Dewi', 'Eko', 'Fitri', 'Gilang', 'Hesti', 'Indra', 'Joko', 'Kartika', 'Lina', 'Made', 'Nadia', 'Oscar', 'Putri', 'Rian', 'Sari', 'Tono', 'Utami', 'Vina', 'Wahyu', 'Yoga', 'Zahra', 'Andi', 'Bima', 'Dian', 'Farah', 'Hendra', 'Irma']
const LAST = ['Saputra', 'Wijaya', 'Kusuma', 'Pratama', 'Nugroho', 'Santoso', 'Rahmawati', 'Setiawan', 'Hidayat', 'Anggraini', 'Puspita', 'Firmansyah', 'Lestari', 'Ramadhan', 'Maharani', 'Gunawan', 'Permata', 'Utama', 'Wulandari', 'Hartono']
const TITLES = ['S.Pd', 'S.Ag', 'S.Kom', 'S.E.', 'S.Si', 'M.Pd', 'S.Pd.I', 'S.Ak', 'S.Sos', 'M.Si']
const ROLES_BY_UNIT = {
  tk: ['Guru Sentra', 'Guru Kelompok Bermain', 'Asisten Guru TK', 'Staf Administrasi TK'],
  sd: ['Guru Kelas', 'Guru Mapel', 'Guru Tahfidz', 'Staf TU SD', 'Guru PAI'],
  smp: ['Guru Mapel', 'Wali Kelas', 'Guru BK', 'Staf TU SMP', 'Guru PAI'],
  sma: ['Guru Mapel', 'Wali Kelas', 'Guru BK', 'Laboran', 'Staf TU SMA'],
}

function hashN(n) {
  let x = n * 2654435761
  x = (x ^ (x >> 13)) * 1274126177
  return (x ^ (x >> 16)) >>> 0
}

export function buildFullStaff() {
  return [...STAFF]
}

/**
 * Baris presensi "hari ini" untuk sekumpulan pegawai. Status dan lateMinutes
 * SELALU berasal dari calculateAttendanceStatus() supaya rekap, dashboard,
 * monitoring, dan laporan PDF tidak pernah menghitungnya sendiri.
 */
export function buildAttendance(staff, tanggal = new Date()) {
  const rules = jamKerjaRules(tanggal)
  return staff.map((s) => {
    const unit = UNITS.find((u) => u.id === s.unitId)
    const isHadir = Boolean(s.masuk)
    const hasil = calculateAttendanceStatus(tanggal, isHadir ? s.masuk : null)
    let status = hasil.status
    if (!isHadir && s.status !== 'Aktif') status = 'Tidak Aktif'
    return {
      id: s.id,
      staffId: s.id,
      name: s.name,
      niy: s.niy,
      role: s.role,
      unitId: s.unitId,
      unitName: unit ? unit.nama : s.unitId,
      tanggal: hasil.tanggal,
      hari: hasil.hari,
      jamKerja: hasil.jamKerja,
      jamMasuk: hasil.jamMasuk,
      jamPulang: hasil.jamPulang,
      masuk: s.masuk,
      pulang: isHadir ? s.pulang || rules.jamPulang : null,
      method: s.method,
      lateMinutes: hasil.lateMinutes,
      status,
      alpha: s.alpha || false,
      outsideRadius: s.outsideRadius || false,
    }
  })
}

/**
 * Riwayat presensi demonstrasi deterministik periode 01 Desember – 10 Desember 2026
 * untuk seluruh pegawai aktif (khususnya 18 pegawai unit SD).
 *
 * Mematuhi aturan jam kerja & kepegawaian:
 *  - Minggu (2026-12-06) dilewati (hari libur).
 *  - Tanggal cuti/izin yang berstatus 'Disetujui' tidak dicatat sebagai hadir.
 *  - Status & lateMinutes selalu dihitung calculateAttendanceStatus() (Senin-Kamis &
 *    Jumat batas 07:10, Sabtu batas 07:30).
 *  - Jam pulang Jumat bebas (14:10-15:10), Senin-Kamis 16:00+, Sabtu 13:00+.
 */
const DEMO_DEC_DATES = [
  '2026-12-01', // Selasa
  '2026-12-02', // Rabu
  '2026-12-03', // Kamis
  '2026-12-04', // Jumat
  '2026-12-05', // Sabtu
  '2026-12-06', // Minggu (Libur - otomatis dilewati rules.hariKerja)
  '2026-12-07', // Senin
  '2026-12-08', // Selasa
  '2026-12-09', // Rabu
  '2026-12-10', // Kamis
]

export function buildDemoDecemberAttendanceHistory(staff = STAFF, leaves = LEAVES) {
  const history = []
  const approvedLeaves = (leaves || []).filter((l) => String(l.status || '').toLowerCase() === 'disetujui')

  const isOnApprovedLeave = (staffId, dateStr) =>
    approvedLeaves.some((l) => {
      if (Number(l.staffId) !== Number(staffId)) return false
      const start = String(l.mulai || '').slice(0, 10)
      const end = String(l.selesai || l.mulai || '').slice(0, 10)
      return Boolean(start && dateStr >= start && dateStr <= end)
    })

  // Pola terlambat realistis pada beberapa pegawai dan tanggal tertentu (indeks hari 0..9)
  const latePattern = new Map([
    ['103:2026-12-02', 9],  // Gea 07:19
    ['107:2026-12-05', 6],  // Silfha Sabtu 07:36
    ['111:2026-12-03', 12], // Nova 07:22
    ['111:2026-12-09', 5],  // Nova 07:15
    ['112:2026-12-04', 8],  // Bella 07:18
    ['116:2026-12-07', 14], // Budi Prabowo 07:24
    ['117:2026-12-01', 7],  // Shinta 07:17
    ['118:2026-12-08', 11], // Tazkia 07:21
  ])

  let rowSeq = 1
  const activeStaff = (staff || []).filter((s) => s.status === 'Aktif' && s.unitId === 'sd')

  // Urutkan terbaru dulu (10 Des -> 01 Des) agar sesuai urutan tampilan riwayat mobile
  for (let dIdx = DEMO_DEC_DATES.length - 1; dIdx >= 0; dIdx -= 1) {
    const dateStr = DEMO_DEC_DATES[dIdx]
    const rules = jamKerjaRules(dateStr)
    if (!rules.hariKerja) continue

    const dayNum = Number(dateStr.slice(8, 10))
    const batasMenit = rules.batasMasukMenit ?? 430

    for (const s of activeStaff) {
      if (isOnApprovedLeave(s.id, dateStr)) continue

      const unitObj = UNITS.find((u) => u.id === s.unitId)
      const lateMinOverride = latePattern.get(`${s.id}:${dateStr}`) || 0
      const arrivalMinutes = lateMinOverride > 0
        ? batasMenit + lateMinOverride
        : batasMenit - (3 + ((s.id * 7 + dayNum * 5) % 22))
      const masukJam = `${String(Math.floor(arrivalMinutes / 60)).padStart(2, '0')}:${String(arrivalMinutes % 60).padStart(2, '0')}`

      let pulangMinutes
      if (rules.pulangBebas) {
        // Jumat: pulang bebas setelah ibadah/aktivitas siang (14:10 - 15:05)
        pulangMinutes = 14 * 60 + 10 + ((s.id * 3 + dayNum) % 50)
      } else {
        pulangMinutes = (rules.batasPulangMenit ?? 960) + ((s.id * 5 + dayNum * 2) % 18)
      }
      const pulangJam = `${String(Math.floor(pulangMinutes / 60)).padStart(2, '0')}:${String(pulangMinutes % 60).padStart(2, '0')}`

      const hasil = calculateAttendanceStatus(dateStr, masukJam, { unitId: s.unitId })
      const method = (s.id + dayNum) % 3 === 0 ? 'QR Code' : 'Face Recognition'

      history.push({
        id: 2026120000 + rowSeq++,
        date: dateStr,
        staffId: s.id,
        name: s.name,
        niy: s.niy,
        role: s.role,
        unitId: s.unitId,
        hari: hasil.hari,
        jamKerja: hasil.jamKerja,
        jamMasuk: hasil.jamMasuk,
        jamPulang: hasil.jamPulang,
        masuk: masukJam,
        pulang: pulangJam,
        method,
        lateMinutes: hasil.lateMinutes,
        status: hasil.status,
        titikLokasi: unitObj ? `${unitObj.nama} (Radius ${unitObj.radius}m)` : 'Area Sekolah',
        koordinatTeks: unitObj ? `${unitObj.latitude}, ${unitObj.longitude}` : '-',
        radius: unitObj?.radius || 75,
        outsideRadius: false,
      })
    }
  }

  return history
}

export const INITIAL_ATTENDANCE_HISTORY = buildDemoDecemberAttendanceHistory(STAFF, LEAVES)

// Catatan arsitektur: seed.js adalah SATU-SATUNYA sumber data kanonis Attin Smartschool System.
// Pegawai (STAFF), Unit (UNITS), Izin/Cuti (LEAVES), Log (INITIAL_LOGS), dan
// Libur (HOLIDAYS) hanya hidup di sini. Tidak ada alias ekspor lain.
