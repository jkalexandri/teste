"use client";

// Pulso de cometa que corre pela borda do elemento onde for colocado (decisões #186 e #190): linha azul-ciano contínua (sem cortes) com disco e halo na ponta,
// ocupando 70% do percurso, sem parar. Padrão do feixe de referência do dono (decisão #191). O elemento pai precisa ser `position: relative`. Com "reduzir movimento" ligado, não desenha nada.
import { useEffect, useRef } from "react";

const CAUDA = 0.7;            // a cauda ocupa 70% do percurso
// Padrão do feixe aprovado pelo dono (print de referência): linha sólida #43bee1, ponta #4dd7fe com halo translúcido
// Margem do desenho: o canvas é maior que o elemento para o halo, o brilho e a espessura da linha não serem cortados na borda
const MARGEM = 16;
const COR_LINHA = "#43bee1", COR_PONTA = "#4dd7fe";
const LARGURA_LINHA = 3, RAIO_PONTA = 3.6, RAIO_HALO = 11;
/** Posição no contorno do retângulo arredondado, em sentido horário, saindo do topo logo após o canto esquerdo. */
function criarContorno(w: number, h: number, r: number) {
  const reta1 = w - 2 * r, reta2 = h - 2 * r, arco = (Math.PI * r) / 2;
  const trechos = [reta1, arco, reta2, arco, reta1, arco, reta2, arco];
  const total = trechos.reduce((a, b) => a + b, 0);
  const ponto = (sRaw: number) => {
    let s = ((sRaw % total) + total) % total;
    let i = 0;
    while (s > trechos[i]!) { s -= trechos[i]!; i++; }
    const a = s / r; // ângulo percorrido nos arcos
    switch (i) {
      case 0: return { x: r + s, y: 0 };
      case 1: return { x: w - r + r * Math.sin(a), y: r - r * Math.cos(a) };
      case 2: return { x: w, y: r + s };
      case 3: return { x: w - r + r * Math.cos(a), y: h - r + r * Math.sin(a) };
      case 4: return { x: w - r - s, y: h };
      case 5: return { x: r - r * Math.sin(a), y: h - r + r * Math.cos(a) };
      case 6: return { x: 0, y: h - r - s };
      default: return { x: r - r * Math.cos(a), y: r - r * Math.sin(a) };
    }
  };
  return { total, ponto };
}


export default function PulsoBorda({ raio = 9, voltaMs = 8000, testid }: { raio?: number; voltaMs?: number; testid?: string }) {
  const tela = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = tela.current, el = cv?.parentElement;
    if (!cv || !el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let w = 0, h = 0, contorno = criarContorno(1, 1, 1), quadro = 0;
    const medir = () => {
      const caixaPx = el.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // o traço fica sobre a linha da borda (meio pixel para dentro)
      w = Math.max(40, caixaPx.width - 1.5); h = Math.max(24, caixaPx.height - 1.5);
      const L = caixaPx.width + 2 * MARGEM, A = caixaPx.height + 2 * MARGEM;
      cv.width = Math.round(L * dpr); cv.height = Math.round(A * dpr);
      cv.style.width = `${L}px`; cv.style.height = `${A}px`;
      ctx.setTransform(dpr, 0, 0, dpr, (MARGEM + 0.75) * dpr, (MARGEM + 0.75) * dpr);
      contorno = criarContorno(w, h, Math.min(raio, h / 2 - 1));
    };
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    const desenhar = (agora: number) => {
      const cabeca = ((agora % voltaMs) / voltaMs) * contorno.total;
      const tamanhoCauda = contorno.total * CAUDA;
      ctx.clearRect(-MARGEM - 2, -MARGEM - 2, w + 2 * MARGEM + 6, h + 2 * MARGEM + 6);
      // Padrão aprovado (feixe do login): UMA linha contínua azul-ciano, de espessura igual e pontas redondas, sem cortes,
      // ocupando 70% do percurso; na ponta, um disco claro com um halo translúcido maior.
      ctx.beginPath();
      const passos = Math.max(24, Math.round(tamanhoCauda / 2));
      for (let k = 0; k <= passos; k++) {
        const p = contorno.ponto(cabeca - tamanhoCauda + (tamanhoCauda * k) / passos);
        if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.strokeStyle = COR_LINHA; ctx.lineWidth = LARGURA_LINHA;
      ctx.shadowColor = "rgba(77,215,254,.55)"; ctx.shadowBlur = 4;
      ctx.stroke();
      const p = contorno.ponto(cabeca);
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(77,215,254,.26)"; ctx.beginPath(); ctx.arc(p.x, p.y, RAIO_HALO, 0, Math.PI * 2); ctx.fill();
      ctx.shadowColor = "rgba(77,215,254,.8)"; ctx.shadowBlur = 5;
      ctx.fillStyle = COR_PONTA; ctx.beginPath(); ctx.arc(p.x, p.y, RAIO_PONTA, 0, Math.PI * 2); ctx.fill();
      quadro = requestAnimationFrame(desenhar);
    };
    quadro = requestAnimationFrame(desenhar);
    return () => { cancelAnimationFrame(quadro); obs.disconnect(); };
  }, [raio, voltaMs]);

  return <canvas ref={tela} aria-hidden className="absolute pointer-events-none" style={{ left: -MARGEM, top: -MARGEM }} data-testid={testid} />;
}
