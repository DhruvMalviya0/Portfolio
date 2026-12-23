import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { gsap } from "gsap";
import { ScrollToPlugin } from "gsap/ScrollToPlugin";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { PLANETS, SECTIONS, SYSTEM_RADIUS, sectionIndexOf, type SectionKey } from "@/data/planets";
import { SectionContent } from "@/components/sections/SectionContent";
import { ProjectDetailProvider, useProjectDetail } from "@/components/projects/ProjectDetailContext";
import { DiscordIcon, GitHubIcon, LinkedInIcon } from "@/components/icons";
import { useScrollContainment } from "@/hooks/use-scroll-containment";
import {
  createMoons, createOrbitRing, createParticleSphere, createPlanetRing,
  createShootingStar, createStars, createWarp, setPixelRatio,
} from "@/scene/objects";
import { damp, goToSection, sectionHeight, smoothstep, snapToSections } from "@/scene/motion";
import { phoneView, watchStops, type Stop } from "@/scene/phone";
import { usePhoneLayout } from "@/hooks/use-phone-layout";
import { usePhonePage } from "@/hooks/use-phone-page";
import { OpenedPage, PlanetStops } from "@/components/phone/PhoneViews";

gsap.registerPlugin(ScrollToPlugin, ScrollTrigger);

/** Pointer events over these elements must not hover/click the planets behind them. */
const UI_LAYER_SELECTOR = ".section-overlay, .project-detail-root, .flow-card, .project-stop .project-card, .planet-open, .phone-page, .phone-dock";
const isOverUILayer = (target: EventTarget | null) =>
  target instanceof Element && target.closest(UI_LAYER_SELECTOR) !== null;

/** Hands the detail panel's opener to the Three.js click handler. */
function PlanetBridge({ openRef }: { openRef: { current: ((slug: string) => void) | null } }) {
  const { open } = useProjectDetail();
  useEffect(() => { openRef.current = open; }, [open, openRef]);
  return null;
}

/* ── Static fallback ── */
function StaticPortfolio() {
  const onDeepLink = useCallback(() => {
    // The 3D view may have started a scroll tween before WebGL failed; stop it.
    gsap.killTweensOf(window);
    document.getElementById("projects")?.scrollIntoView({ behavior: "smooth" });
  }, []);
  return (
    <ProjectDetailProvider onDeepLink={onDeepLink}>
    <div className="static-portfolio" style={{ fontFamily: "var(--font-body)", color: "#fff" }}>
      <section style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "2rem", background: "radial-gradient(ellipse at center, rgba(239,159,39,0.08) 0%, var(--bg) 70%)" }}>
        <h1 className="hero-name">Dhruv Malviya</h1>
        <p className="hero-subtitle">Full-Stack Developer · Graphics Engineer · CS Undergraduate</p>
        <div className="hero-links" style={{ display: "flex", gap: "1rem", flexWrap: "wrap", justifyContent: "center" }}>
          <a href="https://github.com/DhruvMalviya0" target="_blank" rel="noopener noreferrer" className="hero-link">GitHub</a>
          <a href="https://www.linkedin.com/in/dhruv-malviya-02a7b7322/" target="_blank" rel="noopener noreferrer" className="hero-link">LinkedIn</a>
          <a href="https://discord.com/users/884316563686166548" target="_blank" rel="noopener noreferrer" className="hero-link">Discord</a>
        </div>
      </section>
      {SECTIONS.map(p => (
        <section key={p.section} id={p.section} className={`static-section static-section--${p.section}`}>
          <SectionContent section={p.section} />
        </section>
      ))}
    </div>
    </ProjectDetailProvider>
  );
}

/** Finger is the main pointer. A touchscreen laptop with a mouse still counts as desktop. */
const isTouchScreen = () => window.matchMedia("(pointer: coarse)").matches;

/* ── Main component ── */
export default function SolarSystem() {
  const canvasRef    = useRef<HTMLDivElement>(null);
  const navWrapperRef = useRef<HTMLDivElement>(null);
  const isOverNavUIRef = useRef(false);
  const openProjectRef = useRef<((slug: string) => void) | null>(null);
  const cursorRef    = useRef<HTMLDivElement>(null);
  const cursorRingRef = useRef<HTMLDivElement>(null);
  const tooltipRef   = useRef<HTMLDivElement>(null);
  const overlayRef   = useRef<HTMLDivElement>(null);
  const overlayScrollRef = useRef<HTMLDivElement>(null);
  const [webglError, setWebglError] = useState(false);
  const [activeNavIndex, setActiveNavIndex] = useState(0);
  // Section shown in the overlay; only updated when it changes, never per frame.
  const [activeSection, setActiveSection] = useState<SectionKey | null>(null);
  const isTouch = isTouchScreen();
  const phone = usePhoneLayout();
  const sectionsRef = useRef<HTMLDivElement>(null);
  const phonePage = usePhonePage();
  const totalSections = SECTIONS.length + 1;

  useScrollContainment(overlayScrollRef);

  useEffect(() => {
    overlayScrollRef.current?.scrollTo({ top: 0 });
  }, [activeSection]);

  const scrollToProjects = useCallback(() => {
    const idx = sectionIndexOf("projects");
    // Phone sections have their own heights, so go to the element itself.
    if (phone) document.getElementById("projects")?.scrollIntoView({ behavior: "smooth" });
    else goToSection(idx);
    setActiveNavIndex(idx);
  }, [phone]);

  const navigateSection = (direction: number) => {
    const nextSection = Math.max(0, Math.min(totalSections - 1, activeNavIndex + direction));
    goToSection(nextSection);
    setActiveNavIndex(nextSection);
  };

  const isClickOnNavUI = (event: MouseEvent) => {
    const navWrapper = navWrapperRef.current;
    if (!navWrapper) return false;
    const rect = navWrapper.getBoundingClientRect();
    return (
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    );
  };

  useEffect(() => {
    if (!canvasRef.current) return;

    const isMobile = window.innerWidth < 768 || window.matchMedia("(pointer: coarse)").matches;
    const touchDevice = isTouchScreen();
    document.body.style.cursor = touchDevice ? "auto" : "none";
    // Phones don't try to fit the whole system: planets are drawn large and the
    // outer orbits run off the screen.
    const orbitScale = phone ? 0.55 : isMobile ? 0.6 : 1.0;
    const sizeScale = phone ? 1.15 : isMobile ? 0.7 : 1.0;
    // Phones draw far fewer particles, with slightly bigger dots to make up for it.
    const particleScale = phone ? 0.3 : isMobile ? 0.6 : 1.0;
    const starCount = phone ? 1200 : isMobile ? 3000 : 6000;
    const warpCount = phone ? 80 : isMobile ? 350 : 700;
    const dotSize = phone ? 2.4 : 2.0;
    const maxPixelRatio = phone ? 1.5 : 2;
    // Frame the whole system, however many projects it holds.
    const systemRadius = SYSTEM_RADIUS * orbitScale;
    // Read on every use, so rotating a phone or resizing a window reframes the view.
    const aspect = () => window.innerWidth / window.innerHeight;
    const heroView = () => {
      // Back off on narrower windows so the outer orbits stay in view.
      const fit = Math.min(Math.max(1.6 / aspect(), 1), 2);
      const pos = new THREE.Vector3(0, systemRadius * 0.82 * fit, systemRadius * 1.15 * fit);
      // Upright screens: the name sits at the top (see CSS), the system below it.
      const drop = aspect() <= 0.8 ? pos.length() * Math.tan(THREE.MathUtils.degToRad(30)) * 0.5 : 0;
      pos.y += drop;
      return { pos, target: new THREE.Vector3(0, drop, 0) };
    };

    const HALF_FOV = THREE.MathUtils.degToRad(30);
    /** Half-width of the view per unit of distance, capped for sideways screens. */
    const spread = () => Math.tan(HALF_FOV) * Math.min(aspect(), 0.8);
    const phoneHero = (yaw: number) => {
      const distance = Math.max((systemRadius * 0.55) / spread(), systemRadius * 0.9);
      // Below the name and links on an upright screen; to the side when sideways.
      return phoneView(new THREE.Vector3(), new THREE.Vector3(0, 0.82, 1.15), distance, yaw, aspect(), HALF_FOV, -0.72);
    };
    const startView = () => (phone ? phoneHero(0) : heroView());

    const ringParticleCount = Math.max(phone ? 160 : 320, Math.floor(800 * particleScale));

    const scenePlanets = PLANETS.map((planet) => ({
      ...planet,
      radius: planet.radius * orbitScale,
      size: planet.size * sizeScale,
    }));

    // Renderer
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, failIfMajorPerformanceCaveat: false }); }
    catch { setWebglError(true); return; }
    if (!renderer.getContext()) { setWebglError(true); renderer.dispose(); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
    setPixelRatio(renderer.getPixelRatio());
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x04050c);
    canvasRef.current.appendChild(renderer.domElement);
    const canvasEl = renderer.domElement;

    const scene = new THREE.Scene();
    const BASE_FOV = 60;
    const camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.1, 4000);
    // In the scene so that the warp streaks can ride on it.
    scene.add(camera);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    camera.position.copy(startView().pos);

    // Camera lerp state
    const camPos = startView().pos;
    const camTarget = startView().target;
    const prevCamPos = startView().pos;
    let warp = 0;

    // Sun (Group of two particle layers)
    const sun = createParticleSphere(Math.floor(9000 * particleScale), 22, 0xEF9F27, 2.4);
    const sunHalo = createParticleSphere(Math.floor(2500 * particleScale), 27, 0xFFC44D, 1.1);
    sunHalo.children.forEach(c => {
      ((c as THREE.Points).material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.12;
    });
    scene.add(sun); scene.add(sunHalo);

    // Stars
    const stars = createStars(starCount);
    scene.add(stars);

    // Planets & orbits
    const planetGroups: THREE.Group[] = [];
    const planetAngles = scenePlanets.map(() => Math.random() * Math.PI * 2);
    scenePlanets.forEach((p, pi) => {
      scene.add(createOrbitRing(p.radius));
      const grp = createParticleSphere(Math.floor((500 + p.size * 180) * particleScale), p.size, p.color, dotSize);
      grp.position.set(p.radius * Math.cos(planetAngles[pi]), 0, p.radius * Math.sin(planetAngles[pi]));
      scene.add(grp);
      planetGroups.push(grp);
    });
    // Featured projects get a ring; extra branches show up as moons.
    scenePlanets.forEach((p, pi) => {
      if (p.featured) {
        const ring = createPlanetRing(p.size * 1.5, p.size * 2.6, p.color, ringParticleCount);
        ring.rotation.x = Math.PI * 0.22;
        planetGroups[pi].add(ring);
      }
      if (p.branches > 1) planetGroups[pi].add(createMoons(p.size, p.color, Math.min(p.branches - 1, 8)));
    });

    // Phone: the sections that aren't projects get a planet of their own to fly to.
    const worlds = new Map<number, THREE.Group>();
    if (phone) {
      (["skills", "experience", "achievements", "contact"] as const).forEach((key, n) => {
        const index = sectionIndexOf(key);
        const world = createParticleSphere(Math.floor(3400 * particleScale), 16, SECTIONS[index - 1].color, dotSize);
        const angle = 0.9 + n * 1.7;
        world.position.set(Math.sin(angle) * systemRadius * 1.15, 60, Math.cos(angle) * systemRadius * 1.15);
        world.visible = false;
        scene.add(world);
        worlds.set(index, world);
      });
    }

    /** Dims a planet (ring and moons too) so it doesn't compete with the one in focus. */
    const setGlow = (object: THREE.Object3D, level: number) => object.traverse(child => {
      const material = (child as THREE.Points).material as THREE.ShaderMaterial | undefined;
      const opacity = material?.uniforms?.uOpacity;
      if (!material || !opacity) return;
      material.userData.opacity ??= opacity.value;
      opacity.value = material.userData.opacity * level;
    });
    const glow = new Map<THREE.Object3D, number>();
    const easeGlow = (object: THREE.Object3D, wanted: number, dt: number) => {
      const now = glow.get(object) ?? 1;
      if (Math.abs(wanted - now) < 0.004) return;
      const next = now + (wanted - now) * damp(5, dt);
      glow.set(object, next);
      setGlow(object, next);
    };

    // Warp streaks, on the camera
    const warpFx = createWarp(warpCount);
    camera.add(warpFx.mesh);

    // Meteors: rare, so they read as events rather than flicker
    const meteors = [0, 1].map(() => {
      const line = createShootingStar();
      scene.add(line);
      return { line, t: 0, duration: 0, from: new THREE.Vector3(), dir: new THREE.Vector3(), length: 0, speed: 0 };
    });
    let nextMeteor = 4;

    function spawnMeteor() {
      const d = meteors.find(m => m.t >= m.duration);
      if (!d) return;
      d.t = 0;
      d.duration = 0.9 + Math.random() * 0.6;
      d.length = 60 + Math.random() * 90;
      d.speed = 320 + Math.random() * 180;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      d.from.setFromSphericalCoords(900, phi, theta);
      d.dir.crossVectors(d.from, new THREE.Vector3(0, 1, 0)).normalize();
      if (Math.random() < 0.5) d.dir.negate();
    }

    // Interaction
    const mouse = new THREE.Vector2(-10, -10);
    let cursorX = window.innerWidth / 2, cursorY = window.innerHeight / 2;
    let cursorTargetX = cursorX, cursorTargetY = cursorY;
    let hoveredPlanet = -1;
    let isOverPlanet = false;

    const onMouseMove = (e: MouseEvent) => {
      if (isOverNavUIRef.current || isClickOnNavUI(e)) {
        mouse.x = -10;
        mouse.y = -10;
        if (tooltipRef.current) tooltipRef.current.style.opacity = "0";
        return;
      }
      cursorTargetX = e.clientX; cursorTargetY = e.clientY;
      if (isOverUILayer(e.target)) {
        // Section cards and the detail panel sit above the planets: keep the cursor, drop the hover.
        mouse.x = -10;
        mouse.y = -10;
        return;
      }
      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    if (!touchDevice) {
      window.addEventListener("mousemove", onMouseMove);
    }

    /** Index of the planet under a normalised screen point, or -1. */
    const pickPlanet = (point: THREE.Vector2) => {
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(point, camera);
      let found = -1, minDist = Infinity;
      planetGroups.forEach((grp, i) => {
        const dist = raycaster.ray.distanceToPoint(grp.position);
        if (dist < scenePlanets[i].size * 1.85 && dist < minDist) { minDist = dist; found = i; }
      });
      return found;
    };

    // Clicking or tapping a planet opens its project.
    const onClick = (e: MouseEvent) => {
      if (isOverNavUIRef.current || isClickOnNavUI(e) || isOverUILayer(e.target)) return;
      if (e.target instanceof Element && e.target.closest("a, button, [role=button]")) return;
      // On a phone, past the hero the other planets are only the backdrop.
      if (phone && currentDisplaySection !== 0) return;
      const index = pickPlanet(new THREE.Vector2(
        (e.clientX / window.innerWidth) * 2 - 1,
        -(e.clientY / window.innerHeight) * 2 + 1,
      ));
      if (index >= 0) openProjectRef.current?.(scenePlanets[index].slug);
    };
    window.addEventListener("click", onClick);

    // Dragging the mouse-less hover point lights up the planet under a finger.
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      mouse.x = (touch.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(touch.clientY / window.innerHeight) * 2 + 1;
    };
    const onTouchEnd = () => { mouse.set(-10, -10); };
    canvasEl.addEventListener("touchmove", onTouchMove, { passive: true });
    canvasEl.addEventListener("touchend", onTouchEnd, { passive: true });
    // Tablets move a section per swipe; the phone layout scrolls freely.
    if (touchDevice && !phone) document.documentElement.classList.add("touch-snap");
    document.documentElement.classList.toggle("phone", phone);
    const stopsWatch = phone && sectionsRef.current ? watchStops(sectionsRef.current) : null;
    let lastTravel = -1;
    let arrivedEl: HTMLElement | null = null;

    /** The desktop's depth and arrival, per card: those away lie back and dim. */
    const moveCards = (stops: Stop[], travel: number) => {
      if (Math.abs(travel - lastTravel) < 0.002 && arrivedEl?.isConnected) return;
      lastTravel = travel;
      stops.forEach((stop, i) => {
        const away = reduceMotion ? 0 : Math.min(Math.max(i - travel, -1), 1);
        stop.el.style.setProperty("--away", away.toFixed(3));
        stop.el.style.setProperty("--gone", Math.abs(away).toFixed(3));
      });
      const next = stops[Math.round(travel)]?.el ?? null;
      if (next !== arrivedEl) {
        arrivedEl?.classList.remove("is-arrived");
        next?.classList.add("is-arrived");
        arrivedEl = next;
      }
    };

    // Overlay content
    let lastShownSection = -1;
    let interactive = false;
    let arrived = false;
    if (overlayRef.current) overlayRef.current.inert = true;

    /**
     * Drives the section card from the scroll position: it grows out of the
     * distance as you arrive and sweeps past you as you leave.
     * `offset` is how far the view is from the section, -0.5 to 0.5.
     */
    const updateOverlay = (section: number, offset: number) => {
      const el = overlayRef.current;
      if (!el) return;
      if (section > 0 && section !== lastShownSection) {
        lastShownSection = section;
        setActiveSection(SECTIONS[section - 1].section);
      }
      const presence = section > 0 ? 1 - smoothstep(0.06, 0.42, Math.abs(offset)) : 0;
      const away = 1 - presence;
      el.style.opacity = String(presence);
      el.style.setProperty("--depth", String(reduceMotion ? 1 : 1 + away * (offset > 0 ? 0.45 : -0.45)));
      el.style.setProperty("--lift", `${reduceMotion ? 0 : away * (offset > 0 ? -90 : 90)}px`);
      if (presence > 0.45 !== arrived && (presence > 0.45 || presence < 0.05)) {
        arrived = presence > 0.45;
        el.classList.toggle("is-arrived", arrived);
      }
      if (presence > 0.6 !== interactive) {
        interactive = presence > 0.6;
        el.style.pointerEvents = interactive ? "auto" : "none";
        // Hidden content must not be reachable by Tab or screen readers.
        el.inert = !interactive;
      }
    };

    // ── Scroll-driven camera ──
    // Each section = 1 full viewport height. `progress` eases after the real
    // scroll position, so wheel steps become one continuous move.

    let scrollY = window.scrollY;
    let height = sectionHeight();
    let progress = scrollY / height;
    const swipeHint = document.querySelector<HTMLElement>(".swipe-hint");
    const onScroll = () => {
      scrollY = window.scrollY;
      if (swipeHint) swipeHint.style.opacity = scrollY > height * 0.2 ? "0" : "";
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    // Touch screens already move one section per swipe.
    const stopSnapping = touchDevice || phone ? () => {} : snapToSections(SECTIONS.length + 1, reduceMotion);

    const arrowsFadeTween = gsap.to(".arrows-wrapper", {
      opacity: 0,
      pointerEvents: "none",
      scrollTrigger: {
        trigger: "body",
        start: "top top",
        end: "10% top",
        scrub: true,
      },
    });

    const N = SECTIONS.length + 1; // total sections

    // Animation loop
    const clock = new THREE.Clock();
    let animId: number;
    let currentDisplaySection = 0;
    let held: string | undefined; // planet paused under a phone visitor's eyes

    let cursorAnimFrame: number | undefined;
    const animateCursor = () => {
      cursorX += (cursorTargetX - cursorX) * 0.14;
      cursorY += (cursorTargetY - cursorY) * 0.14;

      if (cursorRef.current) {
        cursorRef.current.style.left = cursorX + "px";
        cursorRef.current.style.top = cursorY + "px";
      }

      if (cursorRingRef.current) {
        const rx = cursorX + (cursorTargetX - cursorX) * 0.5;
        const ry = cursorY + (cursorTargetY - cursorY) * 0.5;
        cursorRingRef.current.style.left = rx + "px";
        cursorRingRef.current.style.top = ry + "px";
        cursorRingRef.current.style.transform = isOverPlanet
          ? "translate(-50%,-50%) scale(2.5)"
          : "translate(-50%,-50%) scale(1)";
      }

      cursorAnimFrame = requestAnimationFrame(animateCursor);
    };

    if (!touchDevice) {
      animateCursor();
    }

    const animate = () => {
      animId = requestAnimationFrame(animate);
      // Capped, so returning to a background tab doesn't make everything jump.
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      const frames = dt * 60;

      const s = 1 + Math.sin(t * 0.6) * 0.008;
      sun.scale.setScalar(s); sunHalo.scale.setScalar(s);
      sun.rotation.y += 0.0009 * frames; sunHalo.rotation.y -= 0.0005 * frames;

      // Planets orbit and spin, faster on phones where only a few are in view
      const pace = phone && !reduceMotion ? 3 : 1;
      scenePlanets.forEach((p, i) => {
        // The one being read holds still, so it stays where the finger expects it.
        if (p.slug !== held) planetAngles[i] += p.speed * frames * pace;
        planetGroups[i].position.x = p.radius * Math.cos(planetAngles[i]);
        planetGroups[i].position.z = p.radius * Math.sin(planetAngles[i]);
        planetGroups[i].rotation.y += 0.0012 * frames;
      });

      // ── Scroll-driven camera interpolation ──
      progress += (scrollY / height - progress) * damp(reduceMotion ? 30 : 8, dt);
      const sectionIdx = Math.min(Math.max(Math.floor(progress), 0), N - 1);
      const frac = Math.min(Math.max(progress - sectionIdx, 0), 1); // 0→1 within section
      const easedFrac = smoothstep(0, 1, frac);
      const nearest = Math.min(Math.max(Math.round(progress), 0), N - 1);
      const offset = progress - nearest;

      // The featured project's planet swells toward you as its section arrives.
      const flight = stopsWatch?.at(scrollY);
      const stopAt = flight ? flight.stops[Math.round(flight.position)] : undefined;
      const focus = flight ? stopAt?.planet : SECTIONS[nearest - 1]?.projectSlug;
      const focusAmount = flight ? 0.35 : 1 - smoothstep(0.05, 0.5, Math.abs(offset));
      if (flight) moveCards(flight.stops, flight.travel);
      scenePlanets.forEach((p, i) => {
        const swell = p.slug === focus ? 0.35 * focusAmount : 0;
        const grp = planetGroups[i];
        grp.scale.setScalar(grp.scale.x + (1 + swell - grp.scale.x) * damp(6, dt));
      });

      if (flight && stopAt) {
        held = focus;
        const section = stopAt.section;
        // The hero and the project list show the whole system at full strength.
        const whole = section === 0 || (section === sectionIndexOf("projects") && !focus);
        scenePlanets.forEach((p, i) => easeGlow(planetGroups[i], whole || p.slug === focus ? 1 : 0.16, dt));
        const sunLevel = whole || section === sectionIndexOf("about") ? 1 : 0.3;
        easeGlow(sun, sunLevel, dt);
        easeGlow(sunHalo, sunLevel, dt);
        const near = [flight.stops[Math.floor(flight.position)], flight.stops[Math.ceil(flight.position)]];
        worlds.forEach((world, index) => {
          world.visible = near.some(stop => stop?.section === index && !stop.planet);
          world.rotation.y += 0.0012 * frames;
        });
      }

      // Determine which two camera positions to interpolate between
      // Current section → next section
      const fromIdx = sectionIdx;
      const toIdx   = Math.min(sectionIdx + 1, N - 1);

      // Build camera position for current and next
      const getSection = (idx: number) => {
        if (idx === 0) return heroView();
        const def = SECTIONS[idx - 1];
        // Featured sections fly to their project's planet.
        const planet = scenePlanets.findIndex(p => p.slug === def.projectSlug);
        if (planet >= 0) {
          const { size } = scenePlanets[planet];
          const at = planetGroups[planet].position;
          // These match the CSS breakpoints: the planet sits beside the card on
          // wide screens and above it on phones.
          const phone = window.innerWidth <= 600;
          const distance = (size * 8 + 60) * (phone ? 1.2 : 1);
          const half = distance * Math.tan(THREE.MathUtils.degToRad(BASE_FOV / 2));
          const panX = window.innerWidth >= 1100 ? half * aspect() * 0.52 : 0;
          const panY = phone ? half * 0.64 : 0;
          const rise = size * 3 + 20;
          return {
            pos: new THREE.Vector3(at.x - panX, at.y + rise - panY, at.z + distance),
            target: new THREE.Vector3(at.x - panX, at.y - panY, at.z),
          };
        }
        // About looks at the sun; the target sits left of it so the text stays clear.
        if (def.section === "about") {
          return { pos: new THREE.Vector3(0, 250, 190), target: new THREE.Vector3(window.innerWidth < 900 ? 0 : -90, 0, 0) };
        }
        // Projects looks down on the whole system.
        if (def.section === "projects") {
          return { pos: new THREE.Vector3(0, systemRadius * 1.5, systemRadius * 0.45), target: new THREE.Vector3(0, 0, 0) };
        }
        // Everything else gets its own vantage point around the system.
        const angle = idx * 1.15;
        return {
          pos: new THREE.Vector3(
            Math.sin(angle) * systemRadius * 0.75,
            systemRadius * (idx % 2 ? 0.22 : 0.4),
            Math.cos(angle) * systemRadius * 0.75,
          ),
          target: new THREE.Vector3(0, 0, 0),
        };
      };

      const getStop = (stop: Stop) => {
        // Turning slowly as the page moves keeps the view alive.
        const turn = reduceMotion ? 0 : (scrollY - stop.anchor) / window.innerHeight;
        if (stop.section === 0) return phoneHero(reduceMotion ? 0 : t * 0.05 + turn * 0.3);
        // Above the caption on an upright screen, left of it on a sideways one.
        const raise = aspect() > 1 ? 0.48 : 0.2;
        const view = (at: THREE.Vector3, direction: THREE.Vector3, distance: number) =>
          phoneView(at, direction, distance, turn * 0.3, aspect(), HALF_FOV, raise);
        const planet = scenePlanets.findIndex(p => p.slug === stop.planet);
        if (planet >= 0) {
          const { size } = scenePlanets[planet];
          // Room for the ring, which is far wider than the planet itself.
          return view(planetGroups[planet].position, new THREE.Vector3(0, 0.6, 1), size / (0.46 * spread()));
        }
        const origin = new THREE.Vector3();
        const world = worlds.get(stop.section);
        if (world) {
          // Seen from outside, with the whole system behind it.
          const outward = world.position.clone().setY(0).normalize().setY(0.3);
          return phoneView(world.position, outward, 16 / (0.6 * spread()), turn * 0.3, aspect(), HALF_FOV, raise);
        }
        if (stop.section === sectionIndexOf("about")) {
          return view(origin, new THREE.Vector3(0, 0.9, 1), 27 / (0.62 * spread()));
        }
        return view(origin, new THREE.Vector3(0, 1, 0.7), systemRadius / (0.9 * spread()));
      };

      let from, to, blend = easedFrac;
      if (flight?.stops.length) {
        const at = Math.floor(flight.position);
        from = getStop(flight.stops[at]);
        to = getStop(flight.stops[Math.min(at + 1, flight.stops.length - 1)]);
        blend = smoothstep(0, 1, flight.position - at);
      } else {
        from = getSection(fromIdx);
        to = getSection(toIdx);
      }
      const desiredPos = from.pos.clone().lerp(to.pos, blend);
      const desiredTarget = from.target.clone().lerp(to.target, blend);

      // Smooth follow
      camPos.lerp(desiredPos, damp(5, dt));
      camTarget.lerp(desiredTarget, damp(6, dt));
      camera.position.copy(camPos);
      camera.lookAt(camTarget);

      // ── Warp ──
      // Follows how fast the camera is really moving: builds quickly, eases out.
      const camSpeed = camPos.distanceTo(prevCamPos) / Math.max(dt, 0.001);
      prevCamPos.copy(camPos);
      // Each swipe on a phone is a short hop, so warp starts sooner there.
      const wanted = reduceMotion ? 0 : phone ? smoothstep(60, 520, camSpeed) : smoothstep(70, 650, camSpeed);
      warp += (wanted - warp) * damp(wanted > warp ? 6 : 3.5, dt);
      warpFx.update(warp, dt);
      const fov = BASE_FOV + 18 * warp;
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }

      // Stars stay centred on the camera, with a slight drift toward the mouse.
      const look = mouse.x > -2;
      stars.position.x += (camera.position.x + (look ? mouse.x * 14 : 0) - stars.position.x) * damp(look ? 3 : 30, dt);
      stars.position.y += (camera.position.y + (look ? mouse.y * 9 : 0) - stars.position.y) * damp(look ? 3 : 30, dt);
      stars.position.z = camera.position.z;

      // ── Meteors ──
      nextMeteor -= dt;
      if (nextMeteor <= 0 && !reduceMotion) {
        spawnMeteor();
        nextMeteor = 7 + Math.random() * 8;
      }
      meteors.forEach(d => {
        if (d.t >= d.duration) return;
        d.t += dt;
        const prog = Math.min(d.t / d.duration, 1);
        const fade = Math.sin(Math.PI * prog);
        (d.line.material as THREE.LineBasicMaterial).opacity = fade * 0.7;
        const head = d.from.clone().addScaledVector(d.dir, prog * d.speed);
        const tail = head.clone().addScaledVector(d.dir, -d.length * fade);
        const attr = d.line.geometry.getAttribute("position") as THREE.BufferAttribute;
        tail.toArray(attr.array, 0);
        head.toArray(attr.array, 3);
        attr.needsUpdate = true;
      });

      // ── Nav dots & overlay ──
      const shown = flight ? stopAt?.section ?? 0 : nearest;
      if (shown !== currentDisplaySection) {
        currentDisplaySection = shown;
        setActiveNavIndex(shown);
      }
      if (!phone) updateOverlay(nearest, offset);

      // ── Planet hover raycasting (using group world positions) ──
      // No hover label on phones; tapping a planet opens it.
      const found = phone ? -1 : pickPlanet(mouse);
      if (found !== hoveredPlanet) {
        if (hoveredPlanet >= 0) {
          // Reset surface layer material
          const surfMat = (planetGroups[hoveredPlanet].children[0] as THREE.Points).material as THREE.ShaderMaterial;
          gsap.to(surfMat.uniforms.uSize, { value: dotSize, duration: 0.3 });
          gsap.to(surfMat.uniforms.uOpacity, { value: 0.95, duration: 0.3 });
        }
        hoveredPlanet = found; isOverPlanet = found >= 0;
        if (found >= 0) {
          const surfMat = (planetGroups[found].children[0] as THREE.Points).material as THREE.ShaderMaterial;
          gsap.to(surfMat.uniforms.uSize, { value: 3.4, duration: 0.3 });
          gsap.to(surfMat.uniforms.uOpacity, { value: 1.0, duration: 0.3 });
          if (tooltipRef.current) { tooltipRef.current.textContent = scenePlanets[found].label; tooltipRef.current.style.opacity = "1"; }
        } else {
          if (tooltipRef.current) tooltipRef.current.style.opacity = "0";
        }
      }
      if (tooltipRef.current && found >= 0) {
        tooltipRef.current.style.left = (cursorTargetX + 20) + "px";
        tooltipRef.current.style.top  = (cursorTargetY - 12) + "px";
      }

      renderer.render(scene, camera);
    };

    animate();

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, maxPixelRatio));
      setPixelRatio(renderer.getPixelRatio());
      renderer.setSize(window.innerWidth, window.innerHeight);
      // After a rotation the sections have a new height: stay on the same one.
      const next = sectionHeight();
      if (phone) { height = next; return; }
      if (next !== height) {
        // `scrollY` is still the value from before the resize; the browser may
        // already have re-snapped window.scrollY against the new height.
        const at = Math.round(scrollY / height);
        height = next;
        window.scrollTo(0, at * height);
      }
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(animId);
      if (cursorAnimFrame !== undefined) cancelAnimationFrame(cursorAnimFrame);
      document.body.style.cursor = "auto";
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("click", onClick);
      canvasEl.removeEventListener("touchmove", onTouchMove);
      canvasEl.removeEventListener("touchend", onTouchEnd);
      document.documentElement.classList.remove("touch-snap", "phone");
      stopsWatch?.dispose();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      stopSnapping();
      arrowsFadeTween.scrollTrigger?.kill();
      arrowsFadeTween.kill();
      scene.traverse(object => {
        const { geometry, material } = object as THREE.Mesh;
        geometry?.dispose();
        (Array.isArray(material) ? material : [material]).forEach(m => m?.dispose());
      });
      renderer.dispose();
      if (canvasRef.current && renderer.domElement.parentNode === canvasRef.current) {
        canvasRef.current.removeChild(renderer.domElement);
      }
    };
  }, [phone]);

  if (webglError) return <div style={{ background: "var(--bg)", minHeight: "100vh" }}><StaticPortfolio /></div>;

  return (
    <ProjectDetailProvider onDeepLink={scrollToProjects} backCloses={phone}>
    <PlanetBridge openRef={openProjectRef} />
    <div style={{ position: "relative", width: "100%", background: "var(--bg)", fontFamily: "var(--font-body)" }}>
      <div ref={canvasRef} style={{ position: "fixed", inset: 0, zIndex: 0 }} />

      {/* Scroll sections */}
      <div ref={sectionsRef} className="sections-flow" style={{ position: "relative", zIndex: 1 }}>
        <div id="hero" className="scroll-section" data-stop data-section={0}>
          <h1 className="hero-name">
            Dhruv Malviya
          </h1>
          <p className="hero-subtitle">
            Full-Stack Developer · Graphics Engineer · CS Undergraduate
          </p>
          <div className="hero-links" style={{ display: "flex", gap: "1rem", pointerEvents: "auto" }}>
            <a href="https://github.com/DhruvMalviya0" target="_blank" rel="noopener noreferrer" className="hero-link">
              <GitHubIcon />
              GitHub
            </a>
            <a href="https://www.linkedin.com/in/dhruv-malviya-02a7b7322/" target="_blank" rel="noopener noreferrer" className="hero-link">
              <LinkedInIcon />
              LinkedIn
            </a>
            <a href="https://discord.com/users/884316563686166548" target="_blank" rel="noopener noreferrer" className="hero-link">
              <DiscordIcon />
              Discord
            </a>
          </div>
          <p className="hero-caption">
            Each planet is a project, sized by its commits. Moons are branches.
          </p>
        </div>
        {phone
          ? <PlanetStops onOpenPage={phonePage.open} />
          : SECTIONS.map(p => <div key={p.section} id={p.section} className="scroll-section" />)}
      </div>

      {phone && (
        <nav className="phone-dock" aria-label="Jump to">
          <button type="button" aria-current={activeNavIndex === 0} onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>Home</button>
          <button type="button" aria-current={activeNavIndex === sectionIndexOf("projects")} onClick={() => phonePage.open("all-projects")}>Projects</button>
          {(["achievements", "contact"] as const).map(key => (
            <button key={key} type="button" aria-current={activeNavIndex === sectionIndexOf(key)} onClick={() => document.getElementById(key)?.scrollIntoView({ behavior: "smooth" })}>
              {key === "achievements" ? "Awards" : "Contact"}
            </button>
          ))}
        </nav>
      )}
      {phone && phonePage.page && <OpenedPage page={phonePage.page} onBack={phonePage.close} />}

      <div className="arrows-wrapper">
        <div className="hero-scroll-arrows"></div>
      </div>

      <div className="swipe-hint">Swipe to explore</div>

      {/* Transparent overlay — no background or blur; content is rendered by React */}
      <div
        ref={overlayRef}
        className={`section-overlay section-overlay--${activeSection ?? "none"}`}
      >
        <div id="overlay-content" ref={overlayScrollRef} className="overlay-scroll scroll-contain">
          {/* Keyed so the two featured sections don't reuse each other's DOM. */}
          {!phone && activeSection && <SectionContent key={activeSection} section={activeSection} contained />}
        </div>
      </div>

      {/* Nav dots */}
      <div
        ref={navWrapperRef}
        className="nav-wrapper"
        onMouseEnter={() => { isOverNavUIRef.current = true; }}
        onMouseLeave={() => { isOverNavUIRef.current = false; }}
      >
        <div
          className={`nav-arrow-up ${activeNavIndex === 0 ? "hidden" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            navigateSection(-1);
          }}
          role="button"
          aria-label="Previous section"
          tabIndex={activeNavIndex === 0 ? -1 : 0}
        >
          <div className="arrow-container arrow-up">
            <div className="arrow-head"></div>
            <div className="arrow-shaft"></div>
          </div>
        </div>

        <nav className="nav-dots-container">
          {["hero", ...SECTIONS.map(p => p.section)].map((s, i) => (
            <button
              key={s}
              title={i === 0 ? "Home" : SECTIONS[i - 1].name}
              className={`nav-dot ${activeNavIndex === i ? "is-active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                goToSection(i);
                setActiveNavIndex(i);
              }}
              aria-label={i === 0 ? "Home" : SECTIONS[i - 1].name}
            />
          ))}
        </nav>

        <div
          className={`nav-arrow-down ${activeNavIndex === totalSections - 1 ? "hidden" : ""}`}
          onClick={(e) => {
            e.stopPropagation();
            navigateSection(1);
          }}
          role="button"
          aria-label="Next section"
          tabIndex={activeNavIndex === totalSections - 1 ? -1 : 0}
        >
          <div className="arrow-container arrow-down">
            <div className="arrow-shaft"></div>
            <div className="arrow-head"></div>
          </div>
        </div>
      </div>

      {/* Tooltip */}
      <div ref={tooltipRef} style={{ position: "fixed", zIndex: 30, opacity: 0, pointerEvents: "none", background: "var(--surface)", border: "1px solid var(--edge)", borderRadius: "7px", padding: "5px 12px", color: "var(--text)", fontSize: "0.875rem", fontWeight: 600, transition: "opacity 0.2s", whiteSpace: "nowrap" }} />

      {/* Cursor */}
      {!isTouch && (
        <>
          <div ref={cursorRef} className="custom-cursor cursor-dot" style={{ position: "fixed", width: "6px", height: "6px", borderRadius: "50%", background: "#fff", pointerEvents: "none", zIndex: 9999, transform: "translate(-50%,-50%)" }} />
          <div ref={cursorRingRef} className="custom-cursor cursor-glow" style={{ position: "fixed", width: "28px", height: "28px", borderRadius: "50%", border: "1px solid rgba(255,255,255,0.4)", pointerEvents: "none", zIndex: 9998, transform: "translate(-50%,-50%)", transition: "transform 0.25s ease" }} />
        </>
      )}
    </div>
    </ProjectDetailProvider>
  );
}
