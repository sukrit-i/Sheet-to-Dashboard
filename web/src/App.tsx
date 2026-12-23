import { useEffect } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ColdStartBanner } from './components/ColdStartBanner'
import { Navbar } from './components/Navbar'
import { useDataset } from './context/DatasetContext'
import { checkHealth } from './lib/api'
import { DashboardPage } from './pages/DashboardPage'
import { DataPage } from './pages/DataPage'
import { UploadPage } from './pages/UploadPage'

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer)
        reject(new DOMException('Aborted', 'AbortError'))
      },
      { once: true },
    )
  })
}

function AppShell() {
  const { setWaking } = useDataset()

  useEffect(() => {
    const controller = new AbortController()
    let resolved = false

    const bannerTimer = window.setTimeout(() => {
      if (!resolved) setWaking(true)
    }, 2000)

    async function wakeAnalyzer() {
      const retryDelays = [0, 2000, 4000, 8000]
      for (const delay of retryDelays) {
        if (controller.signal.aborted) return
        try {
          if (delay > 0) await sleep(delay, controller.signal)
          await checkHealth(controller.signal)
          resolved = true
          window.clearTimeout(bannerTimer)
          setWaking(false)
          return
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return
        }
      }
      window.clearTimeout(bannerTimer)
      setWaking(false)
    }

    void wakeAnalyzer()

    return () => {
      resolved = true
      controller.abort()
      window.clearTimeout(bannerTimer)
      setWaking(false)
    }
  }, [setWaking])

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar />
      <ColdStartBanner />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Routes>
          <Route path="/" element={<UploadPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/data" element={<DataPage />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}
