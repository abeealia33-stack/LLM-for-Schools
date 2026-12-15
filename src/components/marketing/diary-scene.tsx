'use client'
import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'

const INK = '#0d1b3e'
const PAPER = '#f7f1e3'

/** The five entry types the diary posts, with the colours the app uses for them. */
const ENTRIES = [
  { title: 'Maths homework', tone: '#5b8def', lines: 3, position: [-2.15, 0.55, -0.6], tilt: [0.16, 0.34, 0.06] },
  { title: 'Science test', tone: '#e8873d', lines: 2, position: [0.05, 1.28, -1.9], tilt: [0.2, 0.06, -0.05] },
  { title: 'Trip consent', tone: '#a57bd8', lines: 3, position: [2.05, 0.35, -1.1], tilt: [0.13, -0.3, -0.07] },
  { title: 'Sports day', tone: '#8894b0', lines: 2, position: [-1.15, -1.18, -2.4], tilt: [-0.16, 0.22, 0.05] },
  { title: 'Urdu classwork', tone: '#4caf7d', lines: 3, position: [1.62, -1.12, -1.05], tilt: [-0.12, -0.18, -0.04] },
] as const

type Entry = (typeof ENTRIES)[number]

/** Draws one diary card face: a coloured type tab, the notebook margin rule, and ruled lines. */
function cardTexture(title: string, tone: string, lines: number): THREE.CanvasTexture {
  const w = 320
  const h = 400
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')!

  g.beginPath()
  g.roundRect(0, 0, w, h, 22)
  g.fillStyle = PAPER
  g.fill()

  g.save()
  g.clip()
  g.fillStyle = tone
  g.fillRect(0, 0, w, 14)

  // the red rule down a school notebook's left margin
  g.strokeStyle = 'rgba(194, 68, 47, 0.5)'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(52, 14)
  g.lineTo(52, h)
  g.stroke()

  g.fillStyle = INK
  g.font = '600 27px Georgia, serif'
  g.fillText(title, 70, 78)

  // body text, suggested rather than spelled out, sitting on ruled lines
  let y = 128
  for (let i = 0; i < lines; i++) {
    g.strokeStyle = 'rgba(13, 27, 62, 0.14)'
    g.lineWidth = 1.5
    g.beginPath()
    g.moveTo(52, y + 10)
    g.lineTo(w - 28, y + 10)
    g.stroke()

    g.fillStyle = 'rgba(13, 27, 62, 0.42)'
    g.fillRect(70, y - 6, (i % 2 === 0 ? 0.72 : 0.5) * (w - 110), 9)
    y += 46
  }

  g.fillStyle = tone
  g.beginPath()
  g.roundRect(70, h - 74, 108, 30, 15)
  g.fill()
  g.restore()

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)

function Card({ entry, index, animate }: { entry: Entry; index: number; animate: boolean }) {
  const mesh = useRef<THREE.Mesh>(null)
  const material = useRef<THREE.MeshStandardMaterial>(null)
  const start = useRef<number | null>(null)
  const texture = useMemo(() => cardTexture(entry.title, entry.tone, entry.lines), [entry])
  const drift = useMemo(() => ({ phase: index * 1.37, speed: 0.34 + index * 0.045 }), [index])

  useEffect(() => () => texture.dispose(), [texture])

  useFrame(({ clock }) => {
    const m = mesh.current
    const mat = material.current
    if (!m || !mat) return
    const [x, y, z] = entry.position

    if (!animate) {
      m.position.set(x, y, z)
      mat.opacity = 1
      return
    }

    // One orchestrated entrance: the cards settle into place, staggered, then drift.
    if (start.current === null) start.current = clock.elapsedTime
    const since = clock.elapsedTime - start.current - index * 0.11
    const intro = easeOut(Math.min(1, Math.max(0, since / 1.1)))
    mat.opacity = intro

    const t = clock.elapsedTime * drift.speed + drift.phase
    m.position.set(x, y + (1 - intro) * -1.5 + Math.sin(t) * 0.11, z)
    m.rotation.set(
      entry.tilt[0] + Math.sin(t * 0.8) * 0.035,
      entry.tilt[1] + Math.cos(t * 0.6) * 0.045,
      entry.tilt[2],
    )
  })

  return (
    <mesh
      ref={mesh}
      position={[entry.position[0], entry.position[1], entry.position[2]]}
      rotation={[entry.tilt[0], entry.tilt[1], entry.tilt[2]]}
    >
      <planeGeometry args={[1.62, 2.03]} />
      <meshStandardMaterial
        ref={material}
        map={texture}
        transparent
        opacity={animate ? 0 : 1}
        roughness={0.62}
        metalness={0.04}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

function Scene({ animate }: { animate: boolean }) {
  const group = useRef<THREE.Group>(null)
  const { camera } = useThree()

  useFrame(({ pointer }) => {
    const g = group.current
    if (!animate || !g) return
    // The whole stack leans toward the pointer, so depth reads as depth.
    g.rotation.y += (pointer.x * 0.12 - g.rotation.y) * 0.04
    g.rotation.x += (-pointer.y * 0.08 - g.rotation.x) * 0.04
    camera.lookAt(0, 0, 0)
  })

  return (
    <>
      <fog attach="fog" args={[INK, 4.5, 11]} />
      <ambientLight intensity={0.62} />
      <directionalLight position={[-3, 4, 5]} intensity={1.15} color="#fff6e6" />
      <pointLight position={[3.5, -2, 2]} intensity={22} distance={12} color="#e8a33d" />
      <group ref={group}>
        {ENTRIES.map((entry, i) => (
          <Card key={entry.title} entry={entry} index={i} animate={animate} />
        ))}
      </group>
    </>
  )
}

export default function DiaryScene({ animate }: { animate: boolean }) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      frameloop={animate ? 'always' : 'demand'}
      camera={{ position: [0, 0, 5.2], fov: 46 }}
      gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.NoToneMapping }}
      aria-hidden="true"
    >
      <Scene animate={animate} />
    </Canvas>
  )
}
