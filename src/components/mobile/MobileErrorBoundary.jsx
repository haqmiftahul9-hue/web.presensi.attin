import { Component } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState } from './Feedback.jsx'

class MobileErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, resetKey: props.resetKey ?? null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  static getDerivedStateFromProps(props, state) {
    const key = props.resetKey ?? null
    if (key !== state.resetKey) return { resetKey: key, error: null }
    return null
  }

  componentDidCatch(error, info) {
    console.error('[Attin Smartschool System Mobile] render gagal:', error, info?.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="px-4 py-6 flex flex-col gap-3">
        <ErrorState
          judul="Halaman gagal dimuat"
          detail="Terjadi kesalahan saat menampilkan halaman ini. Pilih tab lain di bawah atau muat ulang."
          onCoba={() => this.setState({ error: null })}
        />
        <Link
          to="/mobile/home"
          className="sp-press self-center px-5 py-2.5 rounded-full bg-[var(--sp-min-navy)] text-white font-label-md text-label-md font-semibold flex items-center justify-center gap-1.5"
        >
          Kembali ke Beranda
        </Link>
      </div>
    )
  }
}

export default MobileErrorBoundary
