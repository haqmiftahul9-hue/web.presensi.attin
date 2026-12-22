import { useState, useEffect } from 'react'
import { useSimPres } from '../store/simPresStore.jsx'
import { toast } from 'react-hot-toast'
import { secureRandomString } from '../utils/secureRandom.js'
import { verifyTotpCode, hashBackupCode } from '../utils/totp.js'
import { supabase } from '../lib/supabaseClient.js'
import QRCodeSvg from '../components/cards/QRCodeSvg.jsx'

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const BACKUP_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function TwoFactorSetupPage() {
  const { state, dispatch } = useSimPres()
  const [step, setStep] = useState('setup') // setup | verify | complete
  const [secret, setSecret] = useState('')
  const [qrCode, setQrCode] = useState('')
  const [backupCodes, setBackupCodes] = useState([])
  const [verificationCode, setVerificationCode] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    generate2FA()
  }, [])

  const generate2FA = async () => {
    setIsLoading(true)
    try {
      const sessionToken = supabase ? (await supabase.auth.getSession())?.data?.session?.access_token : ''
      const token = sessionToken || state.session?.access_token || ''
      const userId = state.currentUser?.id || 0

      // Generate secret (simplified - in production use speakeasy)
      const secret = secureRandomString(32, BASE32)
      const username = state.currentUser?.username || state.currentUser?.niy || 'user'
      const issuer = 'Attin Smartschool System'

      // Generate QR code URL (otpauth://)
      const qrUrl = `otpauth://totp/${issuer}:${username}?secret=${secret}&issuer=${issuer}`

      // Generate 8 backup codes
      const codes = Array.from({ length: 8 }, () =>
        secureRandomString(8, BACKUP_CHARS)
      )

      setSecret(secret)
      setQrCode(qrUrl)
      setBackupCodes(codes)
    } catch (err) {
      toast.error('Gagal generate 2FA')
    } finally {
      setIsLoading(false)
    }
  }

  const save2FA = async () => {
    setIsLoading(true)
    try {
      const sessionToken = supabase ? (await supabase.auth.getSession())?.data?.session?.access_token : ''
      const token = sessionToken || state.session?.access_token || ''
      const userId = state.currentUser?.staffId || state.currentUser?.id || 0
      const hashedBackupCodes = await Promise.all((backupCodes || []).map((c) => hashBackupCode(c)))

      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/rest/v1/two_factor_secrets`, {
        method: 'POST',
        headers: {
          'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify({
          user_id: typeof userId === 'number' ? userId : 0,
          auth_user_id: state.currentUser?.authUid || null,
          secret,
          is_enabled: true,
          backup_codes: hashedBackupCodes
        })
      })

      if (!res.ok) throw new Error('Gagal menyimpan 2FA')

      toast.success('2FA berhasil diaktifkan')
      setStep('complete')
    } catch (err) {
      toast.error(err.message)
    } finally {
      setIsLoading(false)
    }
  }

  const verifyCode = async () => {
    if (!verificationCode || verificationCode.length !== 6) {
      toast.error('Masukkan kode verifikasi 6 digit')
      return
    }

    setIsLoading(true)
    try {
      const valid = await verifyTotpCode(secret, verificationCode)
      if (!valid) {
        toast.error('Kode verifikasi 6 digit tidak valid atau sudah kedaluwarsa.')
        return
      }
      toast.success('Kode verifikasi valid')
      await save2FA()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setIsLoading(false)
    }
  }

  const copySecret = () => {
    navigator.clipboard.writeText(secret)
    toast.success('Secret disalin ke clipboard')
  }

  if (step === 'setup') {
    return (
      <div className="px-space-xl py-space-lg max-w-2xl mx-auto">
        <div className="bg-card p-8 rounded-xl border border-border">
          <h1 className="text-2xl font-bold text-foreground mb-2">Setup 2FA (Two-Factor Authentication)</h1>
          <p className="text-muted-foreground mb-6">
            Aktifkan verifikasi dua langkah untuk melindungi akun Anda. Gunakan aplikasi authenticator (Google Authentator, Authy, dll).
          </p>

          <div className="space-y-6">
            <div className="bg-muted p-4 rounded-lg border border-border">
              <h3 className="text-sm font-bold text-foreground mb-2">Secret Key</h3>
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs text-foreground break-all">{secret}</span>
                <button
                  onClick={copySecret}
                  className="px-2 py-1 rounded text-xs text-primary hover:bg-primary/10"
                >
                  Salin
                </button>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold text-foreground mb-2">Scan QR Code dengan Aplikasi Authenticator</h3>
              <div className="bg-muted/40 p-4 rounded-lg border border-border">
                <div className="flex items-center justify-center p-4 bg-white border border-border rounded-lg">
                  {qrCode ? (
                    <QRCodeSvg value={qrCode} className="w-44 h-44 text-[#111827]" title="QR Code Two-Factor Authentication" />
                  ) : (
                    <span className="text-xs text-slate-500">Menyiapkan QR Code...</span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  Atau masukkan secret key secara manual ke aplikasi authenticator Anda.
                </p>
              </div>
            </div>

            <div className="bg-amber-50 dark:bg-amber-500/10 p-4 rounded-lg border border-amber-200 dark:border-amber-500/30">
              <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200 mb-2">Kode Cadangan (Backup Codes)</h3>
              <p className="text-xs text-amber-700 dark:text-amber-300 mb-3">
                Simpan kode-kode berikut di tempat aman. Gunakan jika Anda kehilangan akses ke aplikasi authenticator.
              </p>
              <div className="flex flex-wrap gap-2">
                {backupCodes.map((code, i) => (
                  <span key={i} className="px-2 py-1 rounded bg-card border border-amber-300 dark:border-amber-500/40 text-xs font-mono text-amber-900 dark:text-amber-200">
                    {code}
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-4">
              <button
                onClick={() => setStep('verify')}
                disabled={isLoading}
                className="w-full h-11 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90 disabled:opacity-50"
              >
                {isLoading ? 'Memproses...' : 'Saya sudah scan QR Code, lanjutkan verifikasi'}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (step === 'verify') {
    return (
      <div className="px-space-xl py-space-lg max-w-md mx-auto">
        <div className="bg-card p-8 rounded-xl border border-border">
          <h1 className="text-2xl font-bold text-foreground mb-2">Verifikasi 2FA</h1>
          <p className="text-muted-foreground mb-6">
            Masukkan kode 6 digit dari aplikasi authenticator Anda untuk mengonfirmasi setup.
          </p>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-foreground mb-1">Kode Verifikasi</label>
              <input
                type="text"
                maxLength="6"
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                placeholder="000000"
                className="w-full h-10 rounded-lg border border-input bg-background px-3 text-lg font-mono text-center focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="pt-4">
              <button
                onClick={verifyCode}
                disabled={isLoading || verificationCode.length !== 6}
                className="w-full h-11 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90 disabled:opacity-50"
              >
                {isLoading ? 'Memverifikasi...' : 'Verifikasi & Aktifkan 2FA'}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // complete
  return (
    <div className="px-space-xl py-space-lg max-w-md mx-auto">
      <div className="bg-card p-8 rounded-xl border border-border text-center">
        <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-500/15 flex items-center justify-center mx-auto mb-4">
          <span className="text-emerald-600 dark:text-emerald-400 text-2xl">✓</span>
        </div>
        <h1 className="text-2xl font-bold text-foreground mb-2">2FA Berhasil Diaktifkan</h1>
        <p className="text-muted-foreground mb-6">
          Akun Anda sekarang dilindungi dengan verifikasi dua langkah.
        </p>
        <button
          onClick={() => window.history.back()}
          className="w-full h-11 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90"
        >
          Kembali ke Halaman Sebelumnya
        </button>
      </div>
    </div>
  )
}

export default TwoFactorSetupPage
