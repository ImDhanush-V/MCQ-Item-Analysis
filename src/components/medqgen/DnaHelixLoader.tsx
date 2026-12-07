import { motion } from 'motion/react'

const RUNGS = 12
const STEP_Y = 17
const START_Y = 20

/**
 * Smooth 3D-illusion rotating DNA Double Helix animation for medical generation loading states.
 * All SVG geometry attributes provide explicit numeric base and initial values so browsers never see "undefined".
 */
export function DnaHelixLoader({ className = '' }: { className?: string }) {
  return (
    <div className={`relative flex items-center justify-center ${className}`} aria-hidden="true">
      <motion.div
        initial={{ scale: 0.96, opacity: 0.4 }}
        animate={{ scale: [0.96, 1.08, 0.96], opacity: [0.35, 0.65, 0.35] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute size-40 rounded-full bg-gradient-to-tr from-primary/20 via-teal-500/15 to-emerald-400/20 blur-2xl"
      />

      <svg
        viewBox="0 0 140 230"
        className="relative z-10 h-48 w-32 drop-shadow-[0_10px_25px_rgba(16,80,145,0.16)]"
      >
        <defs>
          <linearGradient id="dnaStrandA" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="hsl(214 76% 32%)" />
            <stop offset="100%" stopColor="hsl(188 78% 38%)" />
          </linearGradient>
          <linearGradient id="dnaStrandB" x1="0" y1="0" x2="1" y2="0">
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
          const leftScale = [1, 1.28, 1, 0.74, 1]
          const rightScale = [1, 0.74, 1, 1.28, 1]
          const leftOpacity = [0.92, 1, 0.92, 0.45, 0.92]
          const rightOpacity = [0.92, 0.45, 0.92, 1, 0.92]

          return (
            <g key={i}>
              <motion.line
                x1={32}
                x2={108}
                y1={y}
                y2={y}
                stroke="hsl(210 35% 72%)"
                strokeWidth={2}
                strokeLinecap="round"
                initial={{ x1: 32, x2: 108, opacity: 0.55 }}
                animate={{
                  x1: leftX,
                  x2: rightX,
                  opacity: [0.55, 0.16, 0.55, 0.16, 0.55],
                }}
                transition={{
                  duration: 2.4,
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay,
                }}
              />

              <motion.circle
                cx={32}
                cy={y}
                r={5.5}
                fill="url(#dnaStrandA)"
                initial={{ cx: 32, scale: 1, opacity: 0.92 }}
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
                cx={108}
                cy={y}
                r={5.5}
                fill="url(#dnaStrandB)"
                initial={{ cx: 108, scale: 1, opacity: 0.92 }}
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
