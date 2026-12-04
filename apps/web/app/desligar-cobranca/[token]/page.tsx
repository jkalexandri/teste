// Página do link "Desligar cobrança automática" (Módulo 3, item M8; decisão #273). Pública: o token do link identifica a conta.
// Funciona mesmo com o plano vencido (quem está vencido não consegue entrar no sistema para desligar).
import { prisma } from "@filapro/db";
import BotaoDesligar from "./BotaoDesligar";

export const dynamic = "force-dynamic";

export default async function DesligarCobrancaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const empresa = await prisma.empresa.findUnique({ where: { tokenRenovacao: token }, select: { nome: true, asaasAssinaturaId: true, expiraEm: true } });
  const data = empresa?.expiraEm.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return (
    <div className="login-future min-h-[100dvh] flex items-start sm:items-center justify-center p-3 py-8">
      <div className="relative z-[1] w-full max-w-[520px]">
        <div className="font-display font-extrabold text-[26px] leading-none mb-4 text-center">
          <span className="login-neon-text">FilaPro Leads</span><span style={{ color: "#25D366" }}>.</span>
        </div>
        <div className="login-glass rounded-[18px] p-5 text-[13px] text-slate-300" data-testid="desligar-cobranca">
          {!empresa ? (
            <>Este link é inválido ou já foi utilizado. Entre em <a href="/login" className="font-bold text-cyan-300">filaproleads.com.br</a> para falar com o suporte.</>
          ) : !empresa.asaasAssinaturaId ? (
            <p data-testid="ja-desligada">A cobrança automática de <b>{empresa.nome}</b> já está desligada. Nenhuma nova cobrança será feita no cartão.</p>
          ) : (
            <>
              <h1 className="font-display font-extrabold text-[18px] text-white">Desligar a cobrança automática</h1>
              <p className="mt-2">A conta <b>{empresa.nome}</b> é cobrada automaticamente no cartão. Ao desligar, <b>nenhuma nova cobrança</b> será feita; o acesso continua até <b>{data}</b> e, depois, a renovação volta a ser pelo link enviado por e-mail.</p>
              <BotaoDesligar token={token} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
