// Super Admin → Número da plataforma (decisão #51): conecta por QR Code o WhatsApp
// que envia os avisos do sistema e define o WhatsApp do Super Admin que recebe
// os avisos de novo pedido (decisão #38).
import { prisma, Cargo } from "@filapro/db";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { redirect } from "next/navigation";
import Cabecalho from "@/components/app/Cabecalho";
import ConexaoWhatsapp from "@/components/app/ConexaoWhatsapp";
import { lerEstado, SESSAO_PLATAFORMA } from "@/lib/whatsapp";
import FormAvisos from "./FormAvisos";
import { lerFilaPlataforma, VALIDADE_HORAS } from "@/lib/fila-plataforma";
import { protegerTela } from "@/lib/auth/tela";
import CofreCadeado, { AcessoAberto } from "@/components/app/CofreCadeado";
import { plataformaLiberada } from "@/lib/auth/cofre";

export const dynamic = "force-dynamic";

export default async function NumeroPlataformaPage() {
  const sessao = await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  // Tela mais sensível (mostra o QR do número oficial): exige Super Admin de forma explícita
  if (sessao.usuario.cargo !== Cargo.SUPERADMIN) redirect("/dashboard");
  // Trava (decisão #214): a tela só abre com a senha de login do Super Admin, por 20 minutos
  if (!plataformaLiberada(sessao)) {
    return (
      <PaginaFixa>
        <CabecalhoFixo><Cabecalho rotulo="Super Admin • Configurações" titulo="Número da plataforma" descricao="WhatsApp que envia os avisos do sistema e a senha de acesso aos leads dos usuários." /></CabecalhoFixo><AreaRolagem>
        <CofreCadeado modo="plataforma" titulo="Tela protegida" descricao="Digite a sua senha de login para abrir o Número da plataforma. O acesso fica liberado por 20 minutos." />
      </AreaRolagem></PaginaFixa>
    );
  }
  const c = await prisma.configVenda.upsert({ where: { id: "config" }, update: {}, create: { id: "config" } });
  const fila = await lerFilaPlataforma();
  // Teste periódico de conexão com o WhatsApp (decisão #218): o IP da VPS e cada proxy
  const saude = await prisma.saudeRede.findMany({ orderBy: { alvo: "asc" } });
  const hora = (d: Date) => d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Super Admin • Configurações"
        titulo="Número da plataforma"
        descricao="WhatsApp que envia os avisos do sistema: novos pedidos e links de renovação."
      /></CabecalhoFixo><AreaRolagem>
      {sessao.plataformaAcessoAte && <AcessoAberto ateIso={sessao.plataformaAcessoAte.toISOString()} modo="plataforma" rotulo="Número da plataforma" />}
      <ConexaoWhatsapp alvo="plataforma" inicial={await lerEstado(SESSAO_PLATAFORMA)} />
      {/* Conexão com o WhatsApp (decisão #218): testa a cada 10 minutos se o WhatsApp aceita a conexão pelo IP da VPS e por cada proxy */}
      <div className="card p-4 mt-3" data-testid="saude-rede">
        <h3 className="font-display font-bold text-[13px]">Conexão com o WhatsApp</h3>
        {saude.length === 0 ? (
          <p className="help">Ainda sem teste: o primeiro roda logo depois que o serviço liga e se repete a cada 10 minutos.</p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {saude.map((s) => (
              <li key={s.alvo} className="text-[13px]" data-testid="saude-linha">
                <span className="chip" style={s.ok ? { background: "#e8f7ee", color: "#18864b" } : { background: "#ffeef0", color: "#b42318" }}>{s.ok ? "Aceita" : s.tipo === "recusado" ? "Recusada" : "Sem resposta"}</span>{" "}
                <b>{s.alvo === "vps" ? "IP da VPS" : s.alvo.replace(/^proxy:/, "Proxy ")}</b>
                <span style={{ color: "var(--muted)" }}> • testado em {hora(s.verificadoEm)}{!s.ok && ` • ${s.falhasSeguidas} teste${s.falhasSeguidas === 1 ? "" : "s"} seguido${s.falhasSeguidas === 1 ? "" : "s"} com problema (${s.detalhe})`}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="help">
          Testa a cada 10 minutos se o WhatsApp aceita a conexão. Com 3 testes seguidos com problema (30 minutos), você recebe um aviso no celular com o que fazer.
          &quot;Recusada&quot; pode ser bloqueio do IP; &quot;Sem resposta&quot; costuma ser a rede da VPS ou do proxy.
        </p>
      </div>
      {/* Fila de saída (decisão #143): cadência de 5–10 s, limite por dia e validade */}
      <div className="card p-4 mt-3" data-testid="fila-plataforma">
        <h3 className="font-display font-bold text-[13px]">Fila de envio</h3>
        <p className="text-[13px] mt-1">
          Enviadas hoje: <b data-testid="fila-enviadas">{fila.enviadasHoje}</b> de {fila.limite} · Na fila: <b data-testid="fila-pendentes">{fila.naFila}</b>
          {fila.expiradasHoje > 0 && <> · Expiradas hoje: <b>{fila.expiradasHoje}</b></>}
        </p>
        <p className="help">
          As mensagens saem com 5 a 10 segundos de intervalo, para proteger o número. Pedidos, suporte e segurança nunca esperam o limite;
          avisos aos usuários e links de renovação esperam o dia seguinte se o limite acabar. Com o número fora do ar, as mensagens ficam
          guardadas e saem na volta; passadas {VALIDADE_HORAS} horas, expiram.
        </p>
      </div>
      <FormAvisos numeroAvisos={c.numeroAvisos} />
    </AreaRolagem></PaginaFixa>
  );
}
