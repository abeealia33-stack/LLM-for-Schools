'use client'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import dynamic from 'next/dynamic'

// ssr: false keeps three.js out of the server render and off the critical path; the gradient
// below is what people see until it loads.
const DiaryScene = dynamic(() => import('./diary-scene'), { ssr: false })

const MOTION_QUERY = '(prefers-reduced-motion: reduce)'

let webgl: boolean | null = null

function hasWebGL(): boolean {
  if (webgl !== null) return webgl
  try {
    const canvas = document.createElement('canvas')
    webgl = Boolean(window.WebGLRenderingContext && canvas.getContext('webgl2'))
  } catch {
    webgl = false
  }
  return webgl
}

// Cheap phones stutter under a canvas, and their owners are the people this app is for.
const isLowPower = () => navigator.hardwareConcurrency !== undefined && navigator.hardwareConcurrency <= 4

const noSubscribe = () => () => {}

function subscribeToMotionPreference(onChange: () => void) {
  const query = window.matchMedia(MOTION_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export function HeroVisual() {
  // Read from the browser rather than from state, so nothing is set during the first effect pass.
  const canRender = useSyncExternalStore(noSubscribe, hasWebGL, () => false)
  const wantsStillness = useSyncExternalStore(
    subscribeToMotionPreference,
    () => window.matchMedia(MOTION_QUERY).matches || isLowPower(),
    () => true,
  )
  const [onScreen, setOnScreen] = useState(true)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    // Stop rendering once the hero scrolls away or the tab goes to the background.
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.01 })
    observer.observe(el)
    const onVisibilityChange = () => setOnScreen(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  return (
    <div ref={box} className="absolute inset-0" aria-hidden="true">
      {/* Always painted: the scene fades in over it, and it is the whole picture without WebGL. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 55% at 62% 38%, rgba(232,163,61,0.22) 0%, transparent 60%),' +
            'radial-gradient(45% 45% at 25% 70%, rgba(91,141,239,0.18) 0%, transparent 65%)',
        }}
      />
      {canRender && (
        <div className="absolute inset-0">
          <DiaryScene animate={!wantsStillness && onScreen} />
        </div>
      )}
    </div>
  )
}
