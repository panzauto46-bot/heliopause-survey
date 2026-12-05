// Unified keyboard and mouse input manager for orbital flight, star chart plotting, and rover control.

import { screenToWorld } from './camera.js';

export function createInputController(canvas, camera, actions) {
  const keys = new Set();
  let mouseDownLeft = false;
  let mouseDownRight = false;
  let mouseScreenX = 0;
  let mouseScreenY = 0;
  let pointerInside = false;

  function onKeyDown(e) {
    const code = e.code;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }
    if (!keys.has(code)) {
      if (code === 'KeyE' || code === 'Enter') actions.onInteract();
      if (code === 'KeyM' || code === 'Tab') {
        e.preventDefault();
        actions.onToggleChart();
      }
      if (code === 'KeyV') actions.onToggleAudio();
      if (code === 'KeyR') actions.onRestart();
    }
    keys.add(code);
    actions.onUserGesture();
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function onMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    mouseScreenX = e.clientX - rect.left;
    mouseScreenY = e.clientY - rect.top;
    pointerInside = true;
  }

  function onMouseDown(e) {
    actions.onUserGesture();
    const rect = canvas.getBoundingClientRect();
    mouseScreenX = e.clientX - rect.left;
    mouseScreenY = e.clientY - rect.top;
    if (e.button === 0) {
      mouseDownLeft = true;
      const worldPt = screenToWorld(camera, mouseScreenX, mouseScreenY, rect.width, rect.height);
      actions.onCanvasClick(worldPt);
    } else if (e.button === 2) {
      mouseDownRight = true;
    }
  }

  function onMouseUp(e) {
    if (e.button === 0) mouseDownLeft = false;
    if (e.button === 2) mouseDownRight = false;
  }

  function onContextMenu(e) {
    e.preventDefault();
  }

  function onBlur() {
    keys.clear();
    mouseDownLeft = false;
    mouseDownRight = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('contextmenu', onContextMenu);

  return {
    sample(viewWidth, viewHeight) {
      const aimWorld = pointerInside && mouseDownLeft
        ? screenToWorld(camera, mouseScreenX, mouseScreenY, viewWidth, viewHeight)
        : null;

      return {
        thrust: keys.has('KeyW') || keys.has('ArrowUp'),
        brake: keys.has('KeyS') || keys.has('ArrowDown'),
        left: keys.has('KeyA') || keys.has('ArrowLeft'),
        right: keys.has('KeyD') || keys.has('ArrowRight'),
        boost: keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyF'),
        scan: keys.has('Space') || mouseDownRight,
        aimWorld,
      };
    },
  };
}
