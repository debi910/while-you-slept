import * as T from 'three';

const YAW = 0.5, PITCH = 0.82; // turned enough to see two walls, not so far that "up" stops feeling like up

/** Renderer, camera and lights shared by every screen. */
export class Stage {
  readonly renderer: T.WebGLRenderer;
  readonly scene = new T.Scene();
  readonly camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
  readonly ambient = new T.HemisphereLight('#a8d4ca', '#3a2417', 1);
  readonly moon = new T.DirectionalLight('#b9d9ff', 1.3);
  readonly target = new T.Vector3();
  readonly aim = new T.Vector3();
  zoom = 6.4; aimZoom = 6.4;
  /** moves the picture sideways or up, in fractions of the screen, to leave space for text */
  shift = { x: 0, y: 0 }; aimShift = { x: 0, y: 0 };
  shake = 0;
  readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private slow = 0; private quality: number;
  private forward = new T.Vector3(Math.sin(YAW) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(YAW) * Math.cos(PITCH));

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.quality = Math.min(devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.quality);
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.moon.position.set(7, 14, 6);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(1536, 1536);
    Object.assign(this.moon.shadow.camera, { left: -8.5, right: 8.5, top: 8.5, bottom: -8.5, far: 40 });
    this.moon.shadow.bias = -0.0008; this.moon.shadow.radius = 4;
    this.scene.add(this.ambient, this.moon);
    this.scene.background = new T.Color('#10231f');
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() { this.renderer.setSize(innerWidth, innerHeight, false); }

  sky(colour: string) { (this.scene.background as T.Color).set(colour); }

  /** Half the visible height that makes a room fit this screen. */
  fitRoom() { return Math.max(6.25, 6.7 / (innerWidth / innerHeight)); }

  ray(px: number, py: number) {
    const r = new T.Raycaster();
    r.setFromCamera(new T.Vector2((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), this.camera);
    return r;
  }

  /** `real` is the true time since the last frame; long gaps mean the tab was hidden, not that it is slow. */
  render(dt: number, real = dt) {
    const k = 1 - Math.exp(-dt * 5);
    this.target.lerp(this.aim, k);
    this.zoom += (this.aimZoom - this.zoom) * k;
    this.shift.x += (this.aimShift.x - this.shift.x) * k;
    this.shift.y += (this.aimShift.y - this.shift.y) * k;
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const a = innerWidth / innerHeight, z = this.zoom, c = this.camera;
    c.left = -z * a * (1 + this.shift.x); c.right = z * a * (1 - this.shift.x);
    c.top = z * (1 + this.shift.y); c.bottom = -z * (1 - this.shift.y);
    c.updateProjectionMatrix();
    c.position.copy(this.forward).multiplyScalar(90).add(this.target);
    c.lookAt(this.target);
    if (this.shake && !this.calm) {
      c.position.x += (Math.random() - 0.5) * this.shake * 0.5; c.position.y += (Math.random() - 0.5) * this.shake * 0.5;
    }
    this.renderer.render(this.scene, c);
    // Drop resolution, then shadows, on machines that cannot keep up.
    if (document.visibilityState === 'visible' && real > 0.034 && real < 0.25) this.slow++; else this.slow = Math.max(0, this.slow - 1);
    if (this.slow > 45) {
      this.slow = 0;
      if (this.quality > 1) { this.quality = 1; this.renderer.setPixelRatio(1); this.resize(); }
      else if (this.moon.castShadow) this.moon.castShadow = false;
      else if (this.quality > 0.7) { this.quality = 0.7; this.renderer.setPixelRatio(0.7); this.resize(); }
    }
  }
}
