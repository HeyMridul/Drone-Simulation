/**
 * droneController.js
 * Translates keyboard input into physics forces on the drone.
 *
 * Controls:
 *   W / S          → forward / backward
 *   A / D          → strafe left / right
 *   ArrowUp / Down → altitude up / down
 *   Q / E          → yaw left / right
 */

export class DroneController {
  constructor(physics, config = {}) {
    this.physics = physics;

    // ── Config ────────────────────────────────────────────────────────────────
    this.MOVE_THRUST   = config.moveThrust   ?? 9;
    this.LIFT_THRUST   = config.liftThrust   ?? 14;
    this.YAW_SPEED     = config.yawSpeed     ?? 2.0;  // rad/s

    // ── Key state ────────────────────────────────────────────────────────────
    this._keys = new Set();
    this.enabled = true;

    this._onKeyDown = (e) => this._keys.add(e.code);
    this._onKeyUp   = (e) => this._keys.delete(e.code);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup',   this._onKeyUp);
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /** Call once per animation frame. */
  update(dt) {
    if (!this.enabled) return;

    const ph  = this.physics;
    const yaw = ph.rotation.yaw;

    // Forward/backward — world-space projected along yaw
    const fwd = this._keys.has('KeyW') ? 1 : this._keys.has('KeyS') ? -1 : 0;
    if (fwd !== 0) {
      ph.applyForce(
        Math.sin(yaw) * fwd * this.MOVE_THRUST,
        0,
        Math.cos(yaw) * fwd * this.MOVE_THRUST
      );
    }

    // Strafe left/right — perpendicular to yaw
    const strafe = this._keys.has('KeyD') ? 1 : this._keys.has('KeyA') ? -1 : 0;
    if (strafe !== 0) {
      ph.applyForce(
        Math.cos(yaw) * strafe * this.MOVE_THRUST,
        0,
        -Math.sin(yaw) * strafe * this.MOVE_THRUST
      );
    }

    // Altitude
    const lift = this._keys.has('ArrowUp') ? 1 : this._keys.has('ArrowDown') ? -1 : 0;
    if (lift !== 0) {
      ph.applyForce(0, lift * this.LIFT_THRUST * dt * 60, 0);
    }

    // Yaw
    const yawInput = this._keys.has('KeyQ') ? -1 : this._keys.has('KeyE') ? 1 : 0;
    if (yawInput !== 0) {
      ph.applyYaw(yawInput * this.YAW_SPEED * dt);
    }

    // Throttle estimate (for battery drain)
    const anyInput = fwd || strafe || lift || yawInput;
    ph.throttle = anyInput ? 0.6 : 0.3; // idle vs active throttle
  }

  /** Which keys are currently pressed — for UI badges. */
  get activeKeys() {
    return [...this._keys];
  }

  /** Clean up event listeners when done. */
  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup',   this._onKeyUp);
  }
}
