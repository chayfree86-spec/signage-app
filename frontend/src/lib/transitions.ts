import type { CSSProperties } from 'react';

export const TRANSITION_LIBRARY = [
  { id: 'fade-scale', label: 'Fade + Scale (Default)', group: 'Fade' },
  { id: 'fade', label: 'Simple Fade', group: 'Fade' },
  { id: 'blur-fade', label: 'Blur Dissolve', group: 'Fade' },
  { id: 'slide-left', label: 'Slide Left', group: 'Slide' },
  { id: 'slide-right', label: 'Slide Right', group: 'Slide' },
  { id: 'slide-up', label: 'Slide Up', group: 'Slide' },
  { id: 'slide-down', label: 'Slide Down', group: 'Slide' },
  { id: 'zoom', label: 'Zoom In', group: 'Zoom' },
  { id: 'zoom-out', label: 'Zoom Out', group: 'Zoom' },
  { id: 'ken-burns', label: 'Ken Burns Pan', group: 'Zoom' },
  { id: 'rotate', label: 'Rotate + Zoom', group: '3D & Motion' },
  { id: 'flip-x', label: '3D Flip Vertical', group: '3D & Motion' },
  { id: 'flip-y', label: '3D Flip Horizontal', group: '3D & Motion' },
  { id: 'bounce-in', label: 'Bounce Pop', group: '3D & Motion' },
  { id: 'swing-in', label: 'Swing Drop', group: '3D & Motion' },
  { id: 'wipe-left', label: 'Wipe Left', group: 'Wipe' },
  { id: 'wipe-right', label: 'Wipe Right', group: 'Wipe' },
  { id: 'wipe-up', label: 'Wipe Up', group: 'Wipe' },
  { id: 'wipe-down', label: 'Wipe Down', group: 'Wipe' },
  { id: 'curtain', label: 'Center Curtain', group: 'Wipe' },
  { id: 'none', label: 'Instant Cut', group: 'Basic' },
] as const;

export type TransitionStyle = (typeof TRANSITION_LIBRARY)[number]['id'];

export const TRANSITION_OPTIONS = TRANSITION_LIBRARY.map(({ id, label, group }) => ({
  value: id,
  label,
  group,
}));

// Instant local portrait fallback slides (zero network dependency)
export const SAMPLE_PREVIEW_SLIDES: [string, string] = [
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 320">
      <defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#18181b"/><stop offset="55%" stop-color="#422006"/><stop offset="100%" stop-color="#ca8a04"/></linearGradient></defs>
      <rect width="180" height="320" fill="url(#a)"/>
      <circle cx="90" cy="118" r="46" fill="#facc15" fill-opacity="0.22" stroke="#facc15" stroke-width="2"/>
      <text x="90" y="124" text-anchor="middle" fill="#fef08a" font-family="Arial,sans-serif" font-size="16" font-weight="700">SLIDE 1</text>
      <text x="90" y="210" text-anchor="middle" fill="#ffffff" fill-opacity="0.8" font-family="Arial,sans-serif" font-size="11">Portrait Preview</text>
    </svg>`
  )}`,
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 320">
      <defs><linearGradient id="b" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#09090b"/><stop offset="55%" stop-color="#064e3b"/><stop offset="100%" stop-color="#10b981"/></linearGradient></defs>
      <rect width="180" height="320" fill="url(#b)"/>
      <rect x="44" y="74" width="92" height="92" rx="18" fill="#34d399" fill-opacity="0.2" stroke="#34d399" stroke-width="2"/>
      <text x="90" y="125" text-anchor="middle" fill="#a7f3d0" font-family="Arial,sans-serif" font-size="16" font-weight="700">SLIDE 2</text>
      <text x="90" y="210" text-anchor="middle" fill="#ffffff" fill-opacity="0.8" font-family="Arial,sans-serif" font-size="11">Next Item</text>
    </svg>`
  )}`,
];

/**
 * Computes inline CSS properties for active, outgoing (prev), and idle slides.
 */
export function getSlideTransitionStyle(
  transitionStyle: string,
  role: 'active' | 'prev' | 'idle',
  isTransitioning: boolean,
  durationMs = 550,
): CSSProperties {
  const ease = `${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
  const style: CSSProperties = {
    position: 'absolute',
    inset: 0,
    opacity: 0,
    zIndex: 0,
    pointerEvents: 'none',
    transition: 'none',
    transform: 'none',
    filter: 'none',
    clipPath: 'none',
    backfaceVisibility: 'hidden',
  };

  if (transitionStyle === 'none') {
    if (role === 'active') {
      style.opacity = 1;
      style.zIndex = 10;
      style.pointerEvents = 'auto';
    }
    return style;
  }

  if (role === 'active') {
    style.opacity = 1;
    style.zIndex = 10;
    style.pointerEvents = 'auto';

    if (!isTransitioning) {
      style.transform = transitionStyle === 'ken-burns' ? 'scale(1.06)' : 'none';
      if (transitionStyle === 'ken-burns') {
        style.transition = 'transform 4000ms ease-out';
      }
      return style;
    }

    switch (transitionStyle) {
      case 'slide-left':
      case 'slide-right':
      case 'slide-up':
      case 'slide-down':
        style.transition = `transform ${ease}`;
        style.transform = 'translate3d(0, 0, 0)';
        break;
      case 'zoom':
      case 'zoom-out':
        style.transition = `transform ${ease}, opacity ${ease}`;
        style.transform = 'scale(1)';
        break;
      case 'ken-burns':
        style.transition = 'transform 4000ms ease-out, opacity 600ms ease-in-out';
        style.transform = 'scale(1.06)';
        break;
      case 'rotate':
        style.transition = `transform ${ease}, opacity ${ease}`;
        style.transform = 'scale(1) rotate(0deg)';
        break;
      case 'flip-x':
        style.transition = `transform ${ease}, opacity ${ease}`;
        style.transform = 'perspective(900px) rotateX(0deg)';
        break;
      case 'flip-y':
        style.transition = `transform ${ease}, opacity ${ease}`;
        style.transform = 'perspective(900px) rotateY(0deg)';
        break;
      case 'blur-fade':
        style.transition = `opacity ${ease}, filter ${ease}, transform ${ease}`;
        style.filter = 'blur(0px)';
        style.transform = 'scale(1)';
        break;
      case 'bounce-in':
        style.transition = `transform ${durationMs}ms cubic-bezier(0.34, 1.56, 0.64, 1), opacity 350ms ease-out`;
        style.transform = 'scale(1)';
        break;
      case 'swing-in':
        style.transition = `transform ${durationMs}ms cubic-bezier(0.34, 1.4, 0.64, 1), opacity 400ms ease-out`;
        style.transform = 'translateY(0) rotate(0deg)';
        break;
      case 'wipe-left':
      case 'wipe-right':
      case 'wipe-up':
      case 'wipe-down':
      case 'curtain':
        style.transition = `clip-path ${ease}`;
        style.clipPath = 'inset(0% 0% 0% 0%)';
        style.zIndex = 25;
        break;
      case 'fade':
      case 'fade-scale':
      default:
        break;
    }
    return style;
  }

  if (role === 'prev') {
    style.zIndex = 20;

    switch (transitionStyle) {
      case 'fade':
        style.transition = `opacity ${ease}`;
        style.opacity = 0;
        break;
      case 'slide-left':
        style.transition = `transform ${ease}`;
        style.opacity = 1;
        style.transform = 'translate3d(-100%, 0, 0)';
        break;
      case 'slide-right':
        style.transition = `transform ${ease}`;
        style.opacity = 1;
        style.transform = 'translate3d(100%, 0, 0)';
        break;
      case 'slide-up':
        style.transition = `transform ${ease}`;
        style.opacity = 1;
        style.transform = 'translate3d(0, -100%, 0)';
        break;
      case 'slide-down':
        style.transition = `transform ${ease}`;
        style.opacity = 1;
        style.transform = 'translate3d(0, 100%, 0)';
        break;
      case 'zoom':
        style.transition = `opacity ${ease}, transform ${ease}`;
        style.opacity = 0;
        style.transform = 'scale(1.08)';
        break;
      case 'zoom-out':
        style.transition = `opacity ${ease}, transform ${ease}`;
        style.opacity = 0;
        style.transform = 'scale(0.86)';
        break;
      case 'ken-burns':
        style.transition = 'opacity 600ms ease-in-out';
        style.opacity = 0;
        style.transform = 'scale(1.06)';
        break;
      case 'rotate':
        style.transition = `opacity ${ease}, transform ${ease}`;
        style.opacity = 0;
        style.transform = 'scale(0.75) rotate(12deg)';
        break;
      case 'flip-x':
        style.transition = `opacity ${ease}, transform ${ease}`;
        style.opacity = 0;
        style.transform = 'perspective(900px) rotateX(90deg)';
        break;
      case 'flip-y':
        style.transition = `opacity ${ease}, transform ${ease}`;
        style.opacity = 0;
        style.transform = 'perspective(900px) rotateY(90deg)';
        break;
      case 'blur-fade':
        style.transition = `opacity ${ease}, filter ${ease}, transform ${ease}`;
        style.opacity = 0;
        style.filter = 'blur(10px)';
        style.transform = 'scale(1.04)';
        break;
      case 'bounce-in':
        style.transition = `opacity 350ms ease-out, transform 350ms ease-out`;
        style.opacity = 0;
        style.transform = 'scale(0.85)';
        break;
      case 'swing-in':
        style.transition = `opacity 400ms ease-out, transform 400ms ease-out`;
        style.opacity = 0;
        style.transform = 'translateY(12%) rotate(4deg)';
        break;
      case 'wipe-left':
      case 'wipe-right':
      case 'wipe-up':
      case 'wipe-down':
      case 'curtain':
        style.opacity = 1;
        style.zIndex = 15;
        break;
      case 'fade-scale':
      default:
        style.transition = `opacity ${ease}, transform ${ease}`;
        style.opacity = 0;
        style.transform = 'scale(0.95)';
        break;
    }
    return style;
  }

  // Idle / initial off-screen setup before transition triggers
  switch (transitionStyle) {
    case 'slide-left':
      style.transform = 'translate3d(100%, 0, 0)';
      break;
    case 'slide-right':
      style.transform = 'translate3d(-100%, 0, 0)';
      break;
    case 'slide-up':
      style.transform = 'translate3d(0, 100%, 0)';
      break;
    case 'slide-down':
      style.transform = 'translate3d(0, -100%, 0)';
      break;
    case 'zoom':
      style.transform = 'scale(0.88)';
      break;
    case 'zoom-out':
      style.transform = 'scale(1.14)';
      break;
    case 'ken-burns':
      style.transform = 'scale(1)';
      break;
    case 'rotate':
      style.transform = 'scale(0.75) rotate(-12deg)';
      break;
    case 'flip-x':
      style.transform = 'perspective(900px) rotateX(-90deg)';
      break;
    case 'flip-y':
      style.transform = 'perspective(900px) rotateY(-90deg)';
      break;
    case 'blur-fade':
      style.filter = 'blur(10px)';
      style.transform = 'scale(1.04)';
      break;
    case 'bounce-in':
      style.transform = 'scale(0.7)';
      break;
    case 'swing-in':
      style.transform = 'translateY(-18%) rotate(-6deg)';
      break;
    case 'wipe-left':
      style.clipPath = 'inset(0% 0% 0% 100%)';
      break;
    case 'wipe-right':
      style.clipPath = 'inset(0% 100% 0% 0%)';
      break;
    case 'wipe-up':
      style.clipPath = 'inset(100% 0% 0% 0%)';
      break;
    case 'wipe-down':
      style.clipPath = 'inset(0% 0% 100% 0%)';
      break;
    case 'curtain':
      style.clipPath = 'inset(0% 50% 0% 50%)';
      break;
    default:
      style.transform = 'none';
      break;
  }

  return style;
}
