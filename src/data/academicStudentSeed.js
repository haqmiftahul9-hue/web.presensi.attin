// Seed & konstanta kanonik untuk Modul Akademik, Kesiswaan, Piket Gerbang, & Sekolah Aman

export const DAYS_OF_WEEK = [
  { value: 1, label: 'Senin' },
  { value: 2, label: 'Selasa' },
  { value: 3, label: 'Rabu' },
  { value: 4, label: 'Kamis' },
  { value: 5, label: 'Jumat' },
  { value: 6, label: 'Sabtu' },
]

export const DEFAULT_ACADEMIC_YEAR = '2026/2027'

export const STUDENT_STATUS_OPTIONS = ['Aktif', 'Pindah', 'Lulus', 'Nonaktif']

export const STUDENT_ATTENDANCE_STATUSES = [
  { value: 'Hadir', label: 'Hadir', short: 'H', color: 'emerald' },
  { value: 'Sakit', label: 'Sakit', short: 'S', color: 'amber' },
  { value: 'Izin', label: 'Izin', short: 'I', color: 'blue' },
  { value: 'Alpa', label: 'Alpa', short: 'A', color: 'rose' },
]

export const GATE_LOG_TYPES = [
  'Siswa Terlambat',
  'Izin Keluar',
  'Izin Masuk',
  'Kejadian Harian',
]

export const GATE_DUTY_LABEL = 'Piket'
export const GATE_SHIFT_OPTIONS = [GATE_DUTY_LABEL]

export const GATE_DUTY_DEFAULT_START_TIME = '06:40'
export const GATE_DUTY_CUTOFF_TIME = '07:15'

export const GATE_QUICK_LOG_PRESETS = [
  'Siswa datang terlambat ke gerbang',
  'Izin keluar dijemput orang tua',
  'Izin masuk setelah urusan keluarga/kesehatan',
  'Arus kedatangan siswa kondusif dan tertib',
]

export const DEFAULT_GATE_DUTY_SETTINGS = {
  gateCutoffTime: GATE_DUTY_CUTOFF_TIME,
  defaultStartTime: GATE_DUTY_DEFAULT_START_TIME,
  useCustomLocation: false,
  gateLocationName: 'Pos Gerbang Sekolah',
  customLatitude: null,
  customLongitude: null,
  customRadiusMeters: 75,
  vicePrincipalStaffIds: [],
  vicePrincipalName: '',
  vicePrincipalTitle: 'Wakil Kepala Sekolah',
}

// Konstanta baku Modul Sekolah Aman
export const SAFE_SCHOOL_REPORTER_ROLES = [
  { value: 'Siswa', label: 'Siswa', icon: 'school', desc: 'Peserta didik aktif di lingkungan sekolah' },
  { value: 'Orang Tua/Wali', label: 'Orang Tua/Wali', icon: 'family_restroom', desc: 'Orang tua atau wali murid' },
  { value: 'Guru', label: 'Guru', icon: 'menu_book', desc: 'Tenaga pendidik' },
  { value: 'Tenaga Kependidikan', label: 'Tenaga Kependidikan', icon: 'badge', desc: 'Staf TU, laboran, pustakawan, dll.' },
  { value: 'Lainnya', label: 'Lainnya', icon: 'person_outline', desc: 'Warga atau tamu sekolah' },
]

export const SAFE_SCHOOL_INVOLVEMENT_TYPES = [
  { value: 'Terjadi pada saya', label: 'Terjadi pada saya', desc: 'Saya mengalami langsung kejadian ini' },
  { value: 'Saya melihat/mendengar', label: 'Saya melihat/mendengar', desc: 'Saya menyaksikan atau mengetahui kejadian ini' },
]

export const SAFE_SCHOOL_CATEGORIES = [
  'Perundungan (Bullying)',
  'Kekerasan Fisik',
  'Kekerasan Psikis/Verbal',
  'Kekerasan Seksual',
  'Perundungan Siber',
  'Diskriminasi dan Intoleransi',
  'Lainnya',
]

export const SAFE_SCHOOL_TIME_PERIODS = [
  'Pagi',
  'Siang',
  'Sore',
  'Malam',
  'Tidak Ingat',
]

export const SAFE_SCHOOL_STATUSES = [
  'Masuk',
  'Diverifikasi',
  'Ditangani',
  'Selesai',
  'Tidak Terbukti',
]

export const DEFAULT_SAFE_SCHOOL_LOCATIONS = [
  'Ruang Kelas',
  'Kantin',
  'Lapangan',
  'Toilet',
  'Koridor',
  'Area Parkir',
  'Media Sosial/Online',
  'Lainnya',
]

export const INITIAL_SAFE_SCHOOL_SETTINGS = {
  id: 'safe-school-global',
  unitId: null,
  channelSlug: 'yayasan',
  isChannelActive: true,
  welcomeMessage:
    'Kanal pelaporan resmi Sekolah Aman. Setiap laporan ditangani secara rahasia oleh tim pimpinan sekolah yang berwenang.',
  locations: [...DEFAULT_SAFE_SCHOOL_LOCATIONS],
}

export const INITIAL_CLASSES = [
  {
    id: 'cls-sd-1a',
    unitId: 'sd',
    name: '1A Ar-Rahman',
    gradeLevel: '1',
    academicYear: '2026/2027',
    homeroomTeacherId: 105,
    homeroomTeacherNiy: '021719005',
    homeroomTeacherName: 'Safira Martin, S.Pd',
    roomName: 'Gedung B Lt. 1',
    capacity: 26,
    isActive: true,
  },
  {
    id: 'cls-sd-2a',
    unitId: 'sd',
    name: '2A Al-Ikhlas',
    gradeLevel: '2',
    academicYear: '2026/2027',
    homeroomTeacherId: 106,
    homeroomTeacherNiy: '021720006',
    homeroomTeacherName: 'Yesi Dania, S.Pd',
    roomName: 'Gedung B Lt. 2',
    capacity: 28,
    isActive: true,
  },
  {
    id: 'cls-sd-3a',
    unitId: 'sd',
    name: '3A Al-Kautsar',
    gradeLevel: '3',
    academicYear: '2026/2027',
    homeroomTeacherId: 107,
    homeroomTeacherNiy: '021721007',
    homeroomTeacherName: 'Silfha Al Jannah, S.Pd',
    roomName: 'Gedung A Lt. 1',
    capacity: 28,
    isActive: true,
  },
  {
    id: 'cls-sd-4a',
    unitId: 'sd',
    name: '4A Al-Mulk',
    gradeLevel: '4',
    academicYear: '2026/2027',
    homeroomTeacherId: 108,
    homeroomTeacherNiy: '021723008',
    homeroomTeacherName: 'Rahayu Nuraisyah, S.Pd',
    roomName: 'Gedung A Lt. 1',
    capacity: 28,
    isActive: true,
  },
  {
    id: 'cls-sd-5a',
    unitId: 'sd',
    name: '5A Al-Kahfi',
    gradeLevel: '5',
    academicYear: '2026/2027',
    homeroomTeacherId: 109,
    homeroomTeacherNiy: '021720009',
    homeroomTeacherName: 'Rima Melati, S.Pd',
    roomName: 'Gedung A Lt. 2',
    capacity: 28,
    isActive: true,
  },
  {
    id: 'cls-sd-6a',
    unitId: 'sd',
    name: '6A Al-Fatih',
    gradeLevel: '6',
    academicYear: '2026/2027',
    homeroomTeacherId: 110,
    homeroomTeacherNiy: '021718010',
    homeroomTeacherName: 'Aprilia Sri Wayhuni, S.Pd',
    roomName: 'Gedung A Lt. 2',
    capacity: 28,
    isActive: true,
  },
  {
    id: 'cls-smp-7a',
    unitId: 'smp',
    name: 'VII-A Ibnu Sina',
    gradeLevel: '7',
    academicYear: '2026/2027',
    homeroomTeacherId: 1,
    homeroomTeacherNiy: '049005069',
    homeroomTeacherName: 'Erianto, S.Ag, M.Pd.I',
    roomName: 'Gedung SMP Lt. 1',
    capacity: 30,
    isActive: true,
  },
  {
    id: 'cls-tk-b1',
    unitId: 'tk',
    name: 'TK-B Sentra Persiapan',
    gradeLevel: 'TK-B',
    academicYear: '2026/2027',
    homeroomTeacherId: 5,
    homeroomTeacherNiy: '029011052',
    homeroomTeacherName: 'Irmawati, S.Pd',
    roomName: 'Ruang Sentra 1',
    capacity: 20,
    isActive: true,
  },
  {
    id: 'cls-sma-10a',
    unitId: 'sma',
    name: 'X-A Umar bin Khattab',
    gradeLevel: '10',
    academicYear: '2026/2027',
    homeroomTeacherId: 14,
    homeroomTeacherNiy: '019001015',
    homeroomTeacherName: 'Dr. Hendri Saputra, M.Pd',
    roomName: 'Gedung SMA Lt. 1',
    capacity: 30,
    isActive: true,
  },
]

export const INITIAL_SUBJECTS = [
  {
    id: 'sub-sd-mtk',
    unitId: 'sd',
    code: 'MTK-SD',
    name: 'Matematika',
    level: 'SDIT Kelas 1-6',
    description: 'Berhitung, logika matematika dasar, dan pemecahan masalah.',
    isActive: true,
  },
  {
    id: 'sub-sd-pai',
    unitId: 'sd',
    code: 'PAI-SD',
    name: 'Pendidikan Agama Islam & Budi Pekerti',
    level: 'SDIT Kelas 1-6',
    description: 'Aqidah, akhlak, fiqih ibadah, dan pembiasaan adab Islami.',
    isActive: true,
  },
  {
    id: 'sub-sd-thf',
    unitId: 'sd',
    code: 'THF-SD',
    name: 'Tahfidz Al-Quran',
    level: 'SDIT Kelas 1-6',
    description: 'Hafalan Al-Quran juz 29-30 dan perbaikan bacaan (tahsin).',
    isActive: true,
  },
  {
    id: 'sub-sd-tmt',
    unitId: 'sd',
    code: 'TMT-SD',
    name: 'Tematik Terpadu',
    level: 'SDIT Kelas 1-6',
    description: 'Pembelajaran terpadu Bahasa Indonesia, PPKn, dan IPAS dasar.',
    isActive: true,
  },
  {
    id: 'sub-sd-big',
    unitId: 'sd',
    code: 'BIG-SD',
    name: 'Bahasa Inggris',
    level: 'SDIT Kelas 1-6',
    description: 'Kosakata tematik, percakapan sederhana, dan literasi dasar.',
    isActive: true,
  },
  {
    id: 'sub-sd-pjk',
    unitId: 'sd',
    code: 'PJK-SD',
    name: 'PJOK',
    level: 'SDIT Kelas 1-6',
    description: 'Kebugaran jasmani, permainan beregu, dan pola hidup sehat.',
    isActive: true,
  },
  {
    id: 'sub-sd-sbd',
    unitId: 'sd',
    code: 'SBD-SD',
    name: 'Seni Budaya & Prakarya',
    level: 'SDIT Kelas 1-6',
    description: 'Kreativitas seni rupa, kerajinan tangan, dan apresiasi budaya.',
    isActive: true,
  },
  {
    id: 'sub-smp-pai',
    unitId: 'smp',
    code: 'PAI-SMP',
    name: 'Pendidikan Agama Islam',
    level: 'SMPIT Kelas 7-9',
    description: 'Pendalaman syariah, sirah nabawiyah, dan akhlak remaja.',
    isActive: true,
  },
  {
    id: 'sub-tk-str',
    unitId: 'tk',
    code: 'STR-TK',
    name: 'Sentra Persiapan & Ibadah',
    level: 'TKIT',
    description: 'Pengembangan motorik, keaksaraan awal, dan pembiasaan doa harian.',
    isActive: true,
  },
  {
    id: 'sub-sma-pai',
    unitId: 'sma',
    code: 'PAI-SMA',
    name: 'Pendidikan Agama Islam & Akhlak',
    level: 'SMAIT Kelas 10-12',
    description: 'Tafsir tematik, fiqih muamalah, dan kepemimpinan pemuda Muslim.',
    isActive: true,
  },
]

export const INITIAL_CLASS_SCHEDULES = [
  // Senin (dayOfWeek: 1)
  { id: 'sch-sd-1', unitId: 'sd', classId: 'cls-sd-6a', subjectId: 'sub-sd-mtk', teacherId: 110, teacherNiy: '021718010', teacherName: 'Aprilia Sri Wayhuni, S.Pd', dayOfWeek: 1, dayName: 'Senin', startTime: '07:30', endTime: '09:00', academicYear: '2026/2027', notes: 'Matematika kelas 6A' },
  { id: 'sch-sd-2', unitId: 'sd', classId: 'cls-sd-6a', subjectId: 'sub-sd-pai', teacherId: 113, teacherNiy: '021718013', teacherName: 'Nasrul, S.Pd.I.Gr', dayOfWeek: 1, dayName: 'Senin', startTime: '09:30', endTime: '11:00', academicYear: '2026/2027', notes: 'PAI kelas 6A' },
  { id: 'sch-sd-3', unitId: 'sd', classId: 'cls-sd-1a', subjectId: 'sub-sd-tmt', teacherId: 105, teacherNiy: '021719005', teacherName: 'Safira Martin, S.Pd', dayOfWeek: 1, dayName: 'Senin', startTime: '07:30', endTime: '09:30', academicYear: '2026/2027', notes: 'Tematik kelas 1A' },
  // Selasa (dayOfWeek: 2)
  { id: 'sch-sd-4', unitId: 'sd', classId: 'cls-sd-2a', subjectId: 'sub-sd-tmt', teacherId: 106, teacherNiy: '021720006', teacherName: 'Yesi Dania, S.Pd', dayOfWeek: 2, dayName: 'Selasa', startTime: '07:30', endTime: '09:00', academicYear: '2026/2027', notes: 'Tematik kelas 2A' },
  { id: 'sch-sd-5', unitId: 'sd', classId: 'cls-sd-3a', subjectId: 'sub-sd-thf', teacherId: 107, teacherNiy: '021721007', teacherName: 'Silfha Al Jannah, S.Pd', dayOfWeek: 2, dayName: 'Selasa', startTime: '07:30', endTime: '09:00', academicYear: '2026/2027', notes: 'Setoran hafalan juz 30' },
  { id: 'sch-sd-6', unitId: 'sd', classId: 'cls-sd-5a', subjectId: 'sub-sd-big', teacherId: 112, teacherNiy: '021723012', teacherName: 'Bella Shantika, S.Pd', dayOfWeek: 2, dayName: 'Selasa', startTime: '09:30', endTime: '11:00', academicYear: '2026/2027', notes: 'Bahasa Inggris kelas 5A' },
  // Rabu (dayOfWeek: 3)
  { id: 'sch-sd-7', unitId: 'sd', classId: 'cls-sd-3a', subjectId: 'sub-sd-mtk', teacherId: 110, teacherNiy: '021718010', teacherName: 'Aprilia Sri Wayhuni, S.Pd', dayOfWeek: 3, dayName: 'Rabu', startTime: '08:00', endTime: '09:30', academicYear: '2026/2027', notes: 'Matematika kelas 3A' },
  { id: 'sch-sd-8', unitId: 'sd', classId: 'cls-sd-5a', subjectId: 'sub-sd-tmt', teacherId: 109, teacherNiy: '021720009', teacherName: 'Rima Melati, S.Pd', dayOfWeek: 3, dayName: 'Rabu', startTime: '07:30', endTime: '09:00', academicYear: '2026/2027', notes: 'Tematik kelas 5A' },
  { id: 'sch-sd-9', unitId: 'sd', classId: 'cls-sd-4a', subjectId: 'sub-sd-pjk', teacherId: 116, teacherNiy: '021720016', teacherName: 'Budi Prabowo, S.Pd.Gr', dayOfWeek: 3, dayName: 'Rabu', startTime: '07:30', endTime: '09:00', academicYear: '2026/2027', notes: 'PJOK lapangan' },
  // Kamis (dayOfWeek: 4)
  { id: 'sch-sd-10', unitId: 'sd', classId: 'cls-sd-4a', subjectId: 'sub-sd-tmt', teacherId: 108, teacherNiy: '021723008', teacherName: 'Rahayu Nuraisyah, S.Pd', dayOfWeek: 4, dayName: 'Kamis', startTime: '07:30', endTime: '09:30', academicYear: '2026/2027', notes: 'Tematik kelas 4A' },
  { id: 'sch-sd-11', unitId: 'sd', classId: 'cls-sd-1a', subjectId: 'sub-sd-tmt', teacherId: 111, teacherNiy: '021722011', teacherName: 'Nova Putri Ayu, S.Pd', dayOfWeek: 4, dayName: 'Kamis', startTime: '09:30', endTime: '11:00', academicYear: '2026/2027', notes: 'Literasi & membaca kelas 1A' },
  { id: 'sch-sd-12', unitId: 'sd', classId: 'cls-sd-2a', subjectId: 'sub-sd-thf', teacherId: 114, teacherNiy: '021721014', teacherName: 'Reni Defrianti, S.Pd', dayOfWeek: 4, dayName: 'Kamis', startTime: '07:30', endTime: '09:00', academicYear: '2026/2027', notes: 'Tahfidz kelas 2A' },
  // Jumat (dayOfWeek: 5)
  { id: 'sch-sd-13', unitId: 'sd', classId: 'cls-sd-3a', subjectId: 'sub-sd-pai', teacherId: 113, teacherNiy: '021718013', teacherName: 'Nasrul, S.Pd.I.Gr', dayOfWeek: 5, dayName: 'Jumat', startTime: '07:30', endTime: '09:00', academicYear: '2026/2027', notes: 'Adab & pembiasaan Jumat' },
  { id: 'sch-sd-14', unitId: 'sd', classId: 'cls-sd-4a', subjectId: 'sub-sd-mtk', teacherId: 115, teacherNiy: '021719015', teacherName: 'Diana Mardatillah, S.Pd.GSD', dayOfWeek: 5, dayName: 'Jumat', startTime: '07:30', endTime: '09:00', academicYear: '2026/2027', notes: 'Matematika kelas 4A' },
  { id: 'sch-sd-15', unitId: 'sd', classId: 'cls-sd-5a', subjectId: 'sub-sd-thf', teacherId: 118, teacherNiy: '021725018', teacherName: 'Tazkia Febrina, S.Pd', dayOfWeek: 5, dayName: 'Jumat', startTime: '09:15', endTime: '10:45', academicYear: '2026/2027', notes: 'Tahfidz kelas 5A' },
  // Sabtu (dayOfWeek: 6)
  { id: 'sch-sd-16', unitId: 'sd', classId: 'cls-sd-2a', subjectId: 'sub-sd-sbd', teacherId: 117, teacherNiy: '021725017', teacherName: 'Shinta Harzona, S.Pd', dayOfWeek: 6, dayName: 'Sabtu', startTime: '08:00', endTime: '09:30', academicYear: '2026/2027', notes: 'Seni Budaya & Prakarya 2A' },
  { id: 'sch-sd-17', unitId: 'sd', classId: 'cls-sd-6a', subjectId: 'sub-sd-pjk', teacherId: 116, teacherNiy: '021720016', teacherName: 'Budi Prabowo, S.Pd.Gr', dayOfWeek: 6, dayName: 'Sabtu', startTime: '08:00', endTime: '09:30', academicYear: '2026/2027', notes: 'Senam & kebugaran pagi' },
  // Unit lain (SMP, TK, SMA)
  {
    id: 'sch-smp-1',
    unitId: 'smp',
    classId: 'cls-smp-7a',
    subjectId: 'sub-smp-pai',
    teacherId: 1,
    teacherNiy: '049005069',
    teacherName: 'Erianto, S.Ag, M.Pd.I',
    dayOfWeek: 1,
    dayName: 'Senin',
    startTime: '08:00',
    endTime: '09:30',
    academicYear: '2026/2027',
    notes: '',
  },
  {
    id: 'sch-tk-1',
    unitId: 'tk',
    classId: 'cls-tk-b1',
    subjectId: 'sub-tk-str',
    teacherId: 5,
    teacherNiy: '029011052',
    teacherName: 'Irmawati, S.Pd',
    dayOfWeek: 2,
    dayName: 'Selasa',
    startTime: '08:00',
    endTime: '10:00',
    academicYear: '2026/2027',
    notes: '',
  },
  {
    id: 'sch-sma-1',
    unitId: 'sma',
    classId: 'cls-sma-10a',
    subjectId: 'sub-sma-pai',
    teacherId: 14,
    teacherNiy: '019001015',
    teacherName: 'Dr. Hendri Saputra, M.Pd',
    dayOfWeek: 1,
    dayName: 'Senin',
    startTime: '08:00',
    endTime: '09:30',
    academicYear: '2026/2027',
    notes: 'Pembinaan PAI Kelas X-A',
  },
]

export const INITIAL_STUDENTS = [
  {
    id: 'std-sd-01',
    unitId: 'sd',
    classId: 'cls-sd-6a',
    nis: '2106001',
    nisn: '0134567801',
    fullName: 'Muhammad Farhan Al-Aziz',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: 'Hendra Wijaya',
    parentPhone: '081270001101',
    address: 'Jl. Cendekia No. 12',
  },
  {
    id: 'std-sd-02',
    unitId: 'sd',
    classId: 'cls-sd-6a',
    nis: '2106002',
    nisn: '0134567802',
    fullName: 'Aisyah Humaira Putri',
    gender: 'Perempuan',
    status: 'Aktif',
    parentName: 'Ratna Dewi',
    parentPhone: '081270001102',
    address: 'Jl. Melati No. 8',
  },
  {
    id: 'std-sd-03',
    unitId: 'sd',
    classId: 'cls-sd-6a',
    nis: '2106003',
    nisn: '0134567803',
    fullName: 'Zaidan Hakim Pratama',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: 'Ahmad Ridwan',
    parentPhone: '081270001103',
    address: 'Komplek Attin Asri Blok B2',
  },
  {
    id: 'std-sd-04',
    unitId: 'sd',
    classId: 'cls-sd-3a',
    nis: '2403001',
    nisn: '0164567804',
    fullName: 'Khadijah Azzahra',
    gender: 'Perempuan',
    status: 'Aktif',
    parentName: 'Siti Aminah',
    parentPhone: '081270001104',
    address: 'Jl. Anggrek No. 19',
  },
  {
    id: 'std-sd-05',
    unitId: 'sd',
    classId: 'cls-sd-3a',
    nis: '2403002',
    nisn: '0164567805',
    fullName: 'Rayyan Malik Ibrahim',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: 'Budi Santoso',
    parentPhone: '081270001105',
    address: 'Jl. Kenanga No. 5',
  },
  {
    id: 'std-sd-06',
    unitId: 'sd',
    classId: 'cls-sd-1a',
    nis: '2601001',
    nisn: '0184567806',
    fullName: 'Nayla Syifa Kamila',
    gender: 'Perempuan',
    status: 'Aktif',
    parentName: 'Yulia Fitri',
    parentPhone: '081270001106',
    address: 'Jl. Cempaka No. 14',
  },
  {
    id: 'std-sd-13',
    unitId: 'sd',
    classId: 'cls-sd-1a',
    nis: '2601002',
    nisn: '0184567813',
    fullName: 'Alif Pratama Putra',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: 'Rahmad Hidayat',
    parentPhone: '081270001113',
    address: 'Jl. Melur No. 11',
  },
  {
    id: 'std-sd-07',
    unitId: 'sd',
    classId: 'cls-sd-2a',
    nis: '2502001',
    nisn: '0174567807',
    fullName: 'Umar Al-Faruq',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: 'Ridwan Kamil',
    parentPhone: '081270001107',
    address: 'Jl. Flamboyan No. 3',
  },
  {
    id: 'std-sd-08',
    unitId: 'sd',
    classId: 'cls-sd-2a',
    nis: '2502002',
    nisn: '0174567808',
    fullName: 'Maryam Az-Zahra',
    gender: 'Perempuan',
    status: 'Aktif',
    parentName: 'Fatimah Azhari',
    parentPhone: '081270001108',
    address: 'Jl. Mawar No. 9',
  },
  {
    id: 'std-sd-09',
    unitId: 'sd',
    classId: 'cls-sd-4a',
    nis: '2304001',
    nisn: '0154567809',
    fullName: 'Abdullah Azzam',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: 'Syamsul Bahri',
    parentPhone: '081270001109',
    address: 'Jl. Imam Bonjol No. 21',
  },
  {
    id: 'std-sd-10',
    unitId: 'sd',
    classId: 'cls-sd-4a',
    nis: '2304002',
    nisn: '0154567810',
    fullName: 'Salma Nafisa',
    gender: 'Perempuan',
    status: 'Aktif',
    parentName: 'Fitri Handayani',
    parentPhone: '081270001110',
    address: 'Jl. Sudirman No. 17',
  },
  {
    id: 'std-sd-11',
    unitId: 'sd',
    classId: 'cls-sd-5a',
    nis: '2205001',
    nisn: '0144567811',
    fullName: 'Habibie Al-Fatih',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: 'Hendri Saputra',
    parentPhone: '081270001111',
    address: 'Jl. Diponegoro No. 4',
  },
  {
    id: 'std-sd-12',
    unitId: 'sd',
    classId: 'cls-sd-5a',
    nis: '2205002',
    nisn: '0144567812',
    fullName: 'Zahra Salsabila',
    gender: 'Perempuan',
    status: 'Aktif',
    parentName: 'Nadia Kartika',
    parentPhone: '081270001112',
    address: 'Jl. Ahmad Yani No. 29',
  },
  {
    id: 'std-smp-01',
    unitId: 'smp',
    classId: 'cls-smp-7a',
    nis: '2607001',
    nisn: '0124567901',
    fullName: 'Fathan Abdillah',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: 'Zulfikar',
    parentPhone: '081270002201',
    address: 'Jl. Merdeka No. 31',
  },
  {
    id: 'std-smp-02',
    unitId: 'smp',
    classId: 'cls-smp-7a',
    nis: '2607002',
    nisn: '0124567902',
    fullName: 'Hafshah Maulida',
    gender: 'Perempuan',
    status: 'Aktif',
    parentName: 'Nadia Rahma',
    parentPhone: '081270002202',
    address: 'Jl. Sudirman No. 10',
  },
  {
    id: 'std-tk-01',
    unitId: 'tk',
    classId: 'cls-tk-b1',
    nis: '2600001',
    nisn: '',
    fullName: 'Arkananta Bilal',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: 'Dian Permata',
    parentPhone: '081270003301',
    address: 'Jl. Cendekia No. 7',
  },
  {
    id: 'std-sma-01',
    unitId: 'sma',
    classId: 'cls-sma-10a',
    nis: '2610001',
    nisn: '0104568001',
    fullName: 'Muhammad Al-Fatih',
    gender: 'Laki-laki',
    status: 'Aktif',
    parentName: 'Ahmad Syafii',
    parentPhone: '081270004401',
    address: 'Jl. Khatib Sulaiman No. 22',
  },
  {
    id: 'std-sma-02',
    unitId: 'sma',
    classId: 'cls-sma-10a',
    nis: '2610002',
    nisn: '0104568002',
    fullName: 'Amina Azzahra',
    gender: 'Perempuan',
    status: 'Aktif',
    parentName: 'Ratna Sari',
    parentPhone: '081270004402',
    address: 'Jl. Veteran No. 18',
  },
]

// Pembangun presensi siswa SD periode 01–10 Desember 2026 (Senin-Sabtu; Minggu 06 Des libur)
function buildDemoSdStudentAttendances() {
  const dates = [
    '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05',
    '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10',
  ]
  const sdClasses = INITIAL_CLASSES.filter((c) => c.unitId === 'sd')
  const sdStudents = INITIAL_STUDENTS.filter((s) => s.unitId === 'sd')
  const out = []
  let seq = 1
  dates.forEach((dt) => {
    sdClasses.forEach((cls) => {
      const studentsInClass = sdStudents.filter((st) => st.classId === cls.id)
      studentsInClass.forEach((st, idx) => {
        let status = 'Hadir'
        let notes = ''
        if (dt === '2026-12-07' && st.id === 'std-sd-03') {
          status = 'Sakit'
          notes = 'Demam ringan, konfirmasi orang tua via WA'
        } else if (dt === '2026-12-03' && st.id === 'std-sd-09') {
          status = 'Izin'
          notes = 'Izin keperluan keluarga'
        } else if (dt === '2026-12-05' && st.id === 'std-sd-02') {
          status = 'Sakit'
          notes = 'Batuk pilek, istirahat di rumah'
        } else if (dt === '2026-12-09' && st.id === 'std-sd-05') {
          status = 'Izin'
          notes = 'Kontrol kesehatan gigi'
        }
        out.push({
          id: `satt-sd-${seq++}`,
          unitId: 'sd',
          studentId: st.id,
          classId: cls.id,
          attendanceMode: 'homeroom_daily',
          scheduleId: null,
          subjectId: null,
          attendanceDate: dt,
          status,
          notes,
          recordedByStaffId: cls.homeroomTeacherId,
          recordedByName: cls.homeroomTeacherName,
        })
      })
    })
  })
  return out
}

export const INITIAL_STUDENT_ATTENDANCES = [
  ...buildDemoSdStudentAttendances(),
  {
    id: 'satt-smp-1',
    unitId: 'smp',
    studentId: 'std-smp-01',
    classId: 'cls-smp-7a',
    attendanceMode: 'homeroom_daily',
    scheduleId: null,
    subjectId: null,
    attendanceDate: '2026-12-07',
    status: 'Hadir',
    notes: '',
    recordedByStaffId: 1,
    recordedByName: 'Erianto, S.Ag, M.Pd.I',
  },
  {
    id: 'satt-smp-2',
    unitId: 'smp',
    studentId: 'std-smp-02',
    classId: 'cls-smp-7a',
    attendanceMode: 'homeroom_daily',
    scheduleId: null,
    subjectId: null,
    attendanceDate: '2026-12-07',
    status: 'Izin',
    notes: 'Mengikuti lomba karya ilmiah remaja',
    recordedByStaffId: 1,
    recordedByName: 'Erianto, S.Ag, M.Pd.I',
  },
]

export const INITIAL_GATE_DUTY_SCHEDULES = [
  { id: 'gds-1', unitId: 'sd', staffId: 116, staffNiy: '021720016', staffName: 'Budi Prabowo, S.Pd.Gr', dayOfWeek: 1, dayName: 'Senin', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Penyambutan siswa gerbang utama' },
  { id: 'gds-2', unitId: 'sd', staffId: 102, staffNiy: '021719002', staffName: 'Mega Puspa Rina, S.Pd', dayOfWeek: 1, dayName: 'Senin', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Gerbang selatan' },
  { id: 'gds-3', unitId: 'sd', staffId: 105, staffNiy: '021719005', staffName: 'Safira Martin, S.Pd', dayOfWeek: 2, dayName: 'Selasa', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Penyambutan siswa gerbang utama' },
  { id: 'gds-4', unitId: 'sd', staffId: 103, staffNiy: '021722003', staffName: 'Gea Ovitriyani, S.Pd', dayOfWeek: 2, dayName: 'Selasa', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Gerbang selatan' },
  { id: 'gds-5', unitId: 'sd', staffId: 106, staffNiy: '021720006', staffName: 'Yesi Dania, S.Pd', dayOfWeek: 3, dayName: 'Rabu', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Gerbang utama' },
  { id: 'gds-6', unitId: 'sd', staffId: 104, staffNiy: '021720004', staffName: 'Elisa Pitriani, S.Pd', dayOfWeek: 3, dayName: 'Rabu', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Gerbang selatan' },
  { id: 'gds-7', unitId: 'sd', staffId: 113, staffNiy: '021718013', staffName: 'Nasrul, S.Pd.I.Gr', dayOfWeek: 4, dayName: 'Kamis', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Gerbang utama' },
  { id: 'gds-8', unitId: 'sd', staffId: 111, staffNiy: '021722011', staffName: 'Nova Putri Ayu, S.Pd', dayOfWeek: 4, dayName: 'Kamis', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Gerbang selatan' },
  { id: 'gds-9', unitId: 'sd', staffId: 109, staffNiy: '021720009', staffName: 'Rima Melati, S.Pd', dayOfWeek: 5, dayName: 'Jumat', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Gerbang utama' },
  { id: 'gds-10', unitId: 'sd', staffId: 114, staffNiy: '021721014', staffName: 'Reni Defrianti, S.Pd', dayOfWeek: 5, dayName: 'Jumat', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Gerbang selatan' },
  { id: 'gds-11', unitId: 'sd', staffId: 110, staffNiy: '021718010', staffName: 'Aprilia Sri Wayhuni, S.Pd', dayOfWeek: 6, dayName: 'Sabtu', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Gerbang utama' },
  { id: 'gds-12', unitId: 'sd', staffId: 118, staffNiy: '021725018', staffName: 'Tazkia Febrina, S.Pd', dayOfWeek: 6, dayName: 'Sabtu', shiftName: 'Piket', startTime: '06:40', endTime: '07:15', isActive: true, notes: 'Gerbang selatan' },
  {
    id: 'gds-smp-1',
    unitId: 'smp',
    staffId: 1,
    staffNiy: '049005069',
    staffName: 'Erianto, S.Ag, M.Pd.I',
    dayOfWeek: 1,
    dayName: 'Senin',
    shiftName: 'Piket',
    startTime: '06:40',
    endTime: '07:15',
    isActive: true,
    notes: 'Gerbang utama SMP',
  },
]

function buildDemoSdGateDutyAttendances() {
  const dates = [
    { iso: '2026-12-01', dow: 2 },
    { iso: '2026-12-02', dow: 3 },
    { iso: '2026-12-03', dow: 4 },
    { iso: '2026-12-04', dow: 5 },
    { iso: '2026-12-05', dow: 6 },
    { iso: '2026-12-07', dow: 1 },
    { iso: '2026-12-08', dow: 2 },
    { iso: '2026-12-09', dow: 3 },
    { iso: '2026-12-10', dow: 4 },
  ]
  const out = []
  let seq = 1
  dates.forEach(({ iso, dow }, dIdx) => {
    const schedules = INITIAL_GATE_DUTY_SCHEDULES.filter((g) => g.unitId === 'sd' && g.dayOfWeek === dow)
    schedules.forEach((sch, sIdx) => {
      // Gea Ovitriyani (staffId 103) izin pribadi pada 2026-12-08 -> dicatat Izin/Digantikan, sisanya Hadir < 07:15
      const isGeaLeave = sch.staffId === 103 && iso === '2026-12-08'
      if (isGeaLeave) return
      const min = 41 + ((dIdx * 5 + sIdx * 11) % 31) // 06:41 - 07:11 WIB
      const hhmm = `${min >= 60 ? '07' : '06'}:${String(min % 60).padStart(2, '0')}:00`
      out.push({
        id: `gda-${seq++}`,
        unitId: 'sd',
        dutyScheduleId: sch.id,
        dutyDate: iso,
        dayOfWeek: dow,
        shiftName: 'Piket',
        scheduledStart: '06:40',
        scheduledEnd: '07:15',
        staffId: sch.staffId,
        staffNiy: sch.staffNiy,
        staffName: sch.staffName,
        checkInTime: `${iso}T${hhmm}+07:00`,
        attendanceStatus: 'Hadir',
        latitude: -6.28955,
        longitude: 106.79244,
        distanceMeters: 6 + ((seq * 3) % 14),
        radiusMeters: 75,
        accuracyMeters: 12,
        locationName: 'SDIT Attin Sumbar',
        notes: sIdx === 0 ? 'Gerbang utama dibuka tepat waktu, arus antar jemput tertib.' : 'Penyambutan siswa & pengecekan kerapian seragam.',
      })
    })
  })
  return out
}

export const INITIAL_GATE_DUTY_ATTENDANCES = buildDemoSdGateDutyAttendances()

export const INITIAL_GATE_DUTY_LOGS = [
  {
    id: 'gdl-1',
    unitId: 'sd',
    dutyScheduleId: 'gds-3',
    logDate: '2026-12-01',
    eventTime: '2026-12-01T07:14:00+07:00',
    logType: 'Kejadian Harian',
    studentId: null,
    studentName: '',
    classId: null,
    className: '',
    lateMinutes: 0,
    reason: 'Penyambutan siswa pagi hari pertama Desember berjalan lancar dan tertib.',
    followUp: 'Kondusif',
    recordedByStaffId: 105,
    recordedByName: 'Safira Martin, S.Pd',
  },
  {
    id: 'gdl-2',
    unitId: 'sd',
    dutyScheduleId: 'gds-5',
    logDate: '2026-12-02',
    eventTime: '2026-12-02T07:18:00+07:00',
    logType: 'Siswa Terlambat',
    studentId: 'std-sd-07',
    studentName: 'Umar Al-Faruq',
    classId: 'cls-sd-2a',
    className: '2A Al-Ikhlas',
    lateMinutes: 8,
    reason: 'Hujan lebat di perjalanan dari rumah ke sekolah.',
    followUp: 'Dicatat di buku piket dan diarahkan langsung masuk kelas 2A.',
    recordedByStaffId: 106,
    recordedByName: 'Yesi Dania, S.Pd',
  },
  {
    id: 'gdl-3',
    unitId: 'sd',
    dutyScheduleId: 'gds-7',
    logDate: '2026-12-03',
    eventTime: '2026-12-03T10:20:00+07:00',
    logType: 'Izin Keluar',
    studentId: 'std-sd-04',
    studentName: 'Khadijah Azzahra',
    classId: 'cls-sd-3a',
    className: '3A Al-Kautsar',
    lateMinutes: 0,
    reason: 'Dijemput orang tua karena jadwal kontrol dokter gigi.',
    followUp: 'Sudah dikonfirmasi wali kelas Silfha Al Jannah, S.Pd & orang tua menandatangani izin keluar.',
    recordedByStaffId: 113,
    recordedByName: 'Nasrul, S.Pd.I.Gr',
  },
  {
    id: 'gdl-4',
    unitId: 'sd',
    dutyScheduleId: 'gds-9',
    logDate: '2026-12-04',
    eventTime: '2026-12-04T07:15:00+07:00',
    logType: 'Kejadian Harian',
    studentId: null,
    studentName: '',
    classId: null,
    className: '',
    lateMinutes: 0,
    reason: 'Kegiatan Jumat Bersih dan infaq pagi siswa berjalan tertib hingga batas piket 07:15 WIB.',
    followUp: 'Kondusif',
    recordedByStaffId: 109,
    recordedByName: 'Rima Melati, S.Pd',
  },
  {
    id: 'gdl-5',
    unitId: 'sd',
    dutyScheduleId: 'gds-11',
    logDate: '2026-12-05',
    eventTime: '2026-12-05T07:20:00+07:00',
    logType: 'Siswa Terlambat',
    studentId: 'std-sd-11',
    studentName: 'Habibie Al-Fatih',
    classId: 'cls-sd-5a',
    className: '5A Al-Kahfi',
    lateMinutes: 5,
    reason: 'Terlambat berangkat mengikuti senam pagi Sabtu.',
    followUp: 'Diarahkan bergabung ke barisan senam pagi.',
    recordedByStaffId: 110,
    recordedByName: 'Aprilia Sri Wayhuni, S.Pd',
  },
  {
    id: 'gdl-6',
    unitId: 'sd',
    dutyScheduleId: 'gds-1',
    logDate: '2026-12-07',
    eventTime: '2026-12-07T07:12:00+07:00',
    logType: 'Siswa Terlambat',
    studentId: 'std-sd-03',
    studentName: 'Zaidan Hakim Pratama',
    classId: 'cls-sd-6a',
    className: '6A Al-Fatih',
    lateMinutes: 12,
    reason: 'Ban kendaraan orang tua bocor di perjalanan',
    followUp: 'Sudah dicatat & diarahkan mengikuti baris masuk kelas',
    recordedByStaffId: 116,
    recordedByName: 'Budi Prabowo, S.Pd.Gr',
  },
  {
    id: 'gdl-7',
    unitId: 'sd',
    dutyScheduleId: 'gds-2',
    logDate: '2026-12-07',
    eventTime: '2026-12-07T07:15:00+07:00',
    logType: 'Kejadian Harian',
    studentId: null,
    studentName: '',
    classId: null,
    className: '',
    lateMinutes: 0,
    reason: 'Arus antar jemput pagi berjalan tertib hingga batas piket pukul 07:15 WIB.',
    followUp: 'Kondusif',
    recordedByStaffId: 102,
    recordedByName: 'Mega Puspa Rina, S.Pd',
  },
  {
    id: 'gdl-8',
    unitId: 'sd',
    dutyScheduleId: 'gds-3',
    logDate: '2026-12-08',
    eventTime: '2026-12-08T07:15:00+07:00',
    logType: 'Kejadian Harian',
    studentId: null,
    studentName: '',
    classId: null,
    className: '',
    lateMinutes: 0,
    reason: 'Kedatangan siswa kelas 1-6 tertib; petugas pendamping piket Gea Ovitriyani izin pribadi disetujui Kepsek.',
    followUp: 'Kondusif',
    recordedByStaffId: 105,
    recordedByName: 'Safira Martin, S.Pd',
  },
  {
    id: 'gdl-9',
    unitId: 'sd',
    dutyScheduleId: 'gds-6',
    logDate: '2026-12-09',
    eventTime: '2026-12-09T09:10:00+07:00',
    logType: 'Izin Masuk',
    studentId: 'std-sd-05',
    studentName: 'Rayyan Malik Ibrahim',
    classId: 'cls-sd-3a',
    className: '3A Al-Kautsar',
    lateMinutes: 0,
    reason: 'Siswa masuk menyusul setelah kontrol kesehatan gigi pagi.',
    followUp: 'Diantar orang tua ke pos gerbang dan diterima dengan surat keterangan kontrol.',
    recordedByStaffId: 104,
    recordedByName: 'Elisa Pitriani, S.Pd',
  },
  {
    id: 'gdl-10',
    unitId: 'sd',
    dutyScheduleId: 'gds-7',
    logDate: '2026-12-10',
    eventTime: '2026-12-10T07:15:00+07:00',
    logType: 'Kejadian Harian',
    studentId: null,
    studentName: '',
    classId: null,
    className: '',
    lateMinutes: 0,
    reason: 'Seluruh siswa hadir sebelum bel pembiasaan pagi berbunyi.',
    followUp: 'Kondusif',
    recordedByStaffId: 113,
    recordedByName: 'Nasrul, S.Pd.I.Gr',
  },
]

export const INITIAL_SAFE_SCHOOL_REPORTS = [
  {
    id: 'ssr-1',
    ticketCode: 'SA-2026-8421',
    unitId: 'sd',
    reporterRole: 'Siswa',
    involvementType: 'Terjadi pada saya',
    category: 'Perundungan (Bullying)',
    incidentDate: '2026-12-05',
    location: 'Koridor',
    incidentTimePeriod: 'Siang',
    locationDetail: 'Koridor Gedung A dekat tangga lantai 2',
    chronology:
      'Saat jam istirahat kedua, tas dan buku tulis saya disembunyikan oleh kakak kelas dan diejek berulang kali selama dua hari terakhir sehingga saya takut ke kantin.',
    involvedParties: [
      { nameOrTrait: 'Siswa kelas 6 berjaket biru', className: 'Kelas 6', partyRole: 'Pelaku' },
    ],
    evidenceFiles: [],
    isAnonymous: true,
    reporterName: null,
    reporterPhone: null,
    reporterRelationDetail: null,
    isUrgent: true,
    status: 'Ditangani',
    internalNotes: 'Wali kelas & guru BK sudah dipanggil untuk mediasi terpisah tanpa konfrontasi langsung.',
    publicNotes: 'Laporan sudah diverifikasi dan sedang ditindaklanjuti oleh Kepala Sekolah serta tim pendamping siswa.',
    handledByName: 'Yulmaidar, S.Pd',
    handledAt: '2026-12-06T09:15:00+07:00',
    createdAt: '2026-12-05T14:20:00+07:00',
    updatedAt: '2026-12-06T09:15:00+07:00',
    timeline: [
      {
        id: 'ssrl-1',
        status: 'Masuk',
        publicNote: 'Laporan telah diterima oleh sistem Sekolah Aman dan menunggu verifikasi tim berwenang.',
        internalNote: 'Laporan baru masuk dengan penanda Mendesak.',
        actorName: 'Sistem Sekolah Aman',
        actorRole: 'Sistem',
        createdAt: '2026-12-05T14:20:00+07:00',
      },
      {
        id: 'ssrl-2',
        status: 'Diverifikasi',
        publicNote: 'Laporan telah diverifikasi oleh pimpinan unit sekolah.',
        internalNote: 'Koordinasi awal dengan pembina kesiswaan.',
        actorName: 'Yulmaidar, S.Pd',
        actorRole: 'Kepala Sekolah',
        createdAt: '2026-12-05T16:00:00+07:00',
      },
      {
        id: 'ssrl-3',
        status: 'Ditangani',
        publicNote: 'Laporan sudah diverifikasi dan sedang ditindaklanjuti oleh Kepala Sekolah serta tim pendamping siswa.',
        internalNote: 'Wali kelas & guru BK sudah dipanggil untuk mediasi terpisah.',
        actorName: 'Yulmaidar, S.Pd',
        actorRole: 'Kepala Sekolah',
        createdAt: '2026-12-06T09:15:00+07:00',
      },
    ],
  },
  {
    id: 'ssr-2',
    ticketCode: 'SA-2026-3197',
    unitId: 'smp',
    reporterRole: 'Orang Tua/Wali',
    involvementType: 'Saya melihat/mendengar',
    category: 'Perundungan Siber',
    incidentDate: '2026-12-06',
    location: 'Media Sosial/Online',
    incidentTimePeriod: 'Malam',
    locationDetail: 'Grup chat kelas tidak resmi',
    chronology:
      'Terdapat penyebaran tangkapan layar editan yang merendahkan salah satu siswa baru di grup chat siswa pada malam hari.',
    involvedParties: [
      { nameOrTrait: 'Admin grup chat siswa kelas 7', className: 'VII', partyRole: 'Saksi / Terkait' },
    ],
    evidenceFiles: [],
    isAnonymous: false,
    reporterName: 'Ibu Nadia Rahma',
    reporterPhone: '081270002202',
    reporterRelationDetail: 'Wali Murid Kelas VII-A',
    isUrgent: false,
    status: 'Masuk',
    internalNotes: '',
    publicNotes: '',
    handledByName: null,
    handledAt: null,
    createdAt: '2026-12-06T20:10:00+07:00',
    updatedAt: '2026-12-06T20:10:00+07:00',
    timeline: [
      {
        id: 'ssrl-4',
        status: 'Masuk',
        publicNote: 'Laporan telah diterima oleh sistem Sekolah Aman dan menunggu verifikasi tim berwenang.',
        internalNote: 'Laporan baru dari wali murid SMP.',
        actorName: 'Sistem Sekolah Aman',
        actorRole: 'Sistem',
        createdAt: '2026-12-06T20:10:00+07:00',
      },
    ],
  },
]

// ==============================================================================
// KONSTANTA & SEED MODUL JURNAL HARIAN MENGAJAR (MAPEL & WALI KELAS)
// ==============================================================================

export const JOURNAL_EXECUTION_STATUSES = [
  'Terlaksana',
  'Penugasan Mandiri',
  'Digantikan / Tidak Terlaksana',
]

export const JOURNAL_LEARNING_OUTCOMES = [
  'Tercapai',
  'Tercapai Sebagian',
  'Belum Tercapai',
]

export const HOMEROOM_HABITUATION_DEFAULTS = [
  'Apel / Doa Pagi',
  'Kebersihan & Kerapian Kelas',
  'Literasi / Pembiasaan Ibadah',
  'Pengecekan Atribut / Seragam',
]

export const STUDENT_NOTE_CATEGORIES = [
  'Apresiasi / Prestasi',
  'Pembinaan Perilaku',
  'Kesulitan Belajar',
  'Kesehatan / Izin',
  'Komunikasi Orang Tua',
]

// Pembangun Jurnal Mengajar Guru Mapel unit SD periode 01–10 Desember 2026
const SD_DEMO_TOPICS = {
  'sub-sd-mtk': [
    'Operasi Hitung Campuran Bilangan Bulat & Soal Cerita',
    'Pecahan Senilai, Perbandingan, dan Operasi Dasar',
    'Bangun Datar: Keliling dan Luas Persegi Panjang & Segitiga',
    'Pengukuran Panjang, Berat, dan Waktu dalam Kehidupan Sehari-hari',
  ],
  'sub-sd-pai': [
    'Adab Menghormati Orang Tua dan Guru (QS. Luqman: 14)',
    'Tata Cara Wudhu dan Bacaan Shalat Wajib yang Benar',
    'Kisah Keteladanan Nabi Muhammad SAW dalam Kejujuran (Al-Amin)',
  ],
  'sub-sd-thf': [
    'Murojaah & Setoran Hafalan Surah Al-Mulk / Juz 30',
    'Tahsin Makharijul Huruf dan Hukum Mad Thabi’i',
    'Setoran Hafalan Surah An-Naba ayat 1-20 & Tajwid',
  ],
  'sub-sd-tmt': [
    'Teks Eksplanasi dan Kosakata Baku Lingkungan Sekolah',
    'Keragaman Budaya Minangkabau dan Sikap Toleransi',
    'Mengenal Perubahan Wujud Benda di Sekitar Kita',
    'Menulis Paragraf Deskriptif Sederhana & Tanda Baca',
  ],
  'sub-sd-big': [
    'Daily Routines & Telling Time in English',
    'Vocabulary: Classroom Objects and Simple Commands',
  ],
  'sub-sd-pjk': [
    'Kombinasi Gerak Lokomotor, Non-Lokomotor & Permainan Kecil',
    'Senam Kebugaran Pagi dan Latihan Kelenturan Tubuh',
  ],
  'sub-sd-sbd': [
    'Membuat Kolase dan Prakarya dari Bahan Alam Ramah Lingkungan',
  ],
}

function buildDemoSdTeachingJournals() {
  const dates = [
    { iso: '2026-12-01', dow: 2 },
    { iso: '2026-12-02', dow: 3 },
    { iso: '2026-12-03', dow: 4 },
    { iso: '2026-12-04', dow: 5 },
    { iso: '2026-12-05', dow: 6 },
    { iso: '2026-12-07', dow: 1 },
    { iso: '2026-12-08', dow: 2 },
    { iso: '2026-12-09', dow: 3 },
    { iso: '2026-12-10', dow: 4 },
  ]
  const out = []
  let seq = 1
  dates.forEach(({ iso, dow }, dIdx) => {
    const schedules = INITIAL_CLASS_SCHEDULES.filter((s) => s.unitId === 'sd' && s.dayOfWeek === dow)
    schedules.forEach((sch, sIdx) => {
      const topics = SD_DEMO_TOPICS[sch.subjectId] || ['Materi Pembelajaran Harian']
      const topic = topics[(dIdx + sIdx) % topics.length]
      // Pada 2026-12-03 (Kamis), Rahayu Nuraisyah (108) sedang Cuti Sakit -> digantikan oleh Diana Mardatillah (115)
      const isSubstitute = sch.teacherId === 108 && iso === '2026-12-03'
      const actualTeacherId = isSubstitute ? 115 : sch.teacherId
      const actualTeacherNiy = isSubstitute ? '021719015' : sch.teacherNiy
      const actualTeacherName = isSubstitute ? 'Diana Mardatillah, S.Pd.GSD' : sch.teacherName

      const classAtt = INITIAL_STUDENT_ATTENDANCES.filter(
        (a) => a.classId === sch.classId && a.attendanceDate === iso && a.attendanceMode === 'homeroom_daily'
      )
      const summary = {
        hadir: classAtt.filter((a) => a.status === 'Hadir').length,
        sakit: classAtt.filter((a) => a.status === 'Sakit').length,
        izin: classAtt.filter((a) => a.status === 'Izin').length,
        alpa: classAtt.filter((a) => a.status === 'Alpa').length,
        source: classAtt.length > 0 ? 'auto' : 'manual',
        isAttendanceComplete: classAtt.length > 0,
      }

      const supervised = seq % 3 === 1
      out.push({
        id: `tj-sd-${seq++}`,
        unitId: 'sd',
        teacherId: actualTeacherId,
        teacherNiy: actualTeacherNiy,
        teacherName: actualTeacherName,
        classId: sch.classId,
        subjectId: sch.subjectId,
        scheduleId: sch.id,
        journalDate: iso,
        timeSlot: `${sch.startTime} - ${sch.endTime}`,
        isSubstitute,
        replacedTeacherId: isSubstitute ? 108 : null,
        replacedTeacherName: isSubstitute ? 'Rahayu Nuraisyah, S.Pd' : '',
        executionStatus: 'Terlaksana',
        topic,
        activitiesMethods: isSubstitute
          ? 'Pembelajaran kelas pengganti: pendampingan lembar kerja siswa & diskusi kelompok kecil.'
          : 'Apersepsi kontekstual, tanya jawab interaktif, latihan terstruktur, dan refleksi penutup.',
        learningOutcome: seq % 7 === 0 ? 'Tercapai Sebagian' : 'Tercapai',
        attendanceSummary: summary,
        notesObstacles: isSubstitute
          ? 'Menggantikan Rahayu Nuraisyah, S.Pd yang sedang cuti sakit.'
          : (seq % 5 === 0 ? 'Sebagian siswa memerlukan pengulangan latihan soal cerita.' : ''),
        photoUrls: [],
        supervisionNote: supervised ? 'Pelaksanaan pembelajaran tertib, metode variatif dan siswa aktif.' : '',
        noteAuthor: supervised ? 'Yulmaidar, S.Pd' : '',
        createdAt: `${iso}T${sch.endTime}:00+07:00`,
        updatedAt: `${iso}T${sch.endTime}:00+07:00`,
      })
    })
  })
  return out
}

function buildDemoSdHomeroomJournals() {
  const dates = [
    '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05',
    '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10',
  ]
  const sdClasses = INITIAL_CLASSES.filter((c) => c.unitId === 'sd')
  const out = []
  let seq = 1
  dates.forEach((dt, dIdx) => {
    sdClasses.forEach((cls, cIdx) => {
      // Lewati jurnal wali kelas Rahayu Nuraisyah (108) pada tanggal Cuti Sakit 03 & 04 Des 2026
      if (cls.homeroomTeacherId === 108 && (dt === '2026-12-03' || dt === '2026-12-04')) return

      const classAtt = INITIAL_STUDENT_ATTENDANCES.filter(
        (a) => a.classId === cls.id && a.attendanceDate === dt && a.attendanceMode === 'homeroom_daily'
      )
      const summary = {
        hadir: classAtt.filter((a) => a.status === 'Hadir').length,
        sakit: classAtt.filter((a) => a.status === 'Sakit').length,
        izin: classAtt.filter((a) => a.status === 'Izin').length,
        alpa: classAtt.filter((a) => a.status === 'Alpa').length,
        totalActive: classAtt.length,
        source: classAtt.length > 0 ? 'auto' : 'manual',
        isAttendanceComplete: classAtt.length > 0,
      }

      const studentNotes = []
      if (dt === '2026-12-07' && cls.id === 'cls-sd-6a') {
        studentNotes.push({
          id: 'hjsn-1',
          studentId: 'std-sd-03',
          studentName: 'Zaidan Hakim Pratama',
          studentNis: '2106003',
          category: 'Kesehatan / Izin',
          description: 'Tidak masuk karena demam ringan sejak tadi malam.',
          followUp: 'Orang tua sudah mengirim kabar via WhatsApp; akan dikirimkan tugas ringkas besok.',
        })
      } else if (dt === '2026-12-05' && cls.id === 'cls-sd-6a') {
        studentNotes.push({
          id: 'hjsn-2',
          studentId: 'std-sd-01',
          studentName: 'Muhammad Farhan Al-Aziz',
          studentNis: '2106001',
          category: 'Apresiasi / Prestasi',
          description: 'Tuntas menyetorkan hafalan Surah Al-Mulk dengan lancar.',
          followUp: 'Diberi bintang apresiasi kelas dan dilaporkan ke orang tua.',
        })
      } else if (dt === '2026-12-09' && cls.id === 'cls-sd-3a') {
        studentNotes.push({
          id: 'hjsn-3',
          studentId: 'std-sd-05',
          studentName: 'Rayyan Malik Ibrahim',
          studentNis: '2403002',
          category: 'Komunikasi Orang Tua',
          description: 'Masuk menyusul pukul 09:10 WIB setelah kontrol kesehatan gigi.',
          followUp: 'Sudah diterima kembali di kelas dan diberikan catatan materi pagi.',
        })
      }

      const supervised = (dIdx + cIdx) % 4 === 0
      out.push({
        id: `hj-sd-${seq++}`,
        unitId: 'sd',
        homeroomTeacherId: cls.homeroomTeacherId,
        homeroomTeacherNiy: cls.homeroomTeacherNiy,
        homeroomTeacherName: cls.homeroomTeacherName,
        classId: cls.id,
        journalDate: dt,
        habituationItems: [...HOMEROOM_HABITUATION_DEFAULTS],
        additionalHabituation: dIdx % 2 === 0
          ? 'Murojaah juz 30 & doa pagi bersama sebelum jam pelajaran pertama.'
          : 'Shalat Dhuha berjamaah dan membaca buku literasi 15 menit.',
        classCondition: 'Suasana kelas kondusif, piket kebersihan pagi sudah tuntas sebelum bel masuk.',
        attendanceSummary: summary,
        studentNotes,
        photoUrls: [],
        supervisionNote: supervised ? 'Pembiasaan pagi berjalan disiplin dan catatan siswa tertata baik.' : '',
        noteAuthor: supervised ? 'Yulmaidar, S.Pd' : '',
        createdAt: `${dt}T08:05:00+07:00`,
        updatedAt: `${dt}T08:05:00+07:00`,
      })
    })
  })
  return out
}

export const INITIAL_TEACHING_JOURNALS = [
  ...buildDemoSdTeachingJournals(),
  {
    id: 'tj-seed-smp-1',
    unitId: 'smp',
    teacherId: 1,
    teacherNiy: '049005069',
    teacherName: 'Erianto, S.Ag, M.Pd.I',
    classId: 'cls-smp-7a',
    subjectId: 'sub-smp-pai',
    scheduleId: 'sch-smp-1',
    journalDate: '2026-12-07',
    timeSlot: '08:00 - 09:30',
    isSubstitute: false,
    replacedTeacherId: null,
    replacedTeacherName: '',
    executionStatus: 'Terlaksana',
    topic: 'Sejarah Dakwah Rasulullah SAW Periode Madinah',
    activitiesMethods: 'Presentasi kelompok dan penyusunan peta konsep hijrah.',
    learningOutcome: 'Tercapai',
    attendanceSummary: { hadir: 1, sakit: 0, izin: 1, alpa: 0, source: 'auto', isAttendanceComplete: true },
    notesObstacles: '',
    photoUrls: [],
    supervisionNote: '',
    createdAt: '2026-12-07T09:35:00+07:00',
    updatedAt: '2026-12-07T09:35:00+07:00',
  },
]

export const INITIAL_HOMEROOM_JOURNALS = [
  ...buildDemoSdHomeroomJournals(),
  {
    id: 'hj-seed-tk-1',
    unitId: 'tk',
    homeroomTeacherId: 5,
    homeroomTeacherNiy: '029011052',
    homeroomTeacherName: 'Irmawati, S.Pd',
    classId: 'cls-tk-b1',
    journalDate: '2026-12-07',
    habituationItems: ['Apel / Doa Pagi', 'Kebersihan & Kerapian Kelas'],
    additionalHabituation: 'Senam motorik ceria & hafalan doa keluar rumah.',
    classCondition: 'Anak-anak ceria dan aktif mengikuti kegiatan sentra persiapan.',
    attendanceSummary: { hadir: 1, sakit: 0, izin: 0, alpa: 0, totalActive: 1, source: 'manual', isAttendanceComplete: false },
    studentNotes: [],
    photoUrls: [],
    supervisionNote: '',
    createdAt: '2026-12-07T08:30:00+07:00',
    updatedAt: '2026-12-07T08:30:00+07:00',
  },
]

// Konstanta & Data Awal Modul Upload / Verifikasi RPP & RPM Per Semester
export const RPP_SEMESTER_OPTIONS = ['Ganjil', 'Genap']
export const RPP_DOC_TYPES = ['RPM', 'RPP', 'Modul Ajar']
export const RPP_TEACHER_ROLE_TYPES = ['Wali Kelas', 'Guru Mapel']
export const RPP_STATUSES = ['Menunggu Review', 'Perlu Perbaikan', 'Disetujui']

export const INITIAL_RPP_SUBMISSIONS = [
  {
    id: 'rpp-seed-sd-1',
    unitId: 'sd',
    teacherId: 110,
    teacherNiy: '021718010',
    teacherName: 'Aprilia Sri Wayhuni, S.Pd',
    teacherRoleType: 'Guru Mapel',
    docType: 'RPM',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    classId: 'cls-sd-6a',
    className: '6A Al-Fatih',
    subjectId: 'sub-sd-mtk',
    subjectName: 'Matematika',
    title: 'RPM Matematika Kelas 6A — Bilangan Bulat & Bangun Ruang',
    description: 'Rencana Pembelajaran Mendalam lengkap dengan capaian pembelajaran, langkah aktivitas diferensiasi, dan rubrik asesmen formatif/sumatif semester ganjil.',
    fileUrl: '',
    filePath: '',
    fileName: 'RPM_Matematika_6A_Ganjil_2026.pdf',
    fileMime: 'application/pdf',
    fileSize: 482310,
    status: 'Disetujui',
    revisionCount: 0,
    principalNote: 'Struktur RPM lengkap, tujuan pembelajaran terukur, dan asesmen sudah selaras dengan kurikulum sekolah. Silakan dilanjutkan.',
    reviewedByUserId: null,
    reviewedByName: 'Yulmaidar, S.Pd',
    reviewedAt: '2026-12-10T09:15:00+07:00',
    reviewHistory: [
      {
        id: 'rh-sd-1a',
        action: 'upload',
        status: 'Menunggu Review',
        note: 'Dokumen RPM Semester Ganjil diunggah.',
        actorName: 'Aprilia Sri Wayhuni, S.Pd',
        actorRole: 'Guru',
        fileName: 'RPM_Matematika_6A_Ganjil_2026.pdf',
        at: '2026-12-08T10:20:00+07:00',
      },
      {
        id: 'rh-sd-1b',
        action: 'approve',
        status: 'Disetujui',
        note: 'Struktur RPM lengkap, tujuan pembelajaran terukur, dan asesmen sudah selaras dengan kurikulum sekolah. Silakan dilanjutkan.',
        actorName: 'Yulmaidar, S.Pd',
        actorRole: 'Kepala Sekolah',
        fileName: 'RPM_Matematika_6A_Ganjil_2026.pdf',
        at: '2026-12-10T09:15:00+07:00',
      },
    ],
    createdAt: '2026-12-08T10:20:00+07:00',
    updatedAt: '2026-12-10T09:15:00+07:00',
  },
  {
    id: 'rpp-seed-sd-2',
    unitId: 'sd',
    teacherId: 110,
    teacherNiy: '021718010',
    teacherName: 'Aprilia Sri Wayhuni, S.Pd',
    teacherRoleType: 'Wali Kelas',
    docType: 'RPP',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    classId: 'cls-sd-6a',
    className: '6A Al-Fatih',
    subjectId: null,
    subjectName: 'Pembiasaan & Proyek Wali Kelas',
    title: 'RPP Proyek Penguatan Karakter & Pembiasaan Kelas 6A',
    description: 'Rencana pembinaan karakter harian, literasi pagi, serta proyek P5 semester ganjil kelas 6A Al-Fatih.',
    fileUrl: '',
    filePath: '',
    fileName: 'RPP_WaliKelas_6A_Ganjil_2026.pdf',
    fileMime: 'application/pdf',
    fileSize: 318420,
    status: 'Perlu Perbaikan',
    revisionCount: 0,
    principalNote: 'Mohon tambahkan indikator penilaian sikap harian siswa dan rincian jadwal evaluasi bersama orang tua di bagian lampiran sebelum disetujui.',
    reviewedByUserId: null,
    reviewedByName: 'Yulmaidar, S.Pd',
    reviewedAt: '2026-12-12T13:40:00+07:00',
    reviewHistory: [
      {
        id: 'rh-sd-2a',
        action: 'upload',
        status: 'Menunggu Review',
        note: 'Unggah perdana RPP Wali Kelas 6A.',
        actorName: 'Aprilia Sri Wayhuni, S.Pd',
        actorRole: 'Guru',
        fileName: 'RPP_WaliKelas_6A_Ganjil_2026.pdf',
        at: '2026-12-11T08:15:00+07:00',
      },
      {
        id: 'rh-sd-2b',
        action: 'revision',
        status: 'Perlu Perbaikan',
        note: 'Mohon tambahkan indikator penilaian sikap harian siswa dan rincian jadwal evaluasi bersama orang tua di bagian lampiran sebelum disetujui.',
        actorName: 'Yulmaidar, S.Pd',
        actorRole: 'Kepala Sekolah',
        fileName: 'RPP_WaliKelas_6A_Ganjil_2026.pdf',
        at: '2026-12-12T13:40:00+07:00',
      },
    ],
    createdAt: '2026-12-11T08:15:00+07:00',
    updatedAt: '2026-12-12T13:40:00+07:00',
  },
  {
    id: 'rpp-seed-sd-3',
    unitId: 'sd',
    teacherId: 113,
    teacherNiy: '021718013',
    teacherName: 'Nasrul, S.Pd.I.Gr',
    teacherRoleType: 'Guru Mapel',
    docType: 'RPM',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    classId: 'cls-sd-6a',
    className: '6A Al-Fatih',
    subjectId: 'sub-sd-pai',
    subjectName: 'Pendidikan Agama Islam & Budi Pekerti',
    title: 'RPM PAI Kelas 6A — Akhlak Terpuji & Fiqih Ibadah',
    description: 'Perangkat pembelajaran mendalam materi adab terhadap orang tua, guru, serta praktik ibadah wajib.',
    fileUrl: '',
    filePath: '',
    fileName: 'RPM_PAI_6A_Ganjil_2026.pdf',
    fileMime: 'application/pdf',
    fileSize: 274900,
    status: 'Menunggu Review',
    revisionCount: 0,
    principalNote: '',
    reviewedByUserId: null,
    reviewedByName: '',
    reviewedAt: null,
    reviewHistory: [
      {
        id: 'rh-sd-3a',
        action: 'upload',
        status: 'Menunggu Review',
        note: 'Dokumen RPM PAI Semester Ganjil telah diunggah.',
        actorName: 'Nasrul, S.Pd.I.Gr',
        actorRole: 'Guru',
        fileName: 'RPM_PAI_6A_Ganjil_2026.pdf',
        at: '2026-12-18T11:05:00+07:00',
      },
    ],
    createdAt: '2026-12-18T11:05:00+07:00',
    updatedAt: '2026-12-18T11:05:00+07:00',
  },
  {
    id: 'rpp-seed-sd-4',
    unitId: 'sd',
    teacherId: 105,
    teacherNiy: '021719005',
    teacherName: 'Safira Martin, S.Pd',
    teacherRoleType: 'Wali Kelas',
    docType: 'RPM',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    classId: 'cls-sd-1a',
    className: '1A Ar-Rahman',
    subjectId: 'sub-sd-tmt',
    subjectName: 'Tematik Terpadu',
    title: 'RPM Tematik Kelas 1A — Literasi Awal & Adab Harian',
    description: 'Perencanaan semester ganjil terpadu untuk penguatan membaca permulaan, berhitung dasar, dan pembiasaan doa.',
    fileUrl: '',
    filePath: '',
    fileName: 'RPM_Tematik_1A_Ganjil_2026.pdf',
    fileMime: 'application/pdf',
    fileSize: 392110,
    status: 'Menunggu Review',
    revisionCount: 0,
    principalNote: '',
    reviewedByUserId: null,
    reviewedByName: '',
    reviewedAt: null,
    reviewHistory: [
      {
        id: 'rh-sd-4a',
        action: 'upload',
        status: 'Menunggu Review',
        note: 'RPM Tematik kelas 1A siap ditinjau Kepala Sekolah.',
        actorName: 'Safira Martin, S.Pd',
        actorRole: 'Guru',
        fileName: 'RPM_Tematik_1A_Ganjil_2026.pdf',
        at: '2026-12-19T08:50:00+07:00',
      },
    ],
    createdAt: '2026-12-19T08:50:00+07:00',
    updatedAt: '2026-12-19T08:50:00+07:00',
  },
  {
    id: 'rpp-seed-smp-1',
    unitId: 'smp',
    teacherId: 1,
    teacherNiy: '049005069',
    teacherName: 'Erianto, S.Ag, M.Pd.I',
    teacherRoleType: 'Guru Mapel',
    docType: 'RPM',
    academicYear: '2026/2027',
    semester: 'Ganjil',
    classId: 'cls-smp-7a',
    className: 'VII-A Ibnu Sina',
    subjectId: 'sub-smp-pai',
    subjectName: 'Pendidikan Agama Islam',
    title: 'RPM PAI Kelas VII-A — Sirah Nabawiyah & Akhlak Remaja',
    description: 'Modul pembelajaran mendalam PAI SMPIT Semester Ganjil khusus unit SMP.',
    fileUrl: '',
    filePath: '',
    fileName: 'RPM_PAI_VIIA_SMP_Ganjil_2026.pdf',
    fileMime: 'application/pdf',
    fileSize: 412000,
    status: 'Menunggu Review',
    revisionCount: 0,
    principalNote: '',
    reviewedByUserId: null,
    reviewedByName: '',
    reviewedAt: null,
    reviewHistory: [
      {
        id: 'rh-smp-1a',
        action: 'upload',
        status: 'Menunggu Review',
        note: 'RPM PAI unit SMP diunggah untuk review Kepala SMPIT.',
        actorName: 'Erianto, S.Ag, M.Pd.I',
        actorRole: 'Guru',
        fileName: 'RPM_PAI_VIIA_SMP_Ganjil_2026.pdf',
        at: '2026-12-17T09:00:00+07:00',
      },
    ],
    createdAt: '2026-12-17T09:00:00+07:00',
    updatedAt: '2026-12-17T09:00:00+07:00',
  },
]

// ==============================================================================
// KONSTANTA & SEED MODUL JURNAL HARIAN PEGAWAI (NON-GURU: TU, OPERATOR, STAF)
// ==============================================================================

export const STAFF_WORK_CATEGORIES = [
  'Administrasi & Persuratan',
  'Operator / Data Sekolah',
  'Keuangan & Pembayaran',
  'Layanan Siswa & Wali Murid',
  'Arsip & Dokumentasi',
  'Sarana & Prasarana',
  'Rapat & Koordinasi',
  'Keamanan & Kebersihan',
  'Lainnya',
]

export const STAFF_WORK_STATUSES = [
  'Selesai',
  'Dalam Proses',
  'Tertunda',
]

export const STAFF_WORK_TIME_PRESETS = [
  { label: 'Pagi', startTime: '07:10', endTime: '12:00' },
  { label: 'Siang', startTime: '13:00', endTime: '16:00' },
  { label: 'Sehari Penuh', startTime: '07:10', endTime: '16:00' },
  { label: 'Sabtu', startTime: '07:30', endTime: '13:00' },
]

export const INITIAL_STAFF_DAILY_JOURNALS = [
  {
    id: 'sdj-sd-1',
    unitId: 'sd',
    staffId: 102,
    staffNiy: '021719002',
    staffName: 'Mega Puspa Rina, S.Pd',
    staffPosition: 'Pegawai TU',
    journalDate: '2026-12-07',
    startTime: '07:30',
    endTime: '11:30',
    workCategory: 'Administrasi & Persuratan',
    activityTitle: 'Pembuatan surat keterangan aktif belajar & rekap surat masuk',
    activityDetails: 'Memproses permohonan surat keterangan aktif siswa kelas 4 dan 6, penomoran buku agenda surat masuk/keluar, serta meminta tanda tangan Kepala Sekolah.',
    outputResult: '8 surat keterangan aktif siswa selesai dicetak dan diarsipkan.',
    workStatus: 'Selesai',
    notesObstacles: '',
    photoUrls: [],
    supervisionNote: 'Layanan administrasi tepat waktu dan buku agenda tertata rapi.',
    noteAuthor: 'Yulmaidar, S.Pd',
    createdAt: '2026-12-07T11:35:00+07:00',
    updatedAt: '2026-12-07T11:35:00+07:00',
  },
  {
    id: 'sdj-sd-2',
    unitId: 'sd',
    staffId: 102,
    staffNiy: '021719002',
    staffName: 'Mega Puspa Rina, S.Pd',
    staffPosition: 'Pegawai TU',
    journalDate: '2026-12-07',
    startTime: '13:00',
    endTime: '15:45',
    workCategory: 'Layanan Siswa & Wali Murid',
    activityTitle: 'Pelayanan legalisir dokumen & koordinasi izin siswa',
    activityDetails: 'Melayani 4 orang tua murid terkait legalisir rapor semester sebelumnya dan mendistribusikan surat pemberitahuan kegiatan sekolah bulan Desember.',
    outputResult: 'Seluruh berkas legalisir selesai dan edaran tersampaikan ke wali kelas.',
    workStatus: 'Selesai',
    notesObstacles: '',
    photoUrls: [],
    supervisionNote: '',
    noteAuthor: '',
    createdAt: '2026-12-07T15:50:00+07:00',
    updatedAt: '2026-12-07T15:50:00+07:00',
  },
  {
    id: 'sdj-sd-3',
    unitId: 'sd',
    staffId: 102,
    staffNiy: '021719002',
    staffName: 'Mega Puspa Rina, S.Pd',
    staffPosition: 'Pegawai TU',
    journalDate: '2026-12-08',
    startTime: '07:10',
    endTime: '16:00',
    workCategory: 'Arsip & Dokumentasi',
    activityTitle: 'Meng-handle layanan TU & penataan arsip kepegawaian',
    activityDetails: 'Menggantikan pelayanan meja depan selama Gea Ovitriyani izin pribadi, serta mengelompokkan berkas SK guru dan surat tugas tahun ajaran 2026/2027.',
    outputResult: '3 ordner arsip SK & surat tugas terindeks rapi; layanan TU berjalan lancar.',
    workStatus: 'Selesai',
    notesObstacles: 'Ada 2 berkas surat tugas luar kota menunggu tanda tangan basah.',
    photoUrls: [],
    supervisionNote: '',
    noteAuthor: '',
    createdAt: '2026-12-08T16:00:00+07:00',
    updatedAt: '2026-12-08T16:00:00+07:00',
  },
  {
    id: 'sdj-sd-4',
    unitId: 'sd',
    staffId: 103,
    staffNiy: '021722003',
    staffName: 'Gea Ovitriyani, S.Pd',
    staffPosition: 'Pegawai TU',
    journalDate: '2026-12-07',
    startTime: '07:15',
    endTime: '12:00',
    workCategory: 'Keuangan & Pembayaran',
    activityTitle: 'Rekapitulasi pembayaran SPP & kas operasional TU',
    activityDetails: 'Mencocokkan bukti transfer SPP Desember dengan mutasi rekening sekolah, menerbitkan kuitansi digital, dan menyusun laporan harian kas kecil.',
    outputResult: '24 transaksi SPP terverifikasi dan buku kas kecil seimbang.',
    workStatus: 'Selesai',
    notesObstacles: '',
    photoUrls: [],
    supervisionNote: '',
    noteAuthor: '',
    createdAt: '2026-12-07T12:10:00+07:00',
    updatedAt: '2026-12-07T12:10:00+07:00',
  },
  {
    id: 'sdj-sd-5',
    unitId: 'sd',
    staffId: 103,
    staffNiy: '021722003',
    staffName: 'Gea Ovitriyani, S.Pd',
    staffPosition: 'Pegawai TU',
    journalDate: '2026-12-09',
    startTime: '08:00',
    endTime: '15:30',
    workCategory: 'Sarana & Prasarana',
    activityTitle: 'Inventarisasi ATK & persiapan kebutuhan ujian semester',
    activityDetails: 'Mengecek stok kertas A4/F4, tinta printer, dan map soal ujian; membuat daftar pengajuan pembelian perlengkapan kantor untuk disetujui Kepala Sekolah.',
    outputResult: 'Draft RAB pengadaan ATK semester ganjil siap ditinjau.',
    workStatus: 'Dalam Proses',
    notesObstacles: 'Menunggu penawaran harga terbaru dari rekanan percetakan.',
    photoUrls: [],
    supervisionNote: '',
    noteAuthor: '',
    createdAt: '2026-12-09T15:35:00+07:00',
    updatedAt: '2026-12-09T15:35:00+07:00',
  },
  {
    id: 'sdj-sd-6',
    unitId: 'sd',
    staffId: 104,
    staffNiy: '021720004',
    staffName: 'Elisa Pitriani, S.Pd',
    staffPosition: 'Operator/Pegawai',
    journalDate: '2026-12-07',
    startTime: '07:20',
    endTime: '12:00',
    workCategory: 'Operator / Data Sekolah',
    activityTitle: 'Sinkronisasi data Dapodik & validasi NISN siswa',
    activityDetails: 'Memperbarui data rombongan belajar, memeriksa residu NISN siswa kelas 1 dan siswa pindahan, serta melakukan sinkronisasi berkala ke server pusat.',
    outputResult: 'Sinkronisasi Dapodik berhasil; 2 residu NISN tinggal verifikasi Dukcapil.',
    workStatus: 'Selesai',
    notesObstacles: 'Server Dapodik sempat melambat sekitar pukul 10:00 WIB.',
    photoUrls: [],
    supervisionNote: 'Progres validasi data sangat baik, lanjutkan pemantauan residu NISN.',
    noteAuthor: 'Yulmaidar, S.Pd',
    createdAt: '2026-12-07T12:05:00+07:00',
    updatedAt: '2026-12-07T12:05:00+07:00',
  },
  {
    id: 'sdj-sd-7',
    unitId: 'sd',
    staffId: 104,
    staffNiy: '021720004',
    staffName: 'Elisa Pitriani, S.Pd',
    staffPosition: 'Operator/Pegawai',
    journalDate: '2026-12-08',
    startTime: '13:00',
    endTime: '16:00',
    workCategory: 'Operator / Data Sekolah',
    activityTitle: 'Pemeliharaan sistem presensi & backup data pegawai',
    activityDetails: 'Memeriksa kelengkapan data wajah pegawai baru, mencadangkan database presensi mingguan, dan memastikan perangkat scan QR di lobi berjalan normal.',
    outputResult: 'Backup mingguan tersimpan aman dan scanner pos lobi aktif tanpa kendala.',
    workStatus: 'Selesai',
    notesObstacles: '',
    photoUrls: [],
    supervisionNote: '',
    noteAuthor: '',
    createdAt: '2026-12-08T16:02:00+07:00',
    updatedAt: '2026-12-08T16:02:00+07:00',
  },
  {
    id: 'sdj-sma-1',
    unitId: 'sma',
    staffId: 8,
    staffNiy: '049023183',
    staffName: 'Silvana Monica, S.Ak',
    staffPosition: 'Staf Administrasi',
    journalDate: '2026-12-07',
    startTime: '07:30',
    endTime: '15:30',
    workCategory: 'Keuangan & Pembayaran',
    activityTitle: 'Rekonsiliasi laporan keuangan bulanan unit SMAIT',
    activityDetails: 'Menyusun jurnal transaksi kas masuk dan keluar awal Desember, memeriksa nota kegiatan OSIS, serta menyiapkan laporan bulanan untuk Yayasan.',
    outputResult: 'Draf laporan keuangan unit SMAIT selesai 90%.',
    workStatus: 'Dalam Proses',
    notesObstacles: 'Menunggu 1 kuitansi kegiatan ekstrakurikuler dari pembina.',
    photoUrls: [],
    supervisionNote: '',
    noteAuthor: '',
    createdAt: '2026-12-07T15:40:00+07:00',
    updatedAt: '2026-12-07T15:40:00+07:00',
  },
]
