# Standar Keamanan Proyek — OWASP Top 10 (2021)

Berlaku untuk repository **SimPres / SIMPEG At-Tin**.

**Stack:** React 19 + Vite (SPA/PWA) · Tailwind · Supabase (Postgres + RLS + Storage + Realtime) · Vercel (hosting + 1 serverless function `api/server-time.js`) · face-api (biometrik wajah di browser) · jsPDF/xlsx (ekspor).

**Peran:** `Superadmin`, `Admin Unit`, `Petugas Presensi`, `Kepala Sekolah`, `Guru/Pegawai`; data dipisah per **unit** (TK/SD/SMP/SMA/Yayasan).

**Data sensitif:** kredensial, NIY/identitas pegawai, biometrik wajah (`staff_faces`), foto presensi, lokasi GPS, surat dokter/lampiran cuti, data siswa (anak di bawah umur), laporan Sekolah Aman.

> **Prinsip dasar proyek ini:** semua kode di `src/` berjalan di browser dan **dapat dimodifikasi pengguna**. Kunci `VITE_SUPABASE_ANON_KEY` bersifat **publik**. Karena itu **satu-satunya batas keamanan yang sah adalah database (RLS/RPC/trigger) dan server**. Pemeriksaan di UI hanya untuk kenyamanan, bukan kontrol keamanan.

---

## A01 — Broken Access Control

**Risiko di proyek ini:** otorisasi peran/unit dihitung di klien (`canAccessPath`, `hasPermission`, `PERMISSION_MATRIX`); bila RLS longgar, siapa pun dengan anon key dapat membaca/menulis data lintas unit dan lintas peran (mis. menyetujui cuti sendiri, membaca biometrik).

**Wajib:**
- Setiap tabel di `public` punya `ENABLE ROW LEVEL SECURITY` **dan** policy eksplisit per operasi (SELECT/INSERT/UPDATE/DELETE) berbasis identitas terverifikasi (`auth.uid()` / klaim JWT), bukan `USING (true)`.
- Isolasi unit dipaksa di policy: `unit_id = public.get_current_user_unit()` kecuali `Superadmin`.
- Aturan bisnis kritis (persetujuan ganda Kepsek + Superadmin, pemotongan kuota, status final) dipaksa lewat **trigger/RPC `SECURITY DEFINER`**, bukan hanya reducer klien.
- `REVOKE ALL ... FROM anon` pada semua tabel; `GRANT` hanya yang benar-benar perlu.
- Bucket Storage: tulis/hapus hanya untuk pemilik/peran berwenang; bucket berisi data pribadi (lampiran cuti, wajah) **private** + signed URL berumur pendek.

**Jangan:** `USING (true)` / `WITH CHECK (true)` untuk data non-publik; `OR auth.uid() IS NULL` di policy; mengandalkan `if (role === ...)` di React sebagai satu-satunya pagar.

```sql
-- Pola aman: baca data cuti hanya milik sendiri / unit sendiri / superadmin
CREATE POLICY leaves_select ON public.leaves FOR SELECT TO authenticated USING (
  public.get_current_user_role() = 'Superadmin'
  OR (public.get_current_user_role() IN ('Admin Unit','Kepala Sekolah') AND unit_id = public.get_current_user_unit())
  OR staff_id = public.get_current_staff_id()
);
```

**Checklist:** ☐ tidak ada policy `true` pada tabel non-publik · ☐ tidak ada `GRANT ... TO anon` pada tabel sensitif · ☐ uji lintas-unit: akun SD tidak bisa SELECT/UPDATE baris SMP (uji langsung via REST dengan token role bersangkutan) · ☐ Kepsek tidak bisa mengubah kolom `approval_superadmin` · ☐ bucket privat memakai signed URL.

---

## A02 — Cryptographic Failures

**Risiko:** kata sandi tersimpan **teks biasa** di state/localStorage dan di `seed.js`; kata sandi bawaan = NIY / konstanta; `Math.random()` dipakai membuat sandi reset & secret 2FA; data biometrik/lampiran medis dapat dibaca publik.

**Wajib:**
- Kata sandi **tidak pernah** disimpan/dibandingkan di klien. Autentikasi memakai Supabase Auth (hash bcrypt di server) atau endpoint server dengan `bcrypt/argon2`.
- Acak kriptografis: `crypto.getRandomValues()` untuk sandi sementara, secret 2FA, token.
- HTTPS saja (HSTS). Tidak ada secret di `VITE_*`.
- Biometrik (embedding wajah) & lampiran medis: akses dibatasi RLS; simpan seminimal mungkin; jangan masukkan ke localStorage tanpa enkripsi.

**Jangan:** `password: '...'` di seed produksi; menyimpan `password` di localStorage; `Math.random()` untuk apa pun yang bersifat rahasia.

```js
// Pola aman: sandi sementara
const buf = new Uint32Array(12); crypto.getRandomValues(buf)
const pass = Array.from(buf, n => CHARS[n % CHARS.length]).join('')
```

**Checklist:** ☐ `grep -rn "password:" src/data` kosong untuk build produksi · ☐ tidak ada `Math.random` pada jalur rahasia · ☐ localStorage tidak berisi `password` · ☐ header HSTS aktif.

---

## A03 — Injection (SQL, XSS, command)

**Risiko:** (1) XSS — `RekapLaporanPage.jsx` membangun HTML cetak via template string + `document.write` tanpa escape (`row.name`, `row.unit`, `row.jenis`, …); (2) PostgREST — `user_id=eq.${userId}` disusun manual di URL; (3) jsPDF/xlsx menerima teks buatan pengguna (CSV/formula injection pada ekspor Excel).

**Wajib:**
- Render lewat JSX (auto-escape). Bila harus membangun HTML string, **semua** nilai lewat `escapeHtml()`.
- Query lewat `supabase-js` (parameterisasi), bukan interpolasi string; jika harus manual gunakan `encodeURIComponent`.
- Semua RPC/SQL dinamis memakai `format(%I/%L)` atau parameter; `SECURITY DEFINER` wajib `SET search_path = public`.
- Ekspor Excel/CSV: awali sel yang diawali `= + - @` dengan `'`.
- Validasi input di server (CHECK constraint, panjang, enum) selain di form.

**Jangan:** `dangerouslySetInnerHTML`, `innerHTML=`, `document.write` dengan data pengguna; `eval`/`new Function`.

```js
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
// `<td>${escapeHtml(row.name)}</td>`
```

**Checklist:** ☐ `grep -rn "document.write\|innerHTML\|dangerouslySetInnerHTML" src` hanya berisi pemakaian ber-escape · ☐ uji nama pegawai `<img src=x onerror=alert(1)>` tidak tereksekusi di cetak laporan · ☐ tidak ada interpolasi ke URL REST tanpa encode.

---

## A04 — Insecure Design

**Risiko:** logika anti-fraud (anti-fake GPS/waktu, persetujuan ganda cuti, kuota) ada di klien; waktu presensi bisa dikirim dari klien; backup/restore menimpa state lokal.

**Wajib:**
- *Threat model* singkat setiap fitur baru (siapa aktor, aset, penyalahgunaan).
- Waktu presensi memakai `now()` server (default kolom / RPC), bukan nilai klien; GPS/foto dianggap *tidak tepercaya* → tandai & audit.
- State machine persetujuan cuti dipaksa di DB (trigger menolak transisi ilegal, mengunci kolom yang bukan wewenang peran).
- Batasi laju (rate limit) pada endpoint sensitif (login, unggah).
- Prinsip *least privilege* & *deny by default* pada role baru.

**Checklist:** ☐ ada test yang mencoba melewati persetujuan lewat REST langsung dan **gagal** · ☐ kolom waktu presensi tidak bisa di-override klien · ☐ fitur baru punya catatan threat model di PR.

---

## A05 — Security Misconfiguration

**Risiko:** CSP lemah (`'unsafe-inline' 'unsafe-eval'`), CSP hanya via `<meta>` (direktif `frame-ancestors` diabaikan di meta), header keamanan lain belum ada, berkas sampingan (`vite-out.txt`, `tmp/`, `.kilo/`, belasan folder prototipe `simpres_*`) ikut repo, policy Storage/RLS terlalu longgar.

**Wajib (Vercel `vercel.json` headers):** `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (izinkan hanya `camera`, `geolocation` untuk origin sendiri), `Cross-Origin-Opener-Policy`, CSP lewat header (bukan hanya meta) tanpa `unsafe-eval` bila memungkinkan, `frame-ancestors 'none'`.
- `.gitignore` memuat `.env`, `.env.*` (kecuali `.env.example`), `*.pem`, `*.key`.
- Pesan error produksi generik; detail hanya ke log.
- Hapus berkas debug/artefak dari repo; jangan deploy `.map` publik.

**Checklist:** ☐ `curl -I https://<domain>` menampilkan semua header · ☐ securityheaders.com ≥ A · ☐ `git ls-files | grep -E "\.env$|\.pem|vite-(out|err)"` kosong · ☐ tidak ada stack trace di UI produksi.

---

## A06 — Vulnerable and Outdated Components

**Risiko:** `npm audit --omit=dev` melaporkan 4 *high*: `dompurify` (via jsPDF), `react-router(-dom)` 7.0.0–7.18.4, `xlsx` 0.18.5 (prototype pollution + ReDoS, tanpa perbaikan di npm).

**Wajib:** `npm audit --omit=dev` lulus tanpa *high/critical* sebelum rilis; lockfile dikomit; Dependabot/Renovate aktif; ganti paket tak terawat (mis. `xlsx` → rilis resmi SheetJS dari CDN mereka atau `exceljs`); model face-api diverifikasi checksum.

**Checklist:** ☐ `npm audit --omit=dev` = 0 high/critical (atau pengecualian terdokumentasi dengan alasan) · ☐ tidak ada paket tanpa pemelihara pada jalur input tak tepercaya.

---

## A07 — Identification and Authentication Failures

**Risiko:** login diverifikasi **di browser**; sesi = JSON `{user:{username}}` di storage yang dapat dipalsukan; lockout 5 percobaan hanya di localStorage; 2FA tidak berfungsi (verifikasi "simplified" menerima kode apa pun); kata sandi awal = NIY.

**Wajib:**
- Autentikasi server-side (Supabase Auth atau endpoint server) yang menghasilkan **JWT bertanda tangan**; RLS membaca klaim JWT.
- Rate limit & lockout di server (Supabase Auth rate limits / tabel percobaan + fungsi).
- Kata sandi awal acak & sekali pakai + `must_change_password`; kebijakan panjang ≥ 10, cek daftar sandi umum.
- 2FA TOTP asli (verifikasi di server, secret terenkripsi, backup code di-hash) **atau** hapus UI 2FA agar tidak memberi rasa aman palsu.
- Logout membersihkan token & cache sensitif; sesi punya kedaluwarsa.

**Jangan:** membandingkan sandi di klien; menyimpan "user yang sedang login" sebagai kebenaran tanpa token.

**Checklist:** ☐ mengubah localStorage tidak bisa menaikkan role · ☐ 6× salah sandi terkunci walau storage dihapus · ☐ kode 2FA salah ditolak · ☐ akun demo/seed tidak ada di produksi.

---

## A08 — Software and Data Integrity Failures

**Risiko:** impor backup (`PengaturanGlobalPage.jsx`) menulis JSON apa pun ke localStorage (`staff`, `units`, `leaves`, `settings`); state kritikal dipersist di localStorage dan dipercaya saat boot; skrip inline & model eksternal tanpa verifikasi integritas; CI/CD belum terdokumentasi.

**Wajib:**
- Data dari file/localStorage **divalidasi skema** (whitelist kunci, tipe, panjang) sebelum dipakai; sumber kebenaran = database.
- Restore backup hanya oleh Superadmin dan diverifikasi di server, bukan menimpa storage.
- Gunakan SRI untuk aset pihak ketiga (jika ada); lockfile + `npm ci` di CI; review wajib untuk perubahan `vercel.json`, `supabase/`, workflow.

**Checklist:** ☐ file backup berisi `role:"Superadmin"` palsu ditolak · ☐ `npm ci` dipakai di build · ☐ tidak ada `<script src>` eksternal tanpa SRI.

---

## A09 — Security Logging and Monitoring Failures

**Risiko:** `activity_logs` ditulis klien (`WITH CHECK (true)`) sehingga dapat dipalsukan/dibanjiri; login gagal, perubahan role, reset sandi, dan akses data biometrik belum tercatat di server.

**Wajib:** catat di sisi server/DB (trigger): login sukses/gagal, perubahan role/unit, reset sandi, persetujuan/penolakan cuti, ekspor/impor data, akses/ubah biometrik. Log **append-only** (tanpa UPDATE/DELETE bagi klien), berisi `actor`, `ip` (bila tersedia), `waktu server`. **Jangan** mencatat sandi/token/embedding wajah. Siapkan alert (lonjakan gagal login) di dashboard Supabase/Vercel.

**Checklist:** ☐ klien tidak bisa INSERT ke `activity_logs` atas nama orang lain · ☐ event kritis muncul di log setelah diuji · ☐ `console.*` produksi tidak membocorkan data pribadi.

---

## A10 — Server-Side Request Forgery (SSRF)

**Risiko:** saat ini backend hanya `api/server-time.js` (tidak mengambil URL luar) → **SSRF server-side tidak ada**. Risiko serupa di klien: `fetch(documentUrl)` (`leaveAttachmentService.js`) dan `window.open(String(row.lampiran))` memakai URL dari database yang dapat diisi pengguna (skema `http(s)/data/blob`, bahkan `javascript:` pada `window.open`).

**Wajib:** setiap URL dari data pengguna divalidasi **allowlist**: hanya `https:` + host proyek Supabase (`*.supabase.co/storage/v1/...`); tolak `javascript:`, `file:`, IP privat. Bila kelak ada endpoint server yang mengambil URL (webhook, gambar), wajib allowlist domain, blokir IP internal/metadata (`169.254.169.254`), batasi redirect, timeout & ukuran.

```js
export function safeStorageUrl(u) {
  try { const x = new URL(u); return x.protocol === 'https:' && x.hostname.endsWith('.supabase.co') ? x.href : null } catch { return null }
}
```

**Checklist:** ☐ `lampiran_url = javascript:alert(1)` tidak dapat dibuka · ☐ tidak ada `fetch(userUrl)` di `api/` tanpa allowlist.

---

## Checklist Rilis Ringkas (wajib sebelum merge/deploy)

1. `npm run build` & `npm test` hijau.
2. `npm audit --omit=dev` tanpa *high/critical* (atau pengecualian tertulis).
3. Tidak ada secret/credential baru di diff (`git diff | grep -iE "secret|service_role|password|token"`).
4. Migrasi SQL baru: RLS aktif, tidak ada `USING (true)` pada data non-publik, diuji lintas-unit/peran.
5. Header keamanan & CSP terverifikasi di *preview deployment*.
6. Input baru: tervalidasi di DB (CHECK/RPC), output ter-escape.
7. Peristiwa sensitif baru tercatat di log server.
