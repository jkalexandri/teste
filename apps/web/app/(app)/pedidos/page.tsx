// Super Admin → Pedidos: compras feitas pelo popup "Planos" (PIX com confirmação manual).
import { prisma, Prisma, StatusPedido } from "@filapro/db";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import ListaPedidos from "./ListaPedidos";
import { protegerTela } from "@/lib/auth/tela";

export const dynamic = "force-dynamic";

const POR_PAGINA = 500;

export default async function PedidosPage({ searchParams }: { searchParams: Promise<{ q?: string; mais?: string }> }) {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  // Pedidos aguardando há mais de 24 h passam a "expirado" (decisão #37).
  await prisma.pedido.updateMany({
    where: { status: StatusPedido.AGUARDANDO, expiraEm: { lt: new Date() } },
    data: { status: StatusPedido.EXPIRADO },
  });
  // Módulo 3, item B1: busca no banco (código, nome, e-mail, empresa) e 500 mais recentes POR STATUS (um status antigo não some
  // por causa de outros mais novos); "Ver mais" soma outros 500 por status. As contagens dos filtros são as reais.
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const mais = Math.min(20, Math.max(0, Math.floor(Number(sp.mais) || 0)));
  const limite = POR_PAGINA * (1 + mais);
  const busca: Prisma.PedidoWhereInput = q
    ? { OR: [{ codigo: { contains: q, mode: "insensitive" } }, { nome: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { empresaNome: { contains: q, mode: "insensitive" } }] }
    : {};
  const STATUS = [StatusPedido.AGUARDANDO, StatusPedido.PAGO, StatusPedido.EXPIRADO, StatusPedido.CANCELADO] as const;
  const [grupos, porStatus] = await Promise.all([
    prisma.pedido.groupBy({ by: ["status"], where: busca, _count: { _all: true } }),
    Promise.all(STATUS.map((st) => prisma.pedido.findMany({ where: { ...busca, status: st }, orderBy: { criadoEm: "desc" }, take: limite }))),
  ]);
  const pedidos = porStatus.flat().sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime());
  const contagens = Object.fromEntries(STATUS.map((st) => [st, grupos.find((g) => g.status === st)?._count._all ?? 0]));
  const temMais = STATUS.some((st) => (contagens[st] ?? 0) > limite);
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Super Admin • Vendas"
        titulo="Pedidos"
        descricao="Confira o PIX no seu banco e clique em “Confirmar pagamento”. A conta é criada e o acesso vai por e-mail."
      /></CabecalhoFixo><AreaRolagem>
      <ListaPedidos
        busca={q}
        contagens={contagens as Record<string, number>}
        temMais={temMais}
        proximo={mais + 1}
        pedidos={pedidos.map((p) => ({
          id: p.id,
          codigo: p.codigo,
          renovacao: p.renovacao,
          status: p.status,
          // WhatsApp extra (etapa 10c): mostra junto do nome do plano
          planoNome: p.pacotesDisparos ? `${p.pacotesDisparos} disparos extras — ${p.planoNome}` : p.somenteExtras ? `WhatsApp extra (${p.whatsappsExtras}) — ${p.planoNome}` : p.whatsappsExtras ? `${p.planoNome} + ${p.whatsappsExtras} WhatsApp extra${p.whatsappsExtras > 1 ? "s" : ""}` : p.planoNome,
          modulo: p.modulo,
          usuarios: p.usuarios,
          valor: p.valor,
          // Forma de pagamento (decisão #115)
          // Cobrança automática no cartão (decisão #124): "Cartão (automática)"
          forma: p.forma === "CARTAO" ? (p.automatica ? "Cartão (automática)" : p.parcelas > 1 ? `Cartão ${p.parcelas}x` : "Cartão") : p.forma === "BOLETO" ? "Boleto" : p.forma === "PIX" ? "PIX (Asaas)" : "PIX manual",
          nome: p.nome,
          email: p.email,
          whatsapp: p.whatsapp,
          empresaNome: p.empresaNome,
          criadoEm: p.criadoEm.toISOString(),
          expiraEm: p.expiraEm.toISOString(),
          confirmadoEm: p.confirmadoEm?.toISOString() ?? null,
        }))}
      />
    </AreaRolagem></PaginaFixa>
  );
}
