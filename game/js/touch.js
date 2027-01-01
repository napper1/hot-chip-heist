const STICK_RADIUS = 60;
const DEAD_ZONE = 0.12;

// A stick that appears wherever the thumb lands, plus hold-down buttons that act as keys.
export class TouchControls {
  turn = 0;
  climb = 0;
  pointerId = null;

  constructor(view, stick, buttons, keys) {
    this.stick = stick;
    this.knob = stick.firstElementChild;
    view.addEventListener("pointerdown", (event) => this.grab(event));
    addEventListener("pointermove", (event) => this.drag(event));
    for (const type of ["pointerup", "pointercancel"]) {
      addEventListener(type, (event) => {
        if (event.pointerId === this.pointerId) this.release();
      });
    }
    for (const button of buttons) this.bindButton(button, keys);
    addEventListener("contextmenu", (event) => {
      if (document.body.classList.contains("touch")) event.preventDefault();
    });
  }

  bindButton(button, keys) {
    let holder = null;
    button.addEventListener("pointerdown", (event) => {
      holder = event.pointerId;
      keys.add(button.dataset.key);
    });
    for (const type of ["pointerup", "pointercancel"]) {
      addEventListener(type, (event) => {
        if (event.pointerId !== holder) return;
        holder = null;
        keys.delete(button.dataset.key);
      });
    }
  }

  grab(event) {
    if (event.pointerType === "mouse" || this.pointerId !== null) return;
    this.pointerId = event.pointerId;
    this.originX = event.clientX;
    this.originY = event.clientY;
    this.stick.style.left = `${event.clientX}px`;
    this.stick.style.top = `${event.clientY}px`;
    this.stick.hidden = false;
    this.drag(event);
  }

  drag(event) {
    if (event.pointerId !== this.pointerId) return;
    const x = (event.clientX - this.originX) / STICK_RADIUS;
    const y = (event.clientY - this.originY) / STICK_RADIUS;
    const length = Math.hypot(x, y);
    const reach = Math.min(length, 1);
    const strength = Math.max(0, (reach - DEAD_ZONE) / (1 - DEAD_ZONE));
    const scale = length ? 1 / length : 0;
    this.turn = x * scale * strength;
    this.climb = -y * scale * strength;
    this.knob.style.transform = `translate(${x * scale * reach * STICK_RADIUS}px, ${y * scale * reach * STICK_RADIUS}px)`;
  }

  release() {
    this.pointerId = null;
    this.turn = 0;
    this.climb = 0;
    this.stick.hidden = true;
  }
}
