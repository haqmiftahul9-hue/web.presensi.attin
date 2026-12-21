import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createTestServer } from './_test-server.mjs'

const server = await createTestServer()
const store = await server.ssrLoadModule('/src/store/simPresStore.jsx')
const gateSvc = await server.ssrLoadModule('/src/services/gateDutyRecapService.js')
const clock = await server.ssrLoadModule('/src/services/antiFakeTimeService.js')
await server.close()

const {
  simPresReducer, initialState, ROLE_GURU_PEGAWAI,
  selectAttendanceSummaryForJournal, selectResolvedClassAttendance,
} = store
const { validateGateDutySameDaySubmission } = gateSvc

let passed = 0
let failed = 0
async function test(name, fn) {
  try {
    await fn()
    console.log(`✅ LULUS: ${name}`)
    passed++
  } catch (err) {
    console.error(`❌ GAGAL: ${name}\n   ${err.message}`)
    failed++
    process.exitCode = 1
  }
}

console.log('UJI: LAYOUT JURNAL, SINKRON PRESENSI SISWA <-> JURNAL, PIKET GERBANG HARI INI SAJA')
console.log('='.repeat(85))

await test('Layout Jurnal Mobile: Tanggal & Jam Ke/Waktu tidak berdempetan dan Jam Ke bisa diklik', () => {
  const src = readFileSync('src/pages/mobile/MobileJurnalMengajarPage.jsx', 'utf8')
  const i = src.indexOf('id="journal-date"')
  assert.ok(i > 0)
  const block = src.slice(i - 300, i + 2600)
  assert.ok(/grid grid-cols-1 gap-3/.test(block), 'Tanggal & Jam disusun satu kolom')
  const j = src.indexOf('id="journal-timeslot"')
  const timeInput = src.slice(j, j + 260)
  assert.ok(!/scheduleId/.test(timeInput), 'Input Jam Ke tidak lagi dikunci oleh scheduleId')
  assert.ok(/min-h-\[44px\]/.test(src.slice(j, j + 2600)), 'Chip Jam Ke punya target sentuh 44px')
  const input = readFileSync('src/components/ui/input.jsx', 'utf8')
  assert.ok(/min-w-0 max-w-full/.test(input), 'Kontrol tidak meluber dari kolomnya')
})

const guru = { role: ROLE_GURU_PEGAWAI, unitId: 'sd', staffId: 2, niy: '049097021', name: 'Bustanul Abidin, S.Pd' }
const base = { ...initialState, currentUser: guru }
const cls = 'cls-sd-6a'
const students = base.students.filter((s) => s.classId === cls && s.status === 'Aktif')

const rec = (std, mode, status, date, extra = {}) => ({
  id: `t-${mode}-${std.id}-${date}-${extra.scheduleId || 'd'}`,
  unitId: 'sd', studentId: std.id, classId: cls, attendanceMode: mode,
  scheduleId: null, subjectId: null, attendanceDate: date, status, notes: '', ...extra,
})

await test('Presensi siswa terisi lebih dulu -> jurnal otomatis mengikuti & ringkasan jurnal ikut terbarui', async () => {
  const date = '2026-12-21'
  let st = simPresReducer(base, {
    type: 'ADD_TEACHING_JOURNAL',
    payload: {
      id: 'tj-sync-1', unitId: 'sd', teacherId: 2, teacherNiy: '049097021', teacherName: guru.name,
      classId: cls, subjectId: 'sub-sd-mtk', scheduleId: 'sch-sd-1', journalDate: date, timeSlot: '07:30 - 09:00',
      executionStatus: 'Terlaksana', topic: 'Sinkron', learningOutcome: 'Tercapai',
      attendanceSummary: { hadir: 0, sakit: 0, izin: 0, alpa: 0, source: 'manual', isAttendanceComplete: false },
    },
  })
  st = simPresReducer(st, {
    type: 'UPSERT_STUDENT_ATTENDANCES',
    payload: students.map((s, i) => rec(s, 'homeroom_daily', i === 0 ? 'Sakit' : 'Hadir', date)),
  })
  const sum = selectAttendanceSummaryForJournal(st, { mode: 'subject', classId: cls, scheduleId: 'sch-sd-1', subjectId: 'sub-sd-mtk', date })
  assert.equal(sum.source, 'auto')
  assert.equal(sum.syncedFromSameDay, true)
  assert.equal(sum.sakit, 1)
  assert.equal(sum.hadir, students.length - 1)
  const j = st.teachingJournals.find((x) => x.id === 'tj-sync-1')
  assert.equal(j.attendanceSummary.sakit, 1, 'Ringkasan jurnal tersimpan ikut terbarui')

  // Guru mengedit kehadiran dari Jurnal (sesi mapel) -> tercatat & jurnal ikut berubah, AND harian ikut membaca terbaru
  await new Promise((r) => setTimeout(r, 10))
  st = simPresReducer(st, {
    type: 'UPSERT_STUDENT_ATTENDANCES',
    payload: students.map((s, i) => rec(s, 'subject', i === 0 ? 'Alpa' : 'Hadir', date, { scheduleId: 'sch-sd-1', subjectId: 'sub-sd-mtk' })),
  })
  const res = selectResolvedClassAttendance(st, { mode: 'subject', classId: cls, scheduleId: 'sch-sd-1', subjectId: 'sub-sd-mtk', date })
  assert.equal(res.kind, 'exact')
  assert.equal(res.rows.find((r) => r.studentId === students[0].id).status, 'Alpa')
  assert.equal(st.teachingJournals.find((x) => x.id === 'tj-sync-1').attendanceSummary.alpa, 1)

  const dailyAfterJournalEdit = selectResolvedClassAttendance(st, { mode: 'homeroom_daily', classId: cls, date })
  assert.equal(dailyAfterJournalEdit.rows.find((r) => r.studentId === students[0].id).status, 'Alpa')
})

await test('Sebaliknya: kehadiran diisi dari Jurnal (sesi mapel) -> Kehadiran Siswa harian otomatis mengikuti', () => {
  const date = '2026-12-22'
  const st = simPresReducer(base, {
    type: 'UPSERT_STUDENT_ATTENDANCES',
    payload: students.map((s, i) => rec(s, 'subject', i === 0 ? 'Izin' : 'Hadir', date, { scheduleId: 'sch-sd-1', subjectId: 'sub-sd-mtk' })),
  })
  const daily = selectResolvedClassAttendance(st, { mode: 'homeroom_daily', classId: cls, date })
  assert.equal(daily.kind, 'fallback')
  assert.equal(daily.rows.find((r) => r.studentId === students[0].id).status, 'Izin')
  const none = selectResolvedClassAttendance(st, { mode: 'homeroom_daily', classId: cls, date: '2026-12-23' })
  assert.equal(none.kind, 'none')
})

await test('Piket gerbang: validator menolak kemarin, besok, dan check-in beda hari', () => {
  const now = Date.parse('2026-12-14T06:50:00+07:00')
  const ok = validateGateDutySameDaySubmission({ dutyDate: '2026-12-14', checkInTime: '2026-12-14T06:50:00+07:00', dayOfWeek: 1, nowMs: now })
  assert.equal(ok.ok, true)
  assert.equal(validateGateDutySameDaySubmission({ dutyDate: '2026-12-13', nowMs: now }).code, 'PAST_DATE_FORBIDDEN')
  assert.equal(validateGateDutySameDaySubmission({ dutyDate: '2026-12-07', nowMs: now }).code, 'PAST_DATE_FORBIDDEN')
  assert.equal(validateGateDutySameDaySubmission({ dutyDate: '2026-12-15', nowMs: now }).code, 'FUTURE_DATE_FORBIDDEN')
  assert.equal(validateGateDutySameDaySubmission({ dutyDate: '2026-12-21', nowMs: now }).code, 'FUTURE_DATE_FORBIDDEN')
  assert.equal(validateGateDutySameDaySubmission({ dutyDate: '2026-12-14', checkInTime: '2026-12-13T06:50:00+07:00', nowMs: now }).code, 'CHECKIN_DATE_MISMATCH')
  // Batas hari mengikuti WIB, bukan UTC
  const lateNightWib = Date.parse('2026-12-14T23:30:00+07:00')
  assert.equal(validateGateDutySameDaySubmission({ dutyDate: '2026-12-14', nowMs: lateNightWib }).ok, true)
})

await test('Piket gerbang: reducer hanya menerima hari ini menurut jam server (mundur/maju ditolak)', () => {
  clock._setClockAnchorForTest({
    serverEpochMs: Date.parse('2026-12-14T06:40:00+07:00'),
    anchorPerfMs: performance.now(),
    syncedAtDeviceMs: Date.now(),
  })
  const payload = (dutyDate, id) => ({
    id, unitId: 'sd', dutyScheduleId: 'gds-1', dutyDate, dayOfWeek: 1, shiftName: 'Piket',
    scheduledStart: '06:40', scheduledEnd: '07:15', staffId: 2, staffNiy: '049097021', staffName: 'Bustanul',
    checkInTime: '2026-12-14T06:40:00+07:00', latitude: 0, longitude: 0, distanceMeters: 5, radiusMeters: 60,
  })
  const before = base.gateDutyAttendances.length
  const okState = simPresReducer(base, { type: 'RECORD_GATE_DUTY_ATTENDANCE', payload: payload('2026-12-14', 'gda-hari-ini') })
  assert.equal(okState.gateDutyAttendances.length, before + 1)
  for (const [d, id] of [['2026-12-13', 'gda-kemarin'], ['2026-12-07', 'gda-minggu-lalu'], ['2026-12-15', 'gda-besok'], ['2026-12-21', 'gda-minggu-depan']]) {
    const s = simPresReducer(base, { type: 'RECORD_GATE_DUTY_ATTENDANCE', payload: payload(d, id) })
    assert.equal(s.gateDutyAttendances.length, before, `Tanggal ${d} wajib ditolak`)
  }
  // Guru tidak dapat menulis catatan kejadian dengan tanggal lain
  const logState = simPresReducer(base, {
    type: 'ADD_GATE_DUTY_LOG',
    payload: { id: 'gdl-x', unitId: 'sd', logDate: '2026-11-01', logType: 'Kejadian Harian', reason: 'x', recordedByName: 'G' },
  })
  assert.equal(logState.gateDutyLogs[0].logDate, '2026-12-14')
  clock.resetTimeSecurityCache()
})

await test('Migrasi 015 mengunci tanggal piket di RLS & trigger (Asia/Jakarta)', () => {
  const sql = readFileSync('supabase/migrations/015_gate_duty_same_day_strict.sql', 'utf8')
  assert.ok(/duty_date = \(now\(\) AT TIME ZONE 'Asia\/Jakarta'\)::date/.test(sql))
  assert.ok(/trg_gate_duty_same_day/.test(sql))
  assert.ok(/TO authenticated/.test(sql))
})

console.log('='.repeat(85))
console.log(`HASIL: ${passed} LULUS, ${failed} GAGAL`)
