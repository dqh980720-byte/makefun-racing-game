// Keyboard and mouse input, kept apart from the game so the world never
// reads the DOM directly. Buttons are hit-tested rectangles the renderer
// registers each frame; the main loop asks what was clicked.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouseX = 0;
    this.mouseY = 0;
    this.clicked = null;
    this.buttons = [];
    this.canvas = canvas;

    window.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault();
      if (!event.repeat) this.pressed.add(event.key.toLowerCase());
      this.keys.add(event.key.toLowerCase());
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.key.toLowerCase());
    });
    canvas.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = ((event.clientX - rect.left) / rect.width) * 1280;
      this.mouseY = ((event.clientY - rect.top) / rect.height) * 720;
    });
    canvas.addEventListener('mousedown', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = ((event.clientX - rect.left) / rect.width) * 1280;
      this.mouseY = ((event.clientY - rect.top) / rect.height) * 720;
      this.clicked = { x: this.mouseX, y: this.mouseY };
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  down(key) {
    return this.keys.has(key);
  }

  /** True once for the frame the key went down; main clears it each frame. */
  wasPressed(key) {
    return this.pressed.has(key);
  }

  endFrame() {
    this.pressed.clear();
    this.clicked = null;
    this.buttons = [];
  }

  /** Register a clickable rectangle for this frame; returns true on click. */
  button(id, x, y, w, h) {
    const hover = this.mouseX >= x && this.mouseX <= x + w && this.mouseY >= y && this.mouseY <= y + h;
    const hit = hover && this.clicked !== null;
    this.buttons.push({ id, x, y, w, h, hover });
    return hit;
  }

  isHover(id) {
    const found = this.buttons.find((b) => b.id === id);
    return found ? found.hover : false;
  }

  /** Driving input for the player car this frame. */
  driveInput() {
    const up = this.down('arrowup') || this.down('w');
    const downKey = this.down('arrowdown') || this.down('s');
    const left = this.down('arrowleft') || this.down('a');
    const right = this.down('arrowright') || this.down('d');
    return {
      throttle: up ? 1 : downKey ? -1 : 0,
      steer: (left ? -1 : 0) + (right ? 1 : 0),
      handbrake: this.down(' '),
      nitro: this.down('shift') || this.down('control') || this.down('x'),
    };
  }
}
