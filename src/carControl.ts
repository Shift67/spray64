import * as THREE from 'three';
import { tuning } from './tuning';

const D = Math.PI / 180;

/** 轉車：左右不限，上下有界；放手有慣性。 */
export class CarControl {
  private yaw = tuning.startYaw; private pitch = tuning.startPitch;
  private toYaw = this.yaw; private toPitch = this.pitch;
  private vYaw = 0; private vPitch = 0;
  held = false;

  get angles() { return { yaw: this.yaw, pitch: this.pitch }; }

  grab() { this.held = true; this.vYaw = this.vPitch = 0; this.toYaw = this.yaw; this.toPitch = this.pitch; }

  /** 結算轉圈與重來：直接擺到指定角度 */
  pose(yaw: number, pitch: number) { this.held = false; this.yaw = this.toYaw = yaw; this.pitch = this.toPitch = pitch; this.vYaw = this.vPitch = 0; this.moved = true; }
  private moved = false;

  /** 首頁沒人碰時自己慢慢轉，俯仰慢慢回到 pitch */
  drift(yaw: number, pitch: number, k: number) { this.toYaw += yaw; this.toPitch += (pitch - this.toPitch) * k; }

  /** 開始噴漆時立刻定住，不然慣性會讓線條歪掉 */
  halt() { this.vYaw = this.vPitch = 0; this.toYaw = this.yaw; this.toPitch = this.pitch; }

  /** dx, dy：移動量 / 螢幕參考寬度 */
  drag(dx: number, dy: number, dt: number) {
    const y = dx * tuning.yawPerScreen, p = dy * tuning.pitchPerScreen;
    this.toYaw += y;
    this.toPitch = THREE.MathUtils.clamp(this.toPitch + p, tuning.pitchMin, tuning.pitchMax);
    // 放手速度取最近約 50ms 的平均，單一雜訊事件不會甩飛
    const k = 1 - Math.exp(-dt / 0.05), t = Math.max(dt, 1 / 240);
    this.vYaw += (y / t - this.vYaw) * k; this.vPitch += (p / t - this.vPitch) * k;
  }

  /** idle：放手前手指停了多久（秒），停住再放就不滑 */
  release(idle: number) {
    this.held = false;
    const keep = Math.exp(-idle / 0.04);
    this.vYaw = THREE.MathUtils.clamp(this.vYaw * keep, -900, 900); this.vPitch = THREE.MathUtils.clamp(this.vPitch * keep, -300, 300);
  }

  /** 回傳這一格有沒有動，用來決定要不要更新陰影 */
  update(dt: number, target: THREE.Object3D) {
    if (!this.held) {
      const decay = tuning.spinInertia > 0 ? Math.exp((-dt * 3) / tuning.spinInertia) : 0;
      this.toYaw += this.vYaw * dt; this.toPitch += this.vPitch * dt;
      this.vYaw *= decay; this.vPitch *= decay;
    }
    const c = THREE.MathUtils.clamp(this.toPitch, tuning.pitchMin, tuning.pitchMax);
    if (c !== this.toPitch) { this.toPitch = c; this.vPitch = 0; }
    const k = 1 - Math.exp(-dt * tuning.followSpeed);
    const dy = (this.toYaw - this.yaw) * k, dp = (this.toPitch - this.pitch) * k;
    this.yaw += dy; this.pitch += dp;
    target.rotation.set(this.pitch * D, this.yaw * D, 0, 'XYZ'); // 先繞車軸轉，再朝鏡頭傾
    const moved = this.moved || Math.abs(dy) + Math.abs(dp) > 1e-3;
    this.moved = false;
    return moved;
  }
}
