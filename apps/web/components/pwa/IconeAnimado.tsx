// Ícone do app com as luzes correndo nos circuitos a cada 4,2 s (decisão #86 — versão animada).
// Usado na tela de abertura do app e nas telas de carregamento.
import { TEMAS_ABERTURA, type TemaAbertura } from "@/lib/abertura-tema";

export default function IconeAnimado({ tamanho = 120, tema = TEMAS_ABERTURA.verde }: { tamanho?: number; tema?: TemaAbertura }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width={tamanho} height={tamanho} className="icone-animado" role="img" aria-label="FilaPro Leads">
      <defs>
        <linearGradient id="ia-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={tema.letraDe} /><stop offset="1" stopColor={tema.letraAte} /></linearGradient>
        <radialGradient id="ia-bg" cx=".3" cy=".25" r="1"><stop offset="0" stopColor={tema.icone1} /><stop offset="1" stopColor={tema.icone2} /></radialGradient>
        <filter id="ia-brilho" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      <rect width="512" height="512" rx="112" fill="url(#ia-bg)" />
      <g stroke={tema.trilha} strokeOpacity=".22" strokeWidth="5" fill="none">
        <path d="M0 140 H120 L170 90 H260" /><circle cx="270" cy="90" r="9" />
        <path d="M512 380 H400 L350 430 H260" /><circle cx="250" cy="430" r="9" />
        <path d="M40 512 V440 L80 400" /><path d="M470 0 V70 L430 110" />
      </g>
      <g filter="url(#ia-brilho)" fill="none" strokeWidth="7" strokeLinecap="round">
        <path className="ia-feixe" d="M0 140 H120 L170 90 H260" stroke={tema.luz1} />
        <path className="ia-feixe ia-b" d="M512 380 H400 L350 430 H260" stroke={tema.luz2} />
      </g>
      <circle className="ia-no" cx="270" cy="90" r="9" fill={tema.luz1} filter="url(#ia-brilho)" />
      <circle className="ia-no ia-b" cx="250" cy="430" r="9" fill={tema.luz2} filter="url(#ia-brilho)" />
      <text x="256" y="318" textAnchor="middle" fontFamily="Sora, Arial, sans-serif" fontWeight="800" fontSize="210" letterSpacing="-8" fill="url(#ia-g)">FP</text>
    </svg>
  );
}
