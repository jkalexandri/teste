// "Por onde sai" (decisão #413): quadro do Super Admin com a saída de cada número (IP da VPS, da Plataforma ou do gestor),
// o IP real medido a cada 10 minutos e a lista número por número. Só leitura. Textos quebram linha (nunca estouram a tela).
import Link from "next/link";
import type { DadosSaida, NumeroSaida, ResumoSaida } from "@/lib/saida-ips";

const COR: Record<ResumoSaida["estado"], { ponto: string; fundo: string; texto: string; rotulo: string }> = {
  ok: { ponto: "#16a34a", fundo: "#e8f7ee", texto: "#18864b", rotulo: "Funcionando" },
  vps: { ponto: "#6b7280", fundo: "#eef0f3", texto: "#4b5563", rotulo: "Saída padrão" },
  atencao: { ponto: "#eab308", fundo: "#fdf3d8", texto: "#8a5a00", rotulo: "Atenção" },
  problema: { ponto: "#dc2626", fundo: "#ffeef0", texto: "#b42318", rotulo: "Problema" },
};
const SAIDA_COR = { plataforma: COR.ok, gestor: COR.ok, vps: COR.vps, aguardando: COR.atencao } as const;
const SAIDA_NOME = { plataforma: "Proxy da Plataforma", gestor: "Proxy do cliente", vps: "IP da VPS", aguardando: "Aguardando IP" } as const;

const hora = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null);
/** "há 3 dias", "há 8 min" */
function ha(iso: string | null) {
  if (!iso) return "—";
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  return min < 60 ? `${min} min` : min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;
}

const FRASE: Record<DadosSaida["fase"], string> = {
  PLATAFORMA: "Interruptor ligado: a Plataforma usa o IP dela e cada cliente usa o IP que o gestor deu a ele.",
  USUARIOS: "Interruptor ligado com todos os usuários no IP da Plataforma.",
  DESLIGADO: "Interruptor desligado: todos saem pelo IP da VPS.",
};

export default function PorOndeSai({ dados, resumido = false }: { dados: DadosSaida; resumido?: boolean }) {
  const { resumo, numeros } = dados;
  const ultima = resumo.map((r) => r.medidoEm).filter(Boolean).sort().pop() ?? null;
  return (
    <div className="card p-4 mt-3" data-testid="por-onde-sai">
      <h3 className="font-display font-bold text-[15px]">Por onde sai</h3>
      <p className="help [overflow-wrap:anywhere]">{FRASE[dados.fase]}{ultima ? ` IP medido às ${hora(ultima)}.` : ""}</p>
      <ul className="mt-1">
        {resumo.map((r) => {
          const c = COR[r.estado];
          return (
            <li key={r.chave} className="flex items-center gap-2.5 py-2.5 min-w-0" style={{ borderTop: "1px solid var(--border)" }} data-testid={`saida-${r.chave}`}>
              <span aria-hidden className="shrink-0 rounded-full" style={{ width: 10, height: 10, background: c.ponto }} />
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-bold [overflow-wrap:anywhere]">{r.titulo}</div>
                <div className="text-[12px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>
                  {r.detalhe}{r.ipReal ? ` • IP real ${r.ipReal}` : ""}
                </div>
                {r.aviso && <div className="text-[12px] font-bold [overflow-wrap:anywhere]" style={{ color: c.texto }}>{r.aviso}</div>}
              </div>
              <span className="hidden sm:inline-block shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-bold" style={{ background: c.fundo, color: c.texto }}>{c.rotulo}</span>
              <span className="shrink-0 text-[15px] font-extrabold tabular-nums" data-testid={`saida-${r.chave}-qtd`}>{r.numeros}</span>
            </li>
          );
        })}
      </ul>
      {resumido ? (
        <Link href="/ips" className="inline-block mt-2 text-[13px] font-bold underline">Ver número por número ›</Link>
      ) : (
        <details className="mt-2" data-testid="saida-numeros">
          <summary className="cursor-pointer text-[14px] font-bold py-1.5">Número por número ({numeros.length})</summary>
          {numeros.length === 0 ? <p className="help">Nenhum número conectado.</p> : (
            <>
              {/* PC: tabela limpa */}
              <div className="hidden md:block table-wrap">
                <table>
                  <thead><tr><th>Dono</th><th>Número</th><th>Sai por</th><th>Status</th><th>Conectado há</th></tr></thead>
                  <tbody>
                    {numeros.map((n) => <Linha key={n.id} n={n} />)}
                  </tbody>
                </table>
              </div>
              {/* Celular: um cartão leve por número */}
              <ul className="md:hidden">
                {numeros.map((n) => (
                  <li key={n.id} className="flex items-center gap-2 py-2.5 min-w-0" style={{ borderTop: "1px solid var(--border)" }}>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-bold [overflow-wrap:anywhere]">{n.dono}</div>
                      <div className="text-[12px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>{n.numero} • {n.status === "CONECTADO" ? ha(n.conectadoEm) : n.status.toLowerCase()}{n.trocando ? " • trocando de IP" : ""}</div>
                    </div>
                    <Etiqueta n={n} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </details>
      )}
    </div>
  );
}

function Etiqueta({ n }: { n: NumeroSaida }) {
  const c = SAIDA_COR[n.saida];
  return <span className="shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-bold max-w-[45%] [overflow-wrap:anywhere] text-center" style={{ background: c.fundo, color: c.texto }} title={SAIDA_NOME[n.saida]}>{n.saida === "vps" ? "VPS" : n.saida === "aguardando" ? "Aguardando" : "Proxy"}</span>;
}

function Linha({ n }: { n: NumeroSaida }) {
  const c = SAIDA_COR[n.saida];
  return (
    <tr data-testid="saida-linha">
      <td className="[overflow-wrap:anywhere]">{n.dono}</td>
      <td className="tabular-nums [overflow-wrap:anywhere]">{n.numero}</td>
      <td><span className="rounded-full px-2.5 py-0.5 text-[12px] font-bold [overflow-wrap:anywhere]" style={{ background: c.fundo, color: c.texto }}>{n.rotulo}</span>{n.trocando ? <span className="help"> trocando de IP</span> : null}</td>
      <td>{n.status === "CONECTADO" ? "Conectado" : n.status.charAt(0) + n.status.slice(1).toLowerCase()}</td>
      <td className="tabular-nums">{n.status === "CONECTADO" ? ha(n.conectadoEm) : "—"}</td>
    </tr>
  );
}
