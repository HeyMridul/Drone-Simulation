/**
 * droneCamera.js
 * Manages two camera modes:
 *   1. FARM VIEW   — orbiting third-person camera tracking the drone
 *   2. FPV         — first-person camera mounted on the drone
 *
 * Smooth interpolation prevents jarring cuts.
 */

import * as THREE from 'three';

export class DroneCamera {
  constructor(renderer, physics, config = {}) {
    this.physics  = physics;
    this.renderer = renderer;

    // ── Mode ──────────────────────────────────────────────────────────────────
    /** @type {'farm'|'fpv'} */
    this.mode = 'farm';

    // ── Config ────────────────────────────────────────────────────────────────
    this.FARM_OFFSET  = config.farmOffset  ?? new THREE.Vector3(0, 10, 20);
    this.FARM_SMOOTH  = config.farmSmooth  ?? 4;    // position lerp speed
    this.LOOK_SMOOTH  = config.lookSmooth  ?? 6;    // lookAt lerp speed
    this.FPV_OFFSET   = config.fpvOffset   ?? new THREE.Vector3(0, 0.15, 0.3);

    // ── Cameras ───────────────────────────────────────────────────────────────
    const aspect = renderer.domElement.width / renderer.domElement.height || 1;

    this.farmCamera = new THREE.PerspectiveCamera(60, aspect, 0.1, 1000);
    this.farmCamera.position.set(0, 15, 30);

    this.fpvCamera  = new THREE.PerspectiveCamera(85, aspect, 0.05, 800);

    // ── Internal state ────────────────────────────────────────────────────────
    this._targetPos  = new THREE.Vector3();
    this._currentPos = new THREE.Vector3();
    this._lookAt     = new THREE.Vector3();
    this._qFrom      = new THREE.Quaternion();
    this._qTo        = new THREE.Quaternion();
    this._dummy      = new THREE.Object3D();

    // Resize handler
    this._onResize = () => this._handleResize();
    window.addEventListener('resize', this._onResize);
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  toggle() {
    this.mode = this.mode === 'farm' ? 'fpv' : 'farm';
  }

  /** @returns {THREE.PerspectiveCamera} The currently active camera. */
  get active() {
    return this.mode === 'fpv' ? this.fpvCamera : this.farmCamera;
  }

  /**
   * Update cameras each frame.
   * @param {number} dt Delta-time seconds
   */
  update(dt) {
    const ph = this.physics;
    const dronePos = new THREE.Vector3(ph.position.x, ph.position.y, ph.position.z);
    const droneRot = ph.rotation;

    if (this.mode === 'farm') {
      this._updateFarmCamera(dt, dronePos, droneRot);
    } else {
      this._updateFPVCamera(dt, dronePos, droneRot);
    }
  }

  destroy() {
    window.removeEventListener('resize', this._onResize);
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  _updateFarmCamera(dt, dronePos, droneRot) {
    const cam = this.farmCamera;

    // Desired position: offset rotated by yaw, then added to drone pos
    const yaw = droneRot.yaw;
    const ox = this.FARM_OFFSET.z * Math.sin(yaw) + this.FARM_OFFSET.x * Math.cos(yaw);
    const oy = this.FARM_OFFSET.y;
    const oz = this.FARM_OFFSET.z * Math.cos(yaw) - this.FARM_OFFSET.x * Math.sin(yaw);

    this._targetPos.set(dronePos.x + ox, dronePos.y + oy, dronePos.z + oz);
    cam.position.lerp(this._targetPos, Math.min(1, this.FARM_SMOOTH * dt));

    // SmoothLookAt
    this._lookAt.lerp(dronePos, Math.min(1, this.LOOK_SMOOTH * dt));
    cam.lookAt(this._lookAt);
  }

  _updateFPVCamera(dt, dronePos, droneRot) {
    const cam = this.fpvCamera;

    // Position: offset from drone in local space, rotated by yaw
    const yaw   = droneRot.yaw;
    const pitch = droneRot.pitch * 0.5; // slight pitch-coupling

    const fx = this.FPV_OFFSET.x * Math.cos(yaw) + this.FPV_OFFSET.z * Math.sin(yaw);
    const fz = -this.FPV_OFFSET.x * Math.sin(yaw) + this.FPV_OFFSET.z * Math.cos(yaw);

    cam.position.set(
      dronePos.x + fx,
      dronePos.y + this.FPV_OFFSET.y,
      dronePos.z + fz
    );

    // Look forward along yaw + a touch of pitch
    this._dummy.position.set(
      cam.position.x + Math.sin(yaw),
      cam.position.y - pitch,
      cam.position.z + Math.cos(yaw)
    );
    cam.lookAt(this._dummy.position);
  }

  _handleResize() {
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    const aspect = w / h;
    this.farmCamera.aspect = aspect;
    this.farmCamera.updateProjectionMatrix();
    this.fpvCamera.aspect  = aspect;
    this.fpvCamera.updateProjectionMatrix();
  }
}
