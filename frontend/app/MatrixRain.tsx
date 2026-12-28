"use client";
import { useEffect, useRef } from "react";

export default function MatrixRain() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const SIZE = 16;
    const CHARS = "01ABCDEF<>[]{}#$%&*";
    let drops: number[] = [];
    const resize = () => {
      canvas.width = innerWidth;
      canvas.height = innerHeight;
      drops = Array.from({ length: Math.ceil(innerWidth / SIZE) }, () => Math.random() * -50);
    };
    resize();
    addEventListener("resize", resize);

    const timer = setInterval(() => {
      // hapus sebagian frame lama supaya terbentuk jejak
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#39ff88";
      ctx.font = `${SIZE}px monospace`;
      drops.forEach((y, x) => {
        ctx.fillText(CHARS[Math.floor(Math.random() * CHARS.length)], x * SIZE, y * SIZE);
        drops[x] = y * SIZE > canvas.height && Math.random() > 0.975 ? 0 : y + 1;
      });
    }, 60);

    return () => {
      clearInterval(timer);
      removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{ position: "fixed", inset: 0, zIndex: -1, opacity: 0.22, pointerEvents: "none" }}
    />
  );
}
