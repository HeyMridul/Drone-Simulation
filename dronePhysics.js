/**
 * dronePhysics.js
 * Lightweight drone physics simulation — no heavy engine needed.
 * Models: position, velocity, acceleration, rotation, hover oscillation, battery drain.
 */

export class DronePhysics {
  constructor(config = {}) {
    // ── Tuneable constants ───────────────────────────────────────────────────
    this.THRUST_FORCE      = config.thrustForce      ?? 18;   // units/s²
    this.DRAG              = config.drag             ?? 0.88;  // velocity damping per frame (0–1)
    this.ANGULAR_DRAG      = config.angularDrag      ?? 0.80;
    this.GRAVITY           = config.gravity          ?? 4.5;   // downward pull (simplified)
    this.MAX_SPEED         = config.maxSpeed         ?? 12;
    this.MAX_YAW_SPEED     = config.maxYawSpeed      ?? Math.PI * 0.6; // rad/s
    this.HOVER_AMP         = config.hoverAmp         ?? 0.06;  // hover oscillation amplitude
    this.HOVER_FREQ        = config.hoverFreq        ?? 1.4;   // Hz
    this.TILT_MAX          = config.tiltMax          ?? 0.28;  // max pitch/roll in radians
    this.TILT_SMOOTH       = config.tiltSmooth       ?? 6;     // tilt interpolation speed
    this.MIN_ALTITUDE      = config.minAltitude      ?? 0.5;
    this.BATTERY_DRAIN     = config.batteryDrain     ?? 0.004; // % per second at full throttle

    // ── State ────────────────────────────────────────────────────────────────
    this.position     = { x: 0, y: 4, z: 0 };
    this.velocity     = { x: 0, y: 0, z: 0 };
    this.rotation     = { pitch: 0, roll: 0, yaw: 0 };   // radians
    this._targetTilt  = { pitch: 0, roll: 0 };

    this.battery      = 100;   // 0–100 %
    this.time         = 0;
    this.isGrounded   = false;
    this.throttle     = 0;     // 0–1, set externally each frame

    // Input forces accumulator — reset each tick
    this._force = { x: 0, y: 0, z: 0 };
    this._yawForce = 0;
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /** Apply a thrust vector in world-space (call before update). */
  applyForce(fx, fy, fz) {
    this._force.x += fx;
    this._force.y += fy;
    this._force.z += fz;
  }

  /** Apply yaw torque (+ = clockwise from above). */
  applyYaw(amount) {
    this._yawForce += amount;
  }

  /**
   * Integrate one physics tick.
   * @param {number} dt  Delta-time in seconds
   */
  update(dt) {
    this.time += dt;

    // Clamp dt to avoid spiral-of-death on tab hidden etc.
    dt = Math.min(dt, 0.05);

    // ── Gravity ──────────────────────────────────────────────────────────────
    this._force.y -= this.GRAVITY * dt;

    // ── Integrate velocity ───────────────────────────────────────────────────
    this.velocity.x = (this.velocity.x + this._force.x * dt) * this.DRAG;
    this.velocity.y = (this.velocity.y + this._force.y * dt) * this.DRAG;
    this.velocity.z = (this.velocity.z + this._force.z * dt) * this.DRAG;

    // Speed clamp (horizontal only to allow free vertical)
    const hspeed = Math.sqrt(this.velocity.x ** 2 + this.velocity.z ** 2);
    if (hspeed > this.MAX_SPEED) {
      const scale = this.MAX_SPEED / hspeed;
      this.velocity.x *= scale;
      this.velocity.z *= scale;
    }

    // ── Yaw ──────────────────────────────────────────────────────────────────
    this.rotation.yaw += this._yawForce * dt;

    // ── Hover oscillation ────────────────────────────────────────────────────
    const hover = Math.sin(this.time * this.HOVER_FREQ * Math.PI * 2) * this.HOVER_AMP;

    // ── Integrate position ───────────────────────────────────────────────────
    this.position.x += this.velocity.x * dt;
    this.position.y += this.velocity.y * dt + hover * dt;
    this.position.z += this.velocity.z * dt;

    // Ground collision
    if (this.position.y < this.MIN_ALTITUDE) {
      this.position.y = this.MIN_ALTITUDE;
      this.velocity.y = Math.max(0, this.velocity.y);
      this.isGrounded = true;
    } else {
      this.isGrounded = false;
    }

    // ── Tilt (visual only, not aerodynamic) ──────────────────────────────────
    const hv = Math.sqrt(this.velocity.x ** 2 + this.velocity.z ** 2);
    const speedRatio = Math.min(hv / this.MAX_SPEED, 1);

    // Pitch: tilt forward in movement direction
    this._targetTilt.pitch = -speedRatio * this.TILT_MAX *
      Math.cos(this.rotation.yaw) * Math.sign(this.velocity.z || 1);

    // Roll: tilt sideways
    this._targetTilt.roll = speedRatio * this.TILT_MAX *
      Math.sin(this.rotation.yaw);

    this.rotation.pitch += (this._targetTilt.pitch - this.rotation.pitch) * this.TILT_SMOOTH * dt;
    this.rotation.roll  += (this._targetTilt.roll  - this.rotation.roll)  * this.TILT_SMOOTH * dt;

    // ── Battery ───────────────────────────────────────────────────────────────
    const drain = this.throttle * this.BATTERY_DRAIN * dt * 60;
    this.battery = Math.max(0, this.battery - drain);

    // ── Reset accumulators ────────────────────────────────────────────────────
    this._force.x = 0;
    this._force.y = 0;
    this._force.z = 0;
    this._yawForce = 0;
  }

  /** Convenience: world-space speed scalar. */
  get speed() {
    return Math.sqrt(
      this.velocity.x ** 2 + this.velocity.y ** 2 + this.velocity.z ** 2
    );
  }

  /** Altitude above min ground (same as y here). */
  get altitude() {
    return this.position.y;
  }

  /** Teleport — e.g. resetting to base. */
  setPosition(x, y, z) {
    this.position.x = x;
    this.position.y = y;
    this.position.z = z;
    this.velocity.x = 0;
    this.velocity.y = 0;
    this.velocity.z = 0;
  }
}
