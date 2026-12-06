// Leads frios do FilaPro → SDR (decisão #307): envio automático após N horas sem retorno, manual, histórico junto e IA usando o histórico.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { enviarLeadsAoSdr, textoDoHistorico } from "@filapro/db/src/sdr-frio.ts";
import { corpoSdr, ESTADO_SDR_INICIAL } from "@filapro/ia/src/sdr.ts";
import { MotorSdr } from "../src/sdr-motor.js";

const EMP = "emp-frio", ADM = "adm-frio", USR = "usr-frio";
const log = pino({ level: "silent" });
const remetente = { conectado: () => false, verificarNumero: async () => null, digitando: async () => undefined, enviar: async () => undefined };
const h = (horas: number) => new Date(Date.now() - horas * 3_600_000);
let acaoId = "";

async function limpar() {
  await prisma.empresa.updateMany({ where: { id: EMP }, data: { sdrAcaoPadraoId: null } });
  await prisma.sdrAcao.deleteMany({ where: { empresaId: EMP } });
  await prisma.sdrScript.deleteMany({ where: { empresaId: EMP } });
  await prisma.lead.deleteMany({ where: { empresaId: EMP } });
}
async function lead(id: string, tel: string, opts: { msgs?: { autor: "CAMPANHA" | "LEAD" | "IA"; texto: string; horas: number }[]; resp?: boolean } = {}) {
  await prisma.lead.create({ data: { id, codigo: id, nome: `Lead ${id}`, telefone: tel, usuarioId: USR, empresaId: EMP, codigoUsuario: "U", ultimaRespostaEm: opts.resp ? h(1) : null } });
  for (const [i, m] of (opts.msgs ?? []).entries()) await prisma.mensagem.create({ data: { id: `${id}-m${i}`, leadId: id, autor: m.autor, texto: m.texto, criadoEm: h(m.horas) } });
}
before(async () => {
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: { in: [ADM, USR] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "FRIO", nome: "Empresa Frio", modulo: Modulo.EMPRESARIAL, pacote: "Teste", limiteUsuarios: 9, expiraEm: new Date("2031-01-01"), sdrAte: new Date("2031-01-01") } });
  await prisma.usuario.create({ data: { id: ADM, codigo: "FRIOA", nome: "Chefe", email: "frio-adm@teste.local", cargo: Cargo.ADMIN_EMPRESA, empresaId: EMP } });
  await prisma.usuario.create({ data: { id: USR, codigo: "FRIOU", nome: "Corretor", email: "frio-usr@teste.local", cargo: Cargo.USUARIO, empresaId: EMP } });
  const s = await prisma.sdrScript.create({ data: { empresaId: EMP, usuarioId: ADM, nome: "S", conteudoScript: "Passo 1", status: "ATIVO" } });
  const a = await prisma.sdrAcao.create({ data: { empresaId: EMP, usuarioId: ADM, nome: "Padrão", sdrScriptId: s.id, produtoOrigem: "Apto", status: "ATIVA", nomeAtendenteIA: "Bia" } });
  acaoId = a.id;
});
after(async () => {
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: { in: [ADM, USR] } } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("sem Ação padrão nada é enviado", async () => {
  await lead("f-a", "5511966000001", { msgs: [{ autor: "CAMPANHA", texto: "Oi", horas: 200 }] });
  const r = await enviarLeadsAoSdr(EMP, ["f-a"]);
  assert.equal(r.ok, false); assert.match(r.mensagem, /Ação padrão/);
  assert.equal(await prisma.lead.count({ where: { id: "f-a" } }), 1);
});

test("manual: o lead sai do FilaPro (some) e vai ao SDR com o histórico; pediu para sair fica de fora", async () => {
  await prisma.empresa.update({ where: { id: EMP }, data: { sdrAcaoPadraoId: acaoId } });
  await lead("f-b", "5511966000002", { msgs: [{ autor: "CAMPANHA", texto: "Olá, tem interesse?", horas: 30 }, { autor: "LEAD", texto: "talvez depois", horas: 29 }] });
  await lead("f-c", "5511966000003");
  await prisma.lead.update({ where: { id: "f-c" }, data: { status: "PEDIU_SAIR" } });
  const r = await enviarLeadsAoSdr(EMP, ["f-b", "f-c"]);
  assert.equal(r.ok, true); assert.equal(r.enviados, 1); assert.equal(r.ignorados, 1);
  assert.equal(await prisma.lead.count({ where: { id: "f-b" } }), 0, "o lead some do FilaPro");
  const s = await prisma.sdrLead.findFirstOrThrow({ where: { sdrAcaoId: acaoId, telefone: "5511966000002" } });
  assert.equal(s.status, "AGUARDANDO"); assert.equal(s.origem, "FILAPRO");
  const txt = textoDoHistorico(s.historicoFilapro);
  assert.match(txt, /Atendente: Olá, tem interesse\?/); assert.match(txt, /Cliente: talvez depois/);
  // A IA do SDR recebe o histórico no prompt
  const corpo = corpoSdr({ lead: { nome: s.nome, produtoOrigem: s.produtoOrigem, historico: txt }, estado: ESTADO_SDR_INICIAL, mensagens: [], diaAtual: 1 });
  assert.match(corpo, /Conversa anterior com este lead no FilaPro Leads/); assert.match(corpo, /talvez depois/);
});

test("automático: só quem passou das horas configuradas, nunca respondeu; respeita desligar", async () => {
  await prisma.sdrLead.deleteMany({ where: { empresaId: EMP } });
  await prisma.lead.deleteMany({ where: { empresaId: EMP } });
  await lead("g-velho", "5511966000011", { msgs: [{ autor: "CAMPANHA", texto: "msg", horas: 130 }] });
  await lead("g-novo", "5511966000012", { msgs: [{ autor: "CAMPANHA", texto: "msg", horas: 50 }] });
  await lead("g-respondeu", "5511966000013", { msgs: [{ autor: "CAMPANHA", texto: "msg", horas: 130 }, { autor: "LEAD", texto: "oi", horas: 129 }], resp: true });
  await lead("g-recente-ia", "5511966000014", { msgs: [{ autor: "CAMPANHA", texto: "msg", horas: 130 }, { autor: "IA", texto: "retorno", horas: 10 }] });
  const motor = new MotorSdr(remetente as never, log, {});
  // Desligado: nada
  await prisma.empresa.update({ where: { id: EMP }, data: { sdrFrioAuto: false, sdrFrioHoras: 120 } });
  await motor.varrerFrios();
  assert.equal(await prisma.sdrLead.count({ where: { empresaId: EMP } }), 0);
  // Ligado, 120 h (padrão)
  await prisma.empresa.update({ where: { id: EMP }, data: { sdrFrioAuto: true } });
  (motor as unknown as { ultimaVarreduraFrios: number }).ultimaVarreduraFrios = 0;
  await motor.varrerFrios();
  const no = await prisma.sdrLead.findMany({ where: { empresaId: EMP }, select: { telefone: true } });
  assert.deepEqual(no.map((x) => x.telefone), ["5511966000011"]);
  assert.equal(await prisma.lead.count({ where: { id: "g-velho" } }), 0);
  assert.equal(await prisma.lead.count({ where: { id: { in: ["g-novo", "g-respondeu", "g-recente-ia"] } } }), 3);
  // Horas ajustadas para 40: o "novo" (50 h) também entra
  await prisma.empresa.update({ where: { id: EMP }, data: { sdrFrioHoras: 40 } });
  (motor as unknown as { ultimaVarreduraFrios: number }).ultimaVarreduraFrios = 0;
  await motor.varrerFrios();
  assert.equal(await prisma.sdrLead.count({ where: { empresaId: EMP, telefone: "5511966000012" } }), 1);
});
