"use client";

// Interruptor do IP da Plataforma (decisões #368 e #412): LED + IP:porta + Verde/Vermelho + uma opção extra.
//   Verde    → a Plataforma usa o IP dela e cada usuário usa o IP que o gestor deu a ele
//   Vermelho → todos (Plataforma e usuários) usam o IP da VPS
//   Opção "Todos os usuários no IP da Plataforma" (só no Verde) → todos os usuários usam o proxy da Plataforma, sem limite de vagas
// Fica no Dashboard do Super Admin e na tela de IPs. A senha do proxy nunca chega aqui.
import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { definirFaseIpPlataforma } from "@/app/(app)/ips/actions";

export type FaseIp = "DESLIGADO" | "PLATAFORMA" | "USUARIOS";
export type IpPlataformaResumo = { endereco: string; porta: number; ativo: boolean; estado: "NAO_TESTADO" | "OK" | "FALHA"; quedaConfirmada: boolean };

// A cor do LED: Verde, Verde com "todos no IP da Plataforma" (amarelo) e Vermelho
const LED: Record<FaseIp, { nome: string; cor: string; frase: string }> = {
  PLATAFORMA: { nome: "Ligado", cor: "#16a34a", frase: "A Plataforma usa o IP dela e cada usuário usa o IP que o gestor deu a ele." },
  USUARIOS: { nome: "Ligado • todos no IP da Plataforma", cor: "#eab308", frase: "Todos os usuários usam o IP da Plataforma, sem limite de vagas." },
  DESLIGADO: { nome: "Desligado", cor: "#dc2626", frase: "Todos usam o IP da VPS." },
};

export default function ChaveIpPlataforma({ modo, ip, intervaloMin = 3 }: { modo: FaseIp; ip: IpPlataformaResumo | null; intervaloMin?: number }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const atual = LED[modo];
  const semIp = !ip;
  const ligado = modo !== "DESLIGADO";

  const aplicar = (alvo: FaseIp, aviso: string) => {
    if (alvo === modo || pendente) return;
    if (!window.confirm(aviso)) return;
    iniciar(async () => {
      const r = await definirFaseIpPlataforma(alvo);
      toast(r.mensagem, r.ok ? "ok" : "erro");
      router.refresh();
    });
  };
  const ligar = () => aplicar("PLATAFORMA", `A Plataforma passa a usar o IP dela e cada usuário o IP que o gestor deu a ele, aos poucos (1 a cada ${intervaloMin} min). Confirmar?`);
  const desligar = () => aplicar("DESLIGADO", `Todos (Plataforma e usuários) voltam para o IP da VPS, aos poucos (1 a cada ${intervaloMin} min). Confirmar?`);
  const todosNaPlataforma = () => aplicar(modo === "USUARIOS" ? "PLATAFORMA" : "USUARIOS", modo === "USUARIOS"
    ? `Os usuários deixam de usar o IP da Plataforma e voltam para o IP do gestor, aos poucos (1 a cada ${intervaloMin} min). Confirmar?`
    : `Todos os usuários passam a usar o IP da Plataforma, aos poucos (1 a cada ${intervaloMin} min). Confirmar?`);

  const estado = !ip ? null
    : !ip.ativo ? { t: "Desativado", c: "#51615a" }
    : ip.quedaConfirmada ? { t: "Caiu", c: "#b42318" }
    : ip.estado === "FALHA" ? { t: "Sem conexão", c: "#b42318" }
    : ip.estado === "OK" ? { t: "Conexão ok", c: "#087a44" }
    : { t: "Não testado", c: "#51615a" };

  return (
    <div className="card p-3 flex flex-wrap items-center gap-3" data-testid="chave-ip-plataforma" data-fase={modo}>
      <span aria-hidden className="inline-block rounded-full" data-testid="led-ip-plataforma" data-fase={modo}
        style={{ width: 18, height: 18, background: atual.cor, boxShadow: `0 0 10px ${atual.cor}` }} />
      <div className="min-w-[210px]">
        <div className="text-[13px] font-extrabold">IP da Plataforma • <span data-testid="fase-atual-ip-plataforma" className="[overflow-wrap:anywhere]">{atual.nome}</span></div>
        {ip ? (
          <div className="text-[12px]" data-testid="ip-plataforma-endereco">
            <b>{ip.endereco}</b>:{ip.porta} {estado && <span className="font-extrabold" style={{ color: estado.c }} data-testid="estado-ip-plataforma">• {estado.t}</span>}
          </div>
        ) : (
          <div className="text-[12px] help" data-testid="ip-plataforma-vazio">Nenhum IP cadastrado. <Link href="/ips" className="underline">Cadastrar em IPs</Link></div>
        )}
      </div>
      <div className="inline-flex rounded-full overflow-hidden" style={{ border: "1px solid var(--border)" }} role="group" aria-label="Interruptor do IP da Plataforma">
        <button type="button" aria-pressed={ligado} disabled={pendente || semIp} data-testid="fase-PLATAFORMA" title={semIp ? "Cadastre o IP da Plataforma antes" : LED.PLATAFORMA.frase}
          onClick={ligar} className="px-3.5 py-1.5 text-[12px] font-extrabold flex items-center gap-1.5"
          style={ligado ? { background: "#16a34a", color: "#fff", opacity: pendente ? 0.7 : 1 } : { color: "var(--muted)", opacity: semIp ? 0.45 : 1 }}>
          <span aria-hidden className="inline-block rounded-full" style={{ width: 8, height: 8, background: "#16a34a" }} />Ligado
        </button>
        <button type="button" aria-pressed={!ligado} disabled={pendente} data-testid="fase-DESLIGADO" title={LED.DESLIGADO.frase}
          onClick={desligar} className="px-3.5 py-1.5 text-[12px] font-extrabold flex items-center gap-1.5"
          style={!ligado ? { background: "#dc2626", color: "#fff", opacity: pendente ? 0.7 : 1 } : { color: "var(--muted)" }}>
          <span aria-hidden className="inline-block rounded-full" style={{ width: 8, height: 8, background: "#dc2626" }} />Desligado
        </button>
      </div>
      <label className={`flex items-center gap-2 text-[12.5px] font-bold min-w-0 ${ligado ? "" : "opacity-50"}`} title={ligado ? undefined : "Ligue o interruptor antes"}>
        <input type="checkbox" className="h-5 w-5 shrink-0" checked={modo === "USUARIOS"} disabled={pendente || !ligado} onChange={todosNaPlataforma} data-testid="fase-USUARIOS" />
        <span className="[overflow-wrap:anywhere]">Todos os usuários no IP da Plataforma</span>
      </label>
      <p className="help flex-1 min-w-[220px] !m-0" data-testid="frase-ip-plataforma">{atual.frase}</p>
    </div>
  );
}
