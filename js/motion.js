/* Interface motion. Windows grow out of the control that opened them and fold back into it.
   Purely visual: UI keeps the real state, so a window counts as closed before it finishes moving. */
const Motion = {
  ease:'cubic-bezier(0.2, 0.9, 0.25, 1)',
  origins:new Map(),
  clicked:null,
  still() { return matchMedia('(prefers-reduced-motion: reduce)').matches; },
  narrow() { return matchMedia('(max-width: 768px)').matches; },
  supported() { return typeof Element.prototype.animate === 'function'; },

  /* ---------- okna ---------- */
  // Where the window should come from, or null when the control is gone or off screen.
  originFrames(panel, source) {
    if (!source || !source.isConnected) return null;
    const from = source.getBoundingClientRect(), to = panel.getBoundingClientRect();
    if (!from.width || !to.width || from.bottom < 0 || from.top > innerHeight) return null;
    return {transformOrigin:'0 0', opacity:0.15,
      transform:`translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`};
  },
  away(overlay) {
    const panel = overlay.firstElementChild, source = this.origins.get(overlay);
    if (this.still()) return {opacity:0};
    if (this.narrow()) return {transform:'translateY(100%)'};
    return this.originFrames(panel, source) || {opacity:0, transform:'translateY(18px) scale(0.97)'};
  },
  settle(overlay) {
    overlay.classList.remove('closing');
    overlay.inert = false;
    for (const el of [overlay, overlay.firstElementChild, ...overlay.firstElementChild.children]) {
      for (const a of el.getAnimations()) if (a.id === 'window') a.cancel();
    }
  },
  play(el, frames, options) {
    const animation = el.animate(frames, {easing:this.ease, fill:'backwards', ...options});
    animation.id = 'window';
    return animation;
  },
  opened(overlay) {
    if (!this.supported()) return;
    this.settle(overlay);
    overlay.scrollTop = 0;
    const recent = this.clicked && performance.now() - this.clicked.time < 1000 ? this.clicked.el : null;
    this.origins.set(overlay, recent && !overlay.contains(recent) ? recent : null);
    const panel = overlay.firstElementChild, away = this.away(overlay), still = this.still();
    this.play(overlay, {opacity:[0, 1]}, {duration:still ? 120 : 220});
    if (still) return;
    const {transformOrigin = '50% 50%', ...start} = away;
    this.play(panel, [{...start, transformOrigin}, {opacity:1, transform:'none', transformOrigin}], {duration:420});
    [...panel.children].forEach((child, i) => this.play(child, [{opacity:0, transform:'translateY(14px)'}, {opacity:1, transform:'none'}], {duration:340, delay:120 + Math.min(i, 6) * 45}));
  },
  closed(overlay) {
    if (!this.supported()) return;
    this.settle(overlay);
    overlay.classList.add('closing'); // Keeps the already hidden window painted while it leaves.
    overlay.inert = true;
    const panel = overlay.firstElementChild, duration = this.still() ? 120 : 260;
    const {transformOrigin = '50% 50%', ...end} = this.away(overlay);
    if (!this.still()) {
      for (const child of panel.children) this.play(child, {opacity:[1, 0]}, {duration:110, fill:'forwards'});
      this.play(panel, [{opacity:1, transform:'none', transformOrigin}, {...end, transformOrigin}], {duration, fill:'forwards', easing:'cubic-bezier(0.5, 0, 0.3, 1)'});
    }
    this.play(overlay, {opacity:[1, 1, 0]}, {duration, fill:'forwards', easing:'linear'}).onfinish = () => this.settle(overlay);
  },

  /* ---------- zvýraznění, které přejíždí mezi položkami ---------- */
  glide(from, el, pseudoElement) {
    if (!from || !el || !this.supported() || this.still()) return;
    const to = el.getBoundingClientRect();
    if (!from.width || !to.width) return;
    el.animate([{transform:`translate(${from.left - to.left}px, ${from.top - to.top}px) scaleX(${from.width / to.width})`}, {transform:'none'}], {duration:380, easing:this.ease, pseudoElement});
  },
  grow(el, from, to) {
    if (el && from !== to && this.supported() && !this.still()) el.animate({width:[from + '%', to + '%']}, {duration:700, easing:this.ease});
  },

  /* ---------- hlavní tlačítka: v hlavičce, na mobilu dole ---------- */
  bindDock() {
    const dock = document.getElementById('dock'), header = document.querySelector('.header-actions'), narrow = matchMedia('(max-width: 768px)');
    const buttons = ['medicines-btn', 'loans-btn', 'add-vehicle-btn', 'clients-btn', 'garage-btn'].map(id => document.getElementById(id));
    const order = [...header.children];
    const place = () => {
      if (narrow.matches) dock.append(...buttons); else header.append(...order);
      dock.hidden = !narrow.matches;
    };
    narrow.addEventListener('change', place);
    place();
  },
  init() {
    document.addEventListener('click', event => {
      const el = event.target.closest?.('button, a, [role="button"]');
      if (el) this.clicked = {el, time:performance.now()};
    }, true);
    this.bindDock();
  }
};
