// POST /api/sdr/pedido — compra ou renovação do plano SDR (decisão #257).
// Três jeitos de comprar:
//  • logado: o dono da conta, dentro do sistema ({ logado: true }) — a conta vem da sessão;
//  • cliente: fora do login, com e-mail + senha (+ código da verificação em duas etapas) — o SDR é ligado à conta dele;
//  • novo: "Quero só o SDR" — conta nova, só com o SDR (o plano principal nasce vencido).
import { after, NextResponse } from "next/server";
import { prisma, Cargo, Modulo, StatusPedido } from "@filapro/db";
import { limitarPorIp, ipDoPedido } from "@/lib/limite-acesso";
import { obterSessao } from "@/lib/auth/session";
import { motivoSemAcesso } from "@/lib/auth/acesso";
import { conferirComprador } from "@/lib/auth/conferir-comprador";
import { validarComprador } from "@/lib/contas";
import { criarPedidoPix, lerPagamento } from "@/lib/pedidos";
import { garantirPlanoSdr, sdrVendavel } from "@/lib/sdr-plano";
import { ehDonoDaConta } from "@/lib/upgrade";
import { responsavelDaConta } from "@/lib/renovacao";
import { avisarNovoPedido } from "@/lib/avisos-whatsapp";

const MAX_ABERTOS = 3;

export async function POST(req: Request) {
  const limite = await limitarPorIp("pedidos-sdr", 10, 3600_000);
  if (limite) return limite;
  const c = await req.json().catch(() => ({}));
  const plano = await garantirPlanoSdr();
  if (!sdrVendavel(plano)) return NextResponse.json({ erro: "O SDR ainda não está à venda." }, { status: 400 });

  let comprador: { nome: string; email: string; whatsapp: string; empresaNome: string };
  let empresaId: string | null = null;
  let modulo: Modulo;

  if (c.logado === true) {
    // Dentro do sistema: dono da conta logado
    const s = await obterSessao();
    if (!s || s.precisaTrocar || motivoSemAcesso(s) || !s.usuario.empresa) return NextResponse.json({ erro: "Entre de novo para continuar." }, { status: 401 });
    if (!ehDonoDaConta(s.usuario)) return NextResponse.json({ erro: "Só o dono da conta contrata o SDR. Fale com o administrador." }, { status: 403 });
    const resp = await responsavelDaConta(s.usuario.empresa);
    if (!resp) return NextResponse.json({ erro: "Conta sem responsável cadastrado." }, { status: 400 });
    empresaId = s.usuario.empresa.id;
    modulo = s.usuario.empresa.modulo;
    comprador = { nome: resp.nome, email: resp.email, whatsapp: resp.whatsapp || "", empresaNome: s.usuario.empresa.nome };
  } else if (c.modo === "cliente") {
    // Fora do login, já é cliente: confere e-mail, senha e verificação em duas etapas
    const r = await conferirComprador(String(c.email || ""), String(c.senha || ""), String(c.codigo2fa || ""), c.recuperacao === true, await ipDoPedido());
    if (!r.ok) return NextResponse.json({ erro: r.erro, pede2fa: r.pede2fa === true }, { status: r.status });
    empresaId = r.empresaId;
    modulo = r.modulo;
    comprador = { nome: r.nome, email: r.email, whatsapp: r.whatsapp || "", empresaNome: r.empresaNome };
  } else {
    // "Quero só o SDR": conta nova
    modulo = c.tipoConta === "EMPRESARIAL" ? Modulo.EMPRESARIAL : Modulo.INDIVIDUAL;
    comprador = {
      nome: String(c.nome || "").trim().slice(0, 80),
      email: String(c.email || "").trim().toLowerCase().slice(0, 120),
      whatsapp: String(c.whatsapp || "").trim().slice(0, 30),
      empresaNome: String(c.empresaNome || "").trim().slice(0, 80),
    };
    const erro = validarComprador(comprador, modulo === Modulo.EMPRESARIAL);
    if (erro) return NextResponse.json({ erro }, { status: 400 });
    if (await prisma.usuario.findUnique({ where: { email: comprador.email }, select: { id: true } })) {
      // Mesmo limite e mesma resposta do popup de planos (decisão #159)
      const apertado = await limitarPorIp("pedidos-existente", 5, 3600_000);
      if (apertado) return apertado;
      return NextResponse.json({ erro: "Este e-mail já tem acesso ao FilaPro Leads. Escolha “Já sou cliente” e informe seu e-mail e senha." }, { status: 409 });
    }
  }

  const abertos = await prisma.pedido.count({
    where: { sdr: true, status: StatusPedido.AGUARDANDO, expiraEm: { gt: new Date() }, ...(empresaId ? { empresaId } : { email: comprador.email }) },
  });
  if (abertos >= MAX_ABERTOS) return NextResponse.json({ erro: "Você já tem pedidos do SDR aguardando pagamento. Pague ou aguarde eles vencerem." }, { status: 429 });

  const r = await criarPedidoPix({
    plano,
    comprador: { nome: comprador.nome, email: comprador.email, whatsapp: comprador.whatsapp, empresaNome: modulo === Modulo.EMPRESARIAL ? comprador.empresaNome : null },
    renovarEmpresaId: empresaId,
    meses: Math.floor(Number(c.meses) || 0) || undefined, // prazo escolhido (decisão #319)
    pagamento: lerPagamento(c),
    sdr: { modulo },
  });
  if ("erro" in r) return NextResponse.json({ erro: r.erro }, { status: r.erro.includes("CPF") ? 400 : 503 });
  after(() =>
    avisarNovoPedido({ codigo: r.codigo, planoNome: r.plano, valor: r.valor, renovacao: !!empresaId, nome: comprador.nome, email: comprador.email, whatsapp: comprador.whatsapp, empresaNome: comprador.empresaNome })
      .catch((e) => console.error("[whatsapp] falha no aviso de novo pedido SDR", e)),
  );
  return NextResponse.json({ ...r, renovacao: !!empresaId });
}
