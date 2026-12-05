// Frame-rate-independent camera follow with look-ahead, zoom transitions, and trauma-squared shake.

import { clamp } from './rng.js';

export function createCamera(startX = 0, startY = 0) {
  return {
    x: startX,
    y: startY,
    zoom: 1.0,
    targetZoom: 1.0,
    trauma: 0,
    shakeTime: 0,
    shakeX: 0,
    shakeY: 0,
    shakeAngle: 0,
  };
}

export function snapCamera(camera, x, y, zoom = 1.0) {
  camera.x = x;
  camera.y = y;
  camera.zoom = zoom;
  camera.targetZoom = zoom;
  camera.shakeX = 0;
  camera.shakeY = 0;
  camera.shakeAngle = 0;
}

export function stepCamera(camera, targetX, targetY, velX, velY, targetZoom, dt, realDt) {
  camera.targetZoom = targetZoom;

  // Frame-rate-independent exponential smoothing
  const followT = 1 - Math.exp(-6.5 * dt);
  const zoomT = 1 - Math.exp(-5.5 * dt);

  const lookAheadScale = targetZoom < 0.4 ? 0 : 0.28;
  const goalX = targetX + velX * lookAheadScale;
  const goalY = targetY + velY * lookAheadScale;

  camera.x += (goalX - camera.x) * followT;
  camera.y += (goalY - camera.y) * followT;
  camera.zoom += (camera.targetZoom - camera.zoom) * zoomT;

  // Trauma-squared screen shake decayed in real time so hit-stop never freezes shake off-center
  if (camera.trauma > 0) {
    camera.trauma = Math.max(0, camera.trauma - 1.35 * realDt);
    const shake = camera.trauma * camera.trauma;
    camera.shakeTime += realDt * 34;
    camera.shakeX = Math.sin(camera.shakeTime * 1.7) * 11 * shake;
    camera.shakeY = Math.sin(camera.shakeTime * 2.3) * 8 * shake;
    camera.shakeAngle = Math.sin(camera.shakeTime * 1.1) * 0.025 * shake;
    if (camera.trauma === 0) {
      camera.shakeX = 0;
      camera.shakeY = 0;
      camera.shakeAngle = 0;
    }
  }
}

export function addCameraTrauma(camera, amount) {
  camera.trauma = clamp(camera.trauma + amount, 0, 1);
}

export function screenToWorld(camera, screenX, screenY, viewWidth, viewHeight) {
  return {
    x: (screenX - viewWidth / 2) / camera.zoom + camera.x,
    y: (screenY - viewHeight / 2) / camera.zoom + camera.y,
  };
}
