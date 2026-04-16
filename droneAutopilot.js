/**
 * droneAutopilot.js
 * Autonomous waypoint-following patrol system.
 *
 * The autopilot:
 *  1. Climbs to safe cruise altitude
 *  2. Flies toward the next waypoint (PD controller)
 *  3. Slows on approach, holds briefly at waypoint, then moves on
 *  4. Loops the route or returns to base
 */

export class DroneAutopilot {
  constructor(physics, config = {}) {
    this.physics = physics;

    // ── Config ────────────────────────────────────────────────────────────────
    this.CRUISE_ALTITUDE    = config.cruiseAltitude    ?? 8;
    this.WAYPOINT_RADIUS    = config.waypointRadius    ?? 1.8;   // arrival threshold
    this.APPROACH_RADIUS    = config.approachRadius    ?? 6;     // start braking
    this.MAX_THRUST         = config.maxThrust         ?? 10;
    this.VERTICAL_GAIN      = config.verticalGain      ?? 8;
    this.HORIZONTAL_GAIN    = config.horizontalGain    ?? 5;
    this.DWELL_TIME         = config.dwellTime         ?? 1.8;   // seconds at each WP
    this.LOOP               = config.loop              ?? true;

    // ── State ─────────────────────────────────────────────────────────────────
    this.waypoints      = [];
    this._wpIndex       = 0;
    this._dwellTimer    = 0;
    this._isDwelling    = false;
    this.active         = false;
    this.finished       = false;

    /** Callback: fn(waypointIndex, waypoint) fired on each arrival. */
    this.onWaypointReached = null;
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /**
   * Set the patrol route.
   * @param {Array<{x,y,z,label?,dwell?}>} waypoints
   */
  setRoute(waypoints) {
    this.waypoints  = waypoints.map(wp => ({
      x: wp.x ?? 0,
      y: wp.y ?? this.CRUISE_ALTITUDE,
      z: wp.z ?? 0,
      label: wp.label ?? '',
      dwell: wp.dwell ?? this.DWELL_TIME,
    }));
    this._wpIndex    = 0;
    this._dwellTimer = 0;
    this._isDwelling = false;
    this.finished    = false;
  }

  start() { this.active = true;  this.finished = false; }
  stop()  { this.active = false; }

  /** Called each frame — returns info object for the HUD. */
  update(dt) {
    if (!this.active || this.waypoints.length === 0 || this.finished) return null;

    const ph = this.physics;
    const wp = this.waypoints[this._wpIndex];

    // ── Dwell at waypoint ─────────────────────────────────────────────────────
    if (this._isDwelling) {
      this._dwellTimer -= dt;
      ph.throttle = 0.25;
      if (this._dwellTimer <= 0) {
        this._isDwelling = false;
        this._advance();
      }
      return this._info(wp, 'DWELL');
    }

    // ── Navigate toward current waypoint ─────────────────────────────────────
    const dx = wp.x - ph.position.x;
    const dy = wp.y - ph.position.y;
    const dz = wp.z - ph.position.z;
    const dist3d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const distH  = Math.sqrt(dx * dx + dz * dz);

    // ── Vertical PD ──────────────────────────────────────────────────────────
    const vForce = dy * this.VERTICAL_GAIN - ph.velocity.y * 4;
    ph.applyForce(0, Math.max(-12, Math.min(12, vForce)), 0);

    // ── Horizontal PD ────────────────────────────────────────────────────────
    if (distH > 0.1) {
      const speedScale = Math.min(distH / this.APPROACH_RADIUS, 1);
      const hx = (dx / distH) * this.MAX_THRUST * speedScale;
      const hz = (dz / distH) * this.MAX_THRUST * speedScale;

      // Brake: cancel opposing velocity
      const brakeX = -ph.velocity.x * 3 * (1 - speedScale);
      const brakeZ = -ph.velocity.z * 3 * (1 - speedScale);

      ph.applyForce(hx + brakeX, 0, hz + brakeZ);

      // Align yaw toward waypoint
      const targetYaw = Math.atan2(dx, dz);
      let dyaw = targetYaw - ph.rotation.yaw;
      // Wrap to [-π, π]
      while (dyaw >  Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      ph.applyYaw(dyaw * 3 * dt);
    }

    ph.throttle = 0.55;

    // ── Arrival check ─────────────────────────────────────────────────────────
    if (dist3d < this.WAYPOINT_RADIUS) {
      this._isDwelling = true;
      this._dwellTimer = wp.dwell;
      if (this.onWaypointReached) this.onWaypointReached(this._wpIndex, wp);
    }

    return this._info(wp, 'FLY');
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  _advance() {
    this._wpIndex++;
    if (this._wpIndex >= this.waypoints.length) {
      if (this.LOOP) {
        this._wpIndex = 0;
      } else {
        this.finished = true;
        this.active   = false;
      }
    }
  }

  _info(wp, phase) {
    return {
      phase,
      waypointIndex : this._wpIndex,
      waypointLabel : wp.label,
      waypointTotal : this.waypoints.length,
      dwellRemaining: this._dwellTimer,
    };
  }

  get currentWaypointLabel() {
    return this.waypoints[this._wpIndex]?.label ?? '';
  }
}
