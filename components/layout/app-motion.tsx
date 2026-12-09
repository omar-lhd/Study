'use client'

const motionStyles = `
/* Lightweight Nafas motion: compositor transforms only, no per-frame blur or background repaint. */
@keyframes nafas-page-enter {
  from { transform: translate3d(12px, 0, 0); }
  to { transform: translate3d(0, 0, 0); }
}
@keyframes nafas-liquid-flow {
  0% { transform: translate3d(-1.2%, 0, 0) scale(1); }
  50% { transform: translate3d(1.3%, .8%, 0) scale(1.035); }
  100% { transform: translate3d(-.4%, -.6%, 0) scale(1.015); }
}
@keyframes nafas-liquid-glow {
  0% { transform: translate3d(-2%, 1%, 0) rotate(-3deg) scale(.96); }
  100% { transform: translate3d(2%, -1%, 0) rotate(3deg) scale(1.06); }
}
[data-app-main] {
  animation: nafas-page-enter 150ms cubic-bezier(.2,.75,.25,1) !important;
  animation-fill-mode: none !important;
}
.nafas-pattern::before, .nafas-pattern::after { will-change: transform; }
.nafas-pattern::after { filter: none !important; opacity: .2 !important; }
.profile-preview-backdrop, .profile-preview-sheet {
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}
a[aria-current="page"] > span {
  transform: scale(1.14);
  transition: transform 150ms cubic-bezier(.2,.75,.25,1);
}
@media (max-width: 767px) {
  .nafas-glass-floating, .nafas-bottom-nav, .nafas-topbar,
  .nafas-glass, .profile-preview-backdrop, .profile-preview-sheet {
    -webkit-backdrop-filter: none !important;
    backdrop-filter: none !important;
  }
}
@media (prefers-reduced-motion: reduce) {
  [data-app-main] { animation: none !important; }
  .nafas-pattern::before, .nafas-pattern::after { animation: none !important; }
}
`

export function AppMotion() {
  return <style data-nafas-motion>{motionStyles}</style>
}
