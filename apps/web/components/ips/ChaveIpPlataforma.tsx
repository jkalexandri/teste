"use client";

// Chave do IP da Plataforma (decisão #368): LED + IP:porta + 3 fases.
//   Verde    = Plataforma → o número da Plataforma (mensagens de serviço) usa o proxy; os usuários seguem os IPs do gestor
//   Amarelo  = Usuários   → todos os números dos usuários usam o proxy; a Plataforma usa o IP da VPS
//   Vermelho = Desligado  → ninguém usa o proxy
// Fica no Dashboard do Super Admin e na tela de IPs. A senha do proxy nunca chega aqui.
import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { definirFaseIpPlataforma } from "@/app/(app)/ips/actions";

export type FaseIp = "DESLIGADO" | "PLATAFORMA" | "USUARIOS";
export type IpPlataformaResumo = { endereco: string; porta: number; ativo: boolean; estado: "NAO_TESTADO" | "OK" | "FALHA"; quedaConfirmada: boolean };

const FASES: { id: FaseIp; nome: string; cor: string; texto: string; frase: string }[] = [
  { id: "PLATAFORMA", nome: "Plataforma", cor: "#16a34a", texto: "#ffffff", frase: "O número da Plataforma (mensagens de serviço) usa o proxy. Os usuários seguem os IPs do gestor." },
  { id: "USUARIOS", nome: "Usuários", cor: "#eab308", texto: "#3b2f00", frase: "Todos os números dos usuários usam o proxy, sem limite de vagas. O número da Plataforma usa o IP da VPS." },
  { id: "DESLIGADO", nome: "Desligado", cor: "#dc2626", texto: "#ffffff", frase: "Ninguém usa o proxy da Plataforma." },
];

export default function ChaveIpPlataforma({ modo, ip, intervaloMin = 3 }: { modo: FaseIp; ip: IpPlataformaResumo | null; intervaloMin?: number }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const atual = FASES.find((f) => f.id === modo) ?? FASES[2]!;
  const semIp = !ip;

  const escolher = (alvo: FaseIp) => {
    if (alvo === modo || pendente) return;
    // Mexer na fase "Usuários" troca o IP de todos os números dos usuários: pede confirmação
    if ((alvo === "USUARIOS" || modo === "USUARIOS") && !window.confirm(
      alvo === "USUARIOS"
        ? `Todos os números dos usuários vão passar a usar o IP da Plataforma, aos poucos (1 a cada ${intervaloMin} min). Confirmar?`
        : `Os números dos usuários vão deixar de usar o IP da Plataforma, aos poucos (1 a cada ${intervaloMin} min). Confirmar?`,
    )) return;
    iniciar(async () => {
      const r = await definirFaseIpPlataforma(alvo);
      toast(r.mensagem, r.ok ? "ok" : "erro");
      router.refresh();
    });
  };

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
        <div className="text-[13px] font-extrabold">IP da Plataforma • <span data-testid="fase-atual-ip-plataforma">{atual.nome}</span></div>
        {ip ? (
          <div className="text-[12px]" data-testid="ip-plataforma-endereco">
            <b>{ip.endereco}</b>:{ip.porta} {estado && <span className="font-extrabold" style={{ color: estado.c }} data-testid="estado-ip-plataforma">• {estado.t}</span>}
          </div>
        ) : (
          <div className="text-[12px] help" data-testid="ip-plataforma-vazio">Nenhum IP cadastrado. <Link href="/ips" className="underline">Cadastrar em IPs</Link></div>
        )}
      </div>
      <div className="inline-flex rounded-full overflow-hidden" style={{ border: "1px solid var(--border)" }} role="group" aria-label="Fase do IP da Plataforma">
        {FASES.map((f) => {
          const ativa = f.id === modo;
          const travada = semIp && f.id !== "DESLIGADO";
          return (
            <button key={f.id} type="button" aria-pressed={ativa} disabled={pendente || travada} data-testid={`fase-${f.id}`}
              title={travada ? "Cadastre o IP da Plataforma antes" : f.frase}
              onClick={() => escolher(f.id)}
              className="px-3.5 py-1.5 text-[12px] font-extrabold flex items-center gap-1.5"
              style={ativa ? { background: f.cor, color: f.texto, opacity: pendente ? 0.7 : 1 } : { color: "var(--muted)", opacity: travada ? 0.45 : 1 }}>
              <span aria-hidden className="inline-block rounded-full" style={{ width: 8, height: 8, background: f.cor }} />{f.nome}
            </button>
          );
        })}
      </div>
      <p className="help flex-1 min-w-[220px] !m-0" data-testid="frase-ip-plataforma">{atual.frase}</p>
    </div>
  );
}
