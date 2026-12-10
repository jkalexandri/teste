"use client";

// Tela "Sistema em atualização" (decisão #103, visual novo): caixa por cima da tela escurecida (paisagem 16:9 no computador).
// Fundo = o mesmo fundo animado do login (circuitos, orbes, partículas e feixes de luz). Tema claro = verde; tema escuro = azul
// (as cores vêm das classes .manut* em globals.css, que seguem o tema).
// O andamento (0 a 100) vem de fora (prop `progresso`): o atualizar.sh grava o ponto em que está e a tela só mostra esse valor.
// Sem valor (null), a tela não inventa porcentagem: mostra a barra em movimento e só a primeira etapa acesa.
import FundoCircuitos from "@/components/app/FundoCircuitos";

// Engrenagem com 10 dentes, calculada uma vez
const DENTES = 10;
const CAMINHO_ENGRENAGEM = Array.from({ length: DENTES }, (_, i) => {
  const a = (i * 2 * Math.PI) / DENTES;
  const p = (r: number, o: number) => `${(32 + r * Math.cos(a + o)).toFixed(1)} ${(32 + r * Math.sin(a + o)).toFixed(1)}`;
  return `${i ? "L" : "M"}${p(20, -0.2)}L${p(26, -0.13)}L${p(26, 0.13)}L${p(20, 0.2)}`;
}).join("") + "Z";

// Cada etapa tem o seu símbolo fixo; só a cor muda: acende quando o andamento chega no marco da etapa (0, 25, 50, 75 e 100 %)
const ETAPAS = [
  { nome: "Diagnóstico", marco: 0, icone: "check" },
  { nome: "Instalação", marco: 25, icone: "check" },
  { nome: "Atualização", marco: 50, icone: "giro" },
  { nome: "Finalização", marco: 75, icone: "pontos" },
  { nome: "Conclusão", marco: 100, icone: "cadeado" },
] as const;

function Icone({ tipo }: { tipo: (typeof ETAPAS)[number]["icone"] }) {
  const base = { viewBox: "0 0 40 40", fill: "none", stroke: "currentColor", strokeWidth: 2.4 } as const;
  if (tipo === "check") return <svg {...base}><circle cx="20" cy="20" r="14" /><circle cx="20" cy="20" r="18" strokeDasharray="1 4" strokeWidth="2" /><path d="M13 20.5l5 5 9-10" /></svg>;
  if (tipo === "giro") return <svg {...base} className="manut-giro"><path d="M8 20a12 12 0 0 1 20-9M32 20a12 12 0 0 1-20 9" /><path d="M26 6l3 5-6 1M14 34l-3-5 6-1" /></svg>;
  if (tipo === "pontos") return <svg viewBox="0 0 40 40" fill="currentColor">{[13, 20, 27].flatMap((x) => [13, 20, 27].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.6" />))}</svg>;
  return <svg {...base}><rect x="9" y="18" width="22" height="16" rx="3" /><path d="M13 18v-5a7 7 0 0 1 14 0v5" /><circle cx="20" cy="26" r="2" fill="currentColor" /></svg>;
}

export default function MaintenanceScreen({ progresso = null, dispensar }: { progresso?: number | null; dispensar?: { rotulo: string; acao: () => void } }) {
  const conhecido = typeof progresso === "number";
  const pct = conhecido ? Math.max(0, Math.min(100, Math.round(progresso))) : 0;
  return (
    <div className="manut fixed inset-0 z-[95] overflow-hidden" role="alertdialog" aria-modal="true" aria-label="Sistema em atualização" data-testid="tela-manutencao">
      <div className="manut-tela">
        <div className="manut-coluna">
          <FundoCircuitos />
          <div className="manut-conteudo">
          <h1 className="manut-titulo">Sistema em atualização</h1>
          <div className="manut-logo">
            <div className="manut-marca">
              <svg width="34" height="34" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <circle cx="20" cy="20" r="4" /><circle cx="20" cy="5" r="3" /><circle cx="20" cy="35" r="3" /><circle cx="5" cy="20" r="3" /><circle cx="35" cy="20" r="3" />
                <circle cx="9" cy="9" r="2.5" /><circle cx="31" cy="31" r="2.5" /><circle cx="31" cy="9" r="2.5" /><circle cx="9" cy="31" r="2.5" />
                <path d="M20 8v8M20 24v8M8 20h8M24 20h8M11 11l6 6M23 23l6 6M29 11l-6 6M17 23l-6 6" />
              </svg>
              <span>FILAPRO <b>LEADS</b></span>
            </div>
            <p className="manut-by">by Jackson Alexandrino</p>
          </div>
          <svg className="manut-engrenagem" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" aria-hidden>
            <path d={CAMINHO_ENGRENAGEM} />
            <g strokeWidth="1.8"><path d="M20 28h8l4-4h6" /><path d="M28 34h6l3 3" /><circle cx="40" cy="24" r="2.2" /><circle cx="38" cy="38" r="2.2" /><circle cx="19" cy="28" r="2" /></g>
            <circle cx="48" cy="48" r="11" fill="#04150F" strokeWidth="2.4" /><path d="M44 52v-5M48 52v-8M52 52v-4" strokeWidth="2.2" />
          </svg>
          <div className="manut-textos">
            <p className="manut-l1">Estamos instalando melhorias.</p>
            <p className="manut-l2">Leva poucos minutos e esta tela se atualiza sozinha quando terminar.</p>
            <p className="manut-l3">Você continuará exatamente de onde parou.</p>
          </div>
          <p className="manut-prog-titulo">{conhecido ? `Progresso de Atualização — ${pct}% concluído` : "Progresso de Atualização"}</p>
          <div className="manut-barra-area">
            <div className="manut-barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={conhecido ? pct : undefined}>
              <div className={`manut-fill ${conhecido ? "" : "manut-fill-livre"}`} style={conhecido ? { width: `${pct}%` } : undefined}>
                <span className="manut-led" />
              </div>
              {conhecido && <span className="manut-pct">{pct}%</span>}
            </div>
            <div className="manut-marcas"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
          </div>
          <div className="manut-etapas">
            {ETAPAS.map((e) => {
              const acesa = conhecido ? pct >= e.marco : e.marco === 0;
              return <div key={e.nome} className={`manut-etapa ${acesa ? "" : "manut-etapa-apagada"}`}><Icone tipo={e.icone} />{e.nome}</div>;
            })}
          </div>
          <div className="manut-status">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" /><path d="M12 11v5M12 8h.01" /></svg>
            <span>STATUS: ATIVO • Manutenção programada em progresso</span>
          </div>
          <p className="manut-rodape">Tempo estimado: ~2 minutos • Não feche esta página. Atualização segura e automática.</p>
          {dispensar && <button type="button" className="manut-dispensar" onClick={dispensar.acao}>{dispensar.rotulo}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
