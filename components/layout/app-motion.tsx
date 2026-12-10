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
  animation: nafas-page-enter 115ms cubic-bezier(.2,.75,.25,1) both !important;
  animation-fill-mode: both !important;
}
.nafas-pattern::before, .nafas-pattern::after { will-change: transform; }
.nafas-pattern::after { filter: none !important; opacity: .2 !important; }
.profile-preview-backdrop, .profile-preview-sheet {
  -webkit-backdrop-filter: blur(9px) saturate(125%) !important;
    backdrop-filter: blur(9px) saturate(125%) !important;
}
.profile-preview-sheet a[aria-label],
button[aria-label="Choose platform icon"] {
  border-radius: 0 !important;
  clip-path: polygon(13% 0,87% 0,100% 13%,100% 87%,87% 100%,13% 100%,0 87%,0 13%);
}
a[aria-current="page"] > span {
  transform: scale(1.14);
  transition: transform 150ms cubic-bezier(.2,.75,.25,1);
}
[role="group"] button[aria-label="instagram"], .profile-preview-sheet a[aria-label="instagram"] { color: #E4405F !important; }
[role="group"] button[aria-label="tiktok"], .profile-preview-sheet a[aria-label="tiktok"] { color: #F4F4F4 !important; }
[role="group"] button[aria-label="facebook"], .profile-preview-sheet a[aria-label="facebook"] { color: #1877F2 !important; }
[role="group"] button[aria-label="whatsapp"], .profile-preview-sheet a[aria-label="whatsapp"] { color: #25D366 !important; }
[role="group"] button[aria-label="telegram"], .profile-preview-sheet a[aria-label="telegram"] { color: #26A5E4 !important; }
[role="group"] button[aria-label="snapchat"], .profile-preview-sheet a[aria-label="snapchat"] { color: #FFFC00 !important; }
[role="group"] button[aria-label="x"], .profile-preview-sheet a[aria-label="x"] { color: #F4F4F4 !important; }
@media (max-width: 767px) {
  .nafas-glass-floating, .nafas-bottom-nav, .nafas-topbar,
  .nafas-glass, .profile-preview-backdrop, .profile-preview-sheet {
    -webkit-backdrop-filter: blur(9px) saturate(125%) !important;
    backdrop-filter: blur(9px) saturate(125%) !important;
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
