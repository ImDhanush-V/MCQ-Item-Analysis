import { motion } from 'motion/react'

const RUNGS = 12
const STEP_Y = 17
const START_Y = 20

/**
 * Smooth 3D-illusion rotating DNA Double Helix animation for medical generation loading states.
 * Renders two intertwined nucleotide backbones and complementary base-pair rungs orbiting in real time.
 */
export function DnaHelixLoader({ className = '' }: { className?: string }) {
  return (
    <div className={`relative flex items-center justify-center ${className}`} aria-hidden="true">
      {/* Soft glowing clinical halo behind the helix */}
      <motion.div
        animate={{ scale: [0.95, 1.08, 0.95], opacity: [0.35, 0.65, 0.35] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute size-44 rounded-full bg-gradient-to-tr from-primary/20 via-teal-500/15 to-emerald-400/20 blur-2xl"
      />

      <svg
        viewBox="0 0 140 230"
        className="relative z-10 h-56 w-36 drop-shadow-[0_10px_25px_rgba(16,80,145,0.18)]"
      >
        <defs>
          <linearGradient id="strandA" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="hsl(214 76% 32%)" />
            <stop offset="100%" stopColor="hsl(188 78% 38%)" />
          </linearGradient>
          <linearGradient id="strandB" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="hsl(162 68% 36%)" />
            <stop offset="100%" stopColor="hsl(198 82% 44%)" />
          </linearGradient>
        </defs>

        {Array.from({ length: RUNGS }, (_, i) => {
          const y = START_Y + i * STEP_Y
          const phase = (i / RUNGS) * Math.PI * 2
          const delay = -((phase / (Math.PI * 2)) * 2.4)

          const leftX = [32, 70, 108, 70, 32]
          const rightX = [108, 70, 32, 70, 108]
          const leftScale = [1, 1.32, 1, 0.72, 1]
          const rightScale = [1, 0.72, 1, 1.32, 1]
          const leftOpacity = [0.92, 1, 0.92, 0.42, 0.92]
          const rightOpacity = [0.92, 0.42, 0.92, 1, 0.92]

          return (
            <g key={i}>
              <motion.line
                y1={y}
                y2={y}
                stroke="hsl(210 35% 70%)"
                strokeWidth="2"
                strokeLinecap="round"
                animate={{
                  x1: leftX,
                  x2: rightX,
                  opacity: [0.55, 0.15, 0.55, 0.15, 0.55],
                }}
                transition={{
                  duration: 2.4,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay,
                }}
              />

              <motion.circle
                cy={y}
                r={5.5}
                fill="url(#strandA)"
                animate={{
                  cx: leftX,
                  scale: leftScale,
                  opacity: leftOpacity,
                }}
                transition={{
                  duration: 2.4,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay,
                }}
              />

              <motion.circle
                cy={y}
                r={5.5}
                fill="url(#strandB)"
                animate={{
                  cx: rightX,
                  scale: rightScale,
                  opacity: rightOpacity,
                }}
                transition={{
                  duration: 2.4,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay,
                }}
              />
            </g>
          )
        })}
      </svg>
    </div>
  )
}
