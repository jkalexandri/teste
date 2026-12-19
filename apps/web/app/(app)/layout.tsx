// Layout de todas as telas depois do login.
// Confere: sessão válida, troca de senha pendente, acesso ainda válido
// (pacote/empresa/status) e se o perfil pode abrir a tela atual.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { prisma, Cargo, Modulo, StatusPedido } from "@filapro/db";
import { obterSessao } from "@/lib/auth/session";
import { acessoDaSessao, diasRestantes, motivoSemAcesso, permissoesEfetivas } from "@/lib/auth/acesso";
import { menuDoCargo, menuSdr, rotaPermitida, telaInicial } from "@/lib/menu";
import { ehDonoDaConta } from "@/lib/upgrade";
import AppShell from "@/components/app/AppShell";
import Presenca from "@/components/app/Presenca";
import { Suspense } from "react";
import { emManutencao } from "@/lib/manutencao";
import FaixaManutencao from "@/components/app/FaixaManutencao";
import ConviteVerificacao from "@/components/app/ConviteVerificacao";
import { THEME_KEY } from "@/lib/theme-key";
import { paletaEfetiva } from "@/lib/paletas";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const sessao = await obterSessao();
  if (!sessao) redirect("/login");
  if (sessao.precisaTrocar) redirect("/primeiro-acesso");

  const motivo = motivoSemAcesso(sessao);
  if (motivo) redirect(`/api/auth/encerrar?motivo=${motivo}`);

  const u = sessao.usuario;
  const caminho = (await headers()).get("x-pathname") || "/dashboard";
  // Permissões só se aplicam ao Usuário (decisão #47).
  const permissoes = permissoesEfetivas(u);
  // Acesso por plano (decisão #256): plano principal e SDR valem separados
  const { principal, sdr } = acessoDaSessao(sessao);
  const acesso = { principal, sdr };
  if (!rotaPermitida(u.cargo, caminho, permissoes, acesso)) redirect(telaInicial(acesso));

  // Atualização em andamento (decisão #103): o cliente vê só a tela de atualização (a página nem é carregada);
  // o Super Admin continua usando e vê uma faixa para desligar a manutenção se precisar.
  const manutencao = await emManutencao();
  const bloqueado = manutencao && u.cargo !== Cargo.SUPERADMIN;

  // Contador de pedidos aguardando confirmação (Super Admin).
  const contadores: Record<string, number> = {};
  if (u.cargo === Cargo.SUPERADMIN) {
    contadores["/pedidos"] = await prisma.pedido.count({
      where: { status: { in: [StatusPedido.AGUARDANDO] }, expiraEm: { gt: new Date() } },
    });
    // Suporte: conversas com mensagens novas (decisão #102)
    // e interessados com mensagens novas (decisão #104)
    contadores["/atendimento"] = (await prisma.suporteConversa.count({ where: { naoLidasSuporte: { gt: 0 } } })) + (await prisma.interessado.count({ where: { naoLidasSuporte: { gt: 0 } } }));
  }

  // Super Admin: tema escuro como padrão já na primeira pintura (sem piscar claro), se ele nunca escolheu um tema pelo botão (decisão #202)
  // Tema da primeira tela: o cookie gravado pelo botão; sem ele, Super Admin = escuro e os demais = claro.
  const cookieTema = (await cookies()).get(THEME_KEY)?.value;
  const temaInicial: "dark" | "light" = cookieTema === "dark" || cookieTema === "light" ? cookieTema : u.cargo === Cargo.SUPERADMIN ? "dark" : "light";
  const scriptTemaPadrao = u.cargo === Cargo.SUPERADMIN
    ? `try{if(!localStorage.getItem(${JSON.stringify(THEME_KEY)}))document.documentElement.setAttribute("data-theme","dark")}catch(e){}`
    : null;
  // Cor da plataforma (decisão #395): a da pessoa ou, se ela não escolheu, a padrão. Aplicada antes da primeira pintura (sem piscar).
  const cfgCor = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { paletaPadrao: true } });
  const scriptPaleta = `try{document.documentElement.setAttribute("data-paleta",${JSON.stringify(paletaEfetiva(u.paleta, cfgCor?.paletaPadrao))})}catch(e){}`;
  return (
    <>
    <script dangerouslySetInnerHTML={{ __html: scriptPaleta }} />
    {scriptTemaPadrao && <script dangerouslySetInnerHTML={{ __html: scriptTemaPadrao }} />}
    <AppShell
      dados={{
        temaInicial,
        nome: u.nome,
        email: u.email,
        fotoEm: u.fotoEm ? u.fotoEm.toISOString() : null,
        cargo: u.cargo,
        dias: diasRestantes(sessao),
        expiraEm: u.empresa ? u.empresa.expiraEm.toISOString() : null,
        // Cobrança automática no cartão (decisão #124, item h): só o dono da conta desliga
        renovacaoAutomatica: u.empresa?.asaasAssinaturaId ? { podeDesligar: ehDonoDaConta(u) } : null,
        // Upgrade dentro do sistema (decisão #125): só o dono da conta
        dono: ehDonoDaConta(u),
        // Conta Individual vê "Usuário | IA" no lugar de "Empresa | IA" (v1.130.2)
        // Conta Individual: "Dados da empresa" vira "Seus dados" (decisão #452; antes era o "Usuário | IA")
        menu: menuDoCargo(u.cargo, permissoes, acesso).map((i) => (u.empresa?.modulo === "INDIVIDUAL" && i.href === "/atendimento-ia/dados" ? { ...i, label: "Seus dados" } : i)),
        // Dentro do módulo SDR o menu é o do SDR (decisão #256); quem escolhe é o AppShell, pelo endereço atual
        menuSdr: menuSdr(u.cargo, ehDonoDaConta(u)),
        contadores,
      }}
    >
      {manutencao && !bloqueado && <FaixaManutencao />}
      {/* Decisão #166: convite para o dono da conta (Admin da Empresa ou Usuário Individual) que ainda não ativou a verificação */}
      {!bloqueado && u.cargo !== Cargo.SUPERADMIN && ehDonoDaConta(u) && !u.doisFatoresAtivo && <ConviteVerificacao />}
      {bloqueado ? null : children}
      {/* Online, mensagens do Super Admin e Suporte (decisão #102) */}
      <Suspense fallback={null}><Presenca cliente={u.cargo !== Cargo.SUPERADMIN} manutencaoInicial={bloqueado} /></Suspense>
    </AppShell>
    </>
  );
}
