import React, { useEffect } from 'react';
import { GardenArt } from './botanical-art.jsx';
import './master-welcome.css';

// The pen follows reading order with hand-timed overlaps. The backdrop stays
// still, then fades as one layer after the last stroke settles.
const welcomeStrokes = [
  ['M22 64 C30 45 53 26 69 32 C82 37 65 79 59 104 C52 135 70 126 89 100 C103 81 109 61 119 51 C116 68 102 107 109 119 C117 134 145 97 157 66 C163 51 166 38 160 33', 0, 550],
  ['M145 112 C164 107 184 92 183 83 C181 69 160 83 154 100 C146 126 166 128 190 108', 470, 235],
  ['M190 108 C207 91 226 54 224 34 C223 25 216 32 209 46 C200 64 188 95 188 111 C188 129 205 124 221 109', 660, 300],
  ['M247 93 C251 79 238 79 226 91 C215 102 215 119 225 123 C236 129 252 117 262 106', 915, 205],
  ['M262 106 C263 92 280 80 289 85 C301 92 285 124 272 125 C261 126 258 115 262 106 C269 89 282 82 290 90 C294 97 304 98 312 92', 1080, 225],
  ['M306 124 C310 108 317 92 321 86 C319 101 313 119 315 119 C325 101 337 84 345 86 C353 88 338 116 339 123 C352 102 365 86 373 88 C382 91 366 114 372 122 C379 129 392 116 400 108', 1270, 365],
  ['M397 110 C411 105 427 94 426 86 C425 74 408 84 401 99 C391 121 405 133 424 122 C430 119 435 115 438 112', 1590, 220],
];

const sirStrokes = [
  ['M442 124 C451 115 450 128 439 138', 1795, 90],
  ['M468 113 C480 105 489 94 493 84 C491 90 501 96 505 104 C511 116 501 127 488 126 C479 125 479 117 485 114 C495 110 515 114 524 105', 1880, 265],
  ['M527 92 C521 104 514 121 522 125 C530 129 543 117 552 109', 2095, 180],
  ['M533 78 L535 74', 2250, 65],
  ['M548 123 C554 108 560 92 564 86 C566 92 562 102 563 104 C571 92 581 85 586 90 C594 97 584 112 584 118 C586 131 607 123 623 107', 2285, 245],
];

export function WorkspaceWelcome({ onClose, includeSir }) {
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const timer = window.setTimeout(onClose, reducedMotion.matches ? 1400 : 3800);
    function onEscape(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', onEscape);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onEscape);
    };
  }, [onClose]);

  return <section
    className="master-welcome"
    role="dialog"
    aria-modal="true"
    aria-labelledby="master-welcome-title"
    onAnimationEnd={event => {
      if (event.target === event.currentTarget && event.animationName === 'master-welcome-fade') onClose();
    }}
  >
    <h1 id="master-welcome-title" className="sr-only">{includeSir ? 'Welcome, sir' : 'Welcome'}</h1>
    <div className="welcome-garden-art" aria-hidden="true"><GardenArt variant="sprig" /></div>
    <svg className={`master-welcome-lettering${includeSir ? '' : ' master-welcome-lettering-short'}`}
      viewBox={includeSir ? '0 0 646 164' : '0 0 460 164'} aria-hidden="true" focusable="false">
      {(includeSir ? [...welcomeStrokes, ...sirStrokes] : welcomeStrokes).map(([path, delay, duration]) => <path
        key={path}
        d={path}
        pathLength="1"
        style={{ '--pen-delay': `${delay}ms`, '--pen-duration': `${duration}ms` }}
      />)}
    </svg>
    <button className="master-welcome-skip" type="button" autoFocus onClick={onClose}>Skip welcome</button>
  </section>;
}
