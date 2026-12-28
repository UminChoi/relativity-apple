// 키보드와 마우스 입력. 이동키는 눌린 상태를 계속 추적하므로,
// 일시정지 중에 누르고 있던 키는 재개하는 즉시 적용된다.
import type { Input } from '../sim/types';

const LEFT = ['KeyA', 'ArrowLeft'];
const RIGHT = ['KeyD', 'ArrowRight'];
const UP = ['KeyW', 'ArrowUp'];
const DOWN = ['KeyS', 'ArrowDown'];
const DASH = ['ShiftLeft', 'ShiftRight'];
const GAME_KEYS = new Set([...LEFT, ...RIGHT, ...UP, ...DOWN, 'Space']);

export interface InputHandlers {
  onKey(code: string, e: KeyboardEvent): void;
  onDrag(dxPx: number, dyPx: number): void;
  onWheel(deltaY: number, xPx: number, yPx: number): void;
  onClick(xPx: number, yPx: number): void;
}

export class InputState {
  private down = new Set<string>();
  mouseX = -1;
  mouseY = -1;
  mouseInside = false;
  /** 대시 키가 눌렸고 아직 시뮬레이션에 전하지 않았다 */
  private dashPressed = false;
  private dragging = false;
  private dragMoved = 0;
  private lastX = 0;
  private lastY = 0;

  constructor(target: HTMLElement, h: InputHandlers) {
    window.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) h.onKey(e.code, e);
      if (!e.repeat && DASH.includes(e.code)) this.dashPressed = true;
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
    target.addEventListener('mousedown', (e) => {
      this.dragging = true;
      this.dragMoved = 0;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    window.addEventListener('mouseup', (e) => {
      if (this.dragging && this.dragMoved < 4) h.onClick(e.clientX, e.clientY);
      this.dragging = false;
    });
    window.addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.mouseInside = true;
      if (this.dragging) {
        const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
        this.dragMoved += Math.abs(dx) + Math.abs(dy);
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        h.onDrag(dx, dy);
      }
    });
    target.addEventListener('mouseleave', () => (this.mouseInside = false));
    target.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        h.onWheel(e.deltaY, e.clientX, e.clientY);
      },
      { passive: false },
    );
  }

  private any(codes: string[]) {
    return codes.some((c) => this.down.has(c));
  }

  /** 현재 이동 입력 (8방향) */
  dir(): Input {
    const dx = (this.any(RIGHT) ? 1 : 0) - (this.any(LEFT) ? 1 : 0);
    const dy = (this.any(DOWN) ? 1 : 0) - (this.any(UP) ? 1 : 0);
    return { dx, dy };
  }

  /** 다음 시뮬레이션 스텝에 줄 입력. 대시는 키를 누른 순간 한 번만 전한다(누르고 있어도 반복되지 않는다). */
  take(): Input {
    const i = this.dir();
    if (this.dashPressed) i.dash = true;
    this.dashPressed = false;
    return i;
  }

  /** 아직 전하지 않은 대시 입력을 버린다 (레벨을 새로 시작할 때) */
  clearDash() {
    this.dashPressed = false;
  }
}
