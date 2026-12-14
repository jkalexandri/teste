"use client";

// Aparência (decisão #395): cartões de cor. Ao tocar, a plataforma muda na hora e a escolha fica salva.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { LOGIN_VARIACOES, PALETAS, paletaEfetiva, type VariacaoLogin } from "@/lib/paletas";
import { salvarLoginVariacao, salvarMinhaPaleta, salvarPaletaPadrao } from "./actions";

// Fundo da miniatura de cada modelo de login
const MINIATURAS: Record<VariacaoLogin, string> = {
  verde: "linear-gradient(120deg,#04120a,#0b5d3b 45%,#25d366 75%,#2dd4ff)",
  azul: "linear-gradient(120deg,#040a14,#0b3a6b 45%,#2d8cff 75%,#7fe7ff)",
  "fila-verde": "linear-gradient(90deg,#ffffff 0 45%,#ddf4e6 45% 100%)",
  "fila-escura": "linear-gradient(90deg,#10193a 0 45%,#0a1124 45% 100%)",
};

// Troca a cor na tela inteira, na hora (o servidor já grava a escolha)
const aplicar = (id: string) => document.documentElement.setAttribute("data-paleta", id);

function Bolinhas({ cores }: { cores: readonly string[] }) {
  return (
    <div className="mb-2 flex gap-1.5" aria-hidden>
      {cores.map((c, i) => <i key={i} className="h-7 w-7 rounded-full border" style={{ background: c, borderColor: "var(--border)" }} />)}
    </div>
  );
}

function Cartao({ sel, onClick, testid, children }: { sel: boolean; onClick: () => void; testid: string; children: React.ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={sel} data-testid={testid} onClick={onClick}
      className="relative rounded-[14px] p-3 text-left md:p-3.5"
      style={{ background: "var(--surface)", color: "var(--text)", border: sel ? "2px solid var(--primary)" : "1px solid var(--border)" }}>
      {sel && <span className="absolute right-2 top-2 grid h-[22px] w-[22px] place-items-center rounded-full text-[13px] font-extrabold text-white" style={{ background: "var(--primary)" }} aria-hidden>✓</span>}
      {children}
    </button>
  );
}

function Titulo({ t, d }: { t: string; d: string }) {
  return (
    <div className="mb-2 mt-5 first:mt-1">
      <h2 className="text-[17px] font-extrabold md:text-[19px]">{t}</h2>
      <p className="mt-0.5 text-[13px]" style={{ color: "var(--muted)" }}>{d}</p>
    </div>
  );
}

export default function FormAparencia({ minhaInicial, padraoInicial, loginInicial, ehSuper }: { minhaInicial: string | null; padraoInicial: string; loginInicial: VariacaoLogin; ehSuper: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [minha, setMinha] = useState<string | null>(minhaInicial);
  const [padrao, setPadrao] = useState(padraoInicial);
  const [login, setLogin] = useState<VariacaoLogin>(loginInicial);
  const nomeDoPadrao = PALETAS.find((p) => p.id === padrao)?.nome ?? "Verde";

  const escolherMinha = (id: string | null) => {
    setMinha(id); aplicar(paletaEfetiva(id, padrao));
    iniciar(async () => { const r = await salvarMinhaPaleta(id); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
  };
  const escolherPadrao = (id: string) => {
    setPadrao(id); if (minha === null) aplicar(id); // quem segue o padrão (inclusive o Super Admin) vê a mudança na hora
    iniciar(async () => { const r = await salvarPaletaPadrao(id); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
  };
  const escolherLogin = (v: VariacaoLogin) => {
    setLogin(v);
    iniciar(async () => { const r = await salvarLoginVariacao(v); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
  };

  const grade = "grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3";
  const padraoPlat = PALETAS.find((p) => p.id === padrao) ?? PALETAS[0];
  return (
    <div data-testid="aparencia" aria-busy={pendente}>
      <Titulo t={ehSuper ? "Minha aparência" : "Cor da plataforma"} d={ehSuper ? "A cor do seu ambiente de Super Admin. Só vale para você." : "A mudança é na hora e fica salva na sua conta. O claro ou escuro continua no botão lua/sol do topo."} />
      <div className={grade} role="radiogroup" aria-label="Minha cor">
        <Cartao sel={minha === null} onClick={() => escolherMinha(null)} testid="minha-padrao">
          <Bolinhas cores={padraoPlat.cores} />
          <div className="text-[14px] font-extrabold md:text-[15px]">Padrão da plataforma</div>
          <div className="mt-0.5 text-[12.5px]" style={{ color: "var(--muted)" }}>Hoje: {nomeDoPadrao}</div>
        </Cartao>
        {PALETAS.map((p) => (
          <Cartao key={p.id} sel={minha === p.id} onClick={() => escolherMinha(p.id)} testid={`minha-${p.id}`}>
            <Bolinhas cores={p.cores} />
            <div className="text-[14px] font-extrabold md:text-[15px]">{p.nome}</div>
            <div className="mt-0.5 text-[12.5px]" style={{ color: "var(--muted)" }}>{p.descricao}</div>
          </Cartao>
        ))}
      </div>

      {ehSuper && (
        <>
          <Titulo t="Padrão da plataforma" d="Vale para usuários novos e para quem ainda não escolheu uma cor. Quem personalizou mantém a sua." />
          <div className={grade} role="radiogroup" aria-label="Cor padrão da plataforma">
            {PALETAS.map((p) => (
              <Cartao key={p.id} sel={padrao === p.id} onClick={() => escolherPadrao(p.id)} testid={`padrao-${p.id}`}>
                <Bolinhas cores={p.cores} />
                <div className="text-[14px] font-extrabold md:text-[15px]">{p.nome}</div>
              </Cartao>
            ))}
          </div>

          <Titulo t="Tela de login" d="Vale para todos os usuários, sem exceção." />
          <div className="grid max-w-[560px] grid-cols-2 gap-2 md:max-w-[760px] md:grid-cols-4 md:gap-3" role="radiogroup" aria-label="Variação da tela de login">
            {LOGIN_VARIACOES.map((v) => (
              <Cartao key={v.id} sel={login === v.id} onClick={() => escolherLogin(v.id)} testid={`login-${v.id}`}>
                {/* Miniatura do próprio login: circuitos (verde/azul) ou a fila de leads (clara verde / escura) */}
                <div className="mb-2 h-[60px] rounded-lg" style={{ background: MINIATURAS[v.id] }} aria-hidden />
                <div className="text-[14px] font-extrabold md:text-[15px]">{v.nome}</div>
              </Cartao>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
