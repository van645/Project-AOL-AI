"use client";
import { useEffect } from "react";

export default function ClickShot() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const add = (x: number, y: number, css: string, frames: Keyframe[], ms: number) => {
      const el = document.createElement("div");
      el.style.cssText = `position:fixed;left:${x}px;top:${y}px;pointer-events:none;z-index:100;${css}`;
      document.body.appendChild(el);
      el.animate(frames, { duration: ms, easing: "ease-out", fill: "forwards" }).onfinish = () => el.remove();
    };

    const shoot = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const { clientX: x, clientY: y } = e;
      const center = "translate(-50%,-50%)";

      // kilatan
      add(x, y, "width:28px;height:28px;border-radius:50%;background:radial-gradient(#fff,#39ff88 45%,transparent 70%)",
        [{ transform: `${center} scale(1.6)`, opacity: 1 }, { transform: `${center} scale(.2)`, opacity: 0 }], 180);

      // gelombang kejut
      add(x, y, "width:20px;height:20px;border-radius:50%;border:2px solid #39ff88",
        [{ transform: `${center} scale(.3)`, opacity: 1 }, { transform: `${center} scale(3)`, opacity: 0 }], 400);

      // percikan peluru ke 8 arah
      for (let n = 0; n < 8; n++) {
        const angle = `${center} rotate(${n * 45}deg)`;
        add(x, y, "width:12px;height:2px;background:#39ff88;box-shadow:0 0 6px #39ff88",
          [{ transform: `${angle} translateX(8px)`, opacity: 1 }, { transform: `${angle} translateX(42px)`, opacity: 0 }], 320);
      }
    };

    addEventListener("pointerdown", shoot);
    return () => removeEventListener("pointerdown", shoot);
  }, []);

  return null;
}
