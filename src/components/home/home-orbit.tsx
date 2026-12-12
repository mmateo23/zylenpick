"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import { gsap } from "gsap";
import { useGSAP } from "@gsap/react";
import patterns from "@/components/design-system/patterns.module.css";
import styles from "./home-orbit.module.css";

gsap.registerPlugin(useGSAP);

const scenes = [
  { id: "commerce", label: "Saborea", title: "Con mucho", accent: "gusto local.", copy: "Platos y sabores de la ciudad.", action: "Descubrir qué probar", href: "/platos" },
  { id: "discover", label: "Explora", title: "A pie de", accent: "calle.", copy: "Historias y patrimonio en el mapa.", action: "Explorar los lugares", href: "/mapa?explora=1" },
  { id: "events", label: "Vívelo", title: "Nos vemos", accent: "fuera.", copy: "Encuentros y actividades de la agenda.", action: "Consultar la agenda", href: "/eventos" },
] as const;

type Props = {
  images: { commerce: string; discover: string; events: string };
  cityName: string;
  onNavigate: () => void;
  onSceneChange: (scene: "commerce" | "discover" | "events") => void;
};

/** A three-position wheel. The angle stays continuous across the last/first scene. */
export function HomeOrbit({ images, cityName, onNavigate, onSceneChange }: Props) {
  const root = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const orbit = useRef({ angle: 0 });
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(true);
  const active = ((step % 3) + 3) % 3;
  const scene = scenes[active];

  useEffect(() => onSceneChange(scene.id), [scene.id, onSceneChange]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: .35 });
    if (root.current) observer.observe(root.current);
    return () => { media.removeEventListener("change", update); observer.disconnect(); };
  }, []);

  useEffect(() => {
    if (paused || hovered || focused || reduced || !visible) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") setStep((value) => value + 1);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [paused, hovered, focused, reduced, visible]);

  const renderOrbit = useRef<() => void>(() => {});
  useEffect(() => {
    const host = stage.current;
    if (!host) return;
    const resize = new ResizeObserver(() => renderOrbit.current());
    resize.observe(host);
    return () => resize.disconnect();
  }, []);

  useGSAP(() => {
    const host = stage.current;
    if (!host) return;
    const figures = Array.from(host.querySelectorAll<HTMLElement>("[data-orbit-figure]"));
    const render = () => {
      const { width, height } = host.getBoundingClientRect();
      figures.forEach((figure, index) => {
        const angle = (index * 120 + orbit.current.angle - 90) * Math.PI / 180;
        const prominence = (1 - Math.sin(angle)) / 2;
        gsap.set(figure, {
          x: width * (.5 + Math.cos(angle) * .49),
          y: height * (.7 + Math.sin(angle) * .22),
          xPercent: -50,
          yPercent: -50,
          rotation: Math.cos(angle) * 18,
          scale: .36 + prominence * .64,
          zIndex: Math.round(prominence * 10),
        });
      });
    };
    renderOrbit.current = render;
    render();
    gsap.to(orbit.current, { angle: -step * 120, duration: reduced ? 0 : 1.25, ease: "power3.inOut", overwrite: true, onUpdate: render });
    if (!reduced) gsap.fromTo("[data-orbit-copy]", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: .55, delay: .12, overwrite: true, clearProps: "transform,opacity" });
  }, { scope: root, dependencies: [step, reduced] });

  function move(direction: number) {
    setPaused(true);
    setStep((value) => value + direction);
  }

  return <section
    ref={root}
    className={styles.hero}
    data-scene={scene.id}
    aria-label={`Descubre lo local en ${cityName}`}
    aria-roledescription="carrusel"
    onMouseEnter={() => setHovered(true)}
    onMouseLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)}
    onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    onKeyDown={(event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        move(event.key === "ArrowRight" ? 1 : -1);
      }
    }}
  >
    <div className={styles.heading}>
      <p className={styles.eyebrow}>La guía local de Pickyalo</p>
      <h1 key={scene.id} data-orbit-copy>{scene.title} <em>{scene.accent}</em></h1>
      <p className={styles.description}>Una selección de platos, tiendas, rincones y planes para descubrir tu ciudad.</p>
    </div>

    <div ref={stage} className={styles.stage}
      onPointerDown={(event) => { swiped.current = false; pointer.current = { x: event.clientX, y: event.clientY }; }}
      onPointerCancel={() => { pointer.current = null; }}
      onPointerUp={(event) => {
        const start = pointer.current;
        pointer.current = null;
        if (!start) return;
        const dx = event.clientX - start.x;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(event.clientY - start.y)) { swiped.current = true; move(dx < 0 ? 1 : -1); }
      }}
    >
      <span className={styles.orbitLine} aria-hidden="true" />
      {scenes.map((item, index) => <Link key={item.id} href={item.href} prefetch={false} className={styles.figure} data-orbit-figure data-position={index} data-active={active === index} tabIndex={active === index ? 0 : -1} aria-hidden={active !== index} aria-label={item.action} onClick={(event) => { if (swiped.current) event.preventDefault(); else onNavigate(); }}>
        <Image src={images[item.id]} alt="" fill sizes="(min-width: 75rem) 820px, (min-width: 48rem) 65vw, 96vw" priority={index === 0} draggable={false} />
      </Link>)}
    </div>

    <div className={styles.actionRow}>
      <Link className={patterns.primaryLink} href={scene.href} prefetch={false} onClick={onNavigate}>{scene.action}<ArrowRight size={18} aria-hidden="true" /></Link>
      <div className={styles.rotation}>
        <button type="button" className={patterns.iconButton} aria-label="Ambiente anterior" onClick={() => move(-1)}><ArrowLeft size={18} /></button>
        <button type="button" className={patterns.iconButton} aria-label="Ambiente siguiente" onClick={() => move(1)}><ArrowRight size={18} /></button>
        {!reduced && <button type="button" className={patterns.iconButton} onClick={() => setPaused((value) => !value)} aria-label={paused ? "Activar giro automático" : "Pausar giro automático"}>
          {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
        </button>}
      </div>
    </div>
    <span className="sr-only" aria-live={paused ? "polite" : "off"}>{scene.label}: {scene.copy}</span>
  </section>;
}

