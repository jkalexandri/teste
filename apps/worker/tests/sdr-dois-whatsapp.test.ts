// SDR com até 2 WhatsApps (decisão #318): 1º contato alterna entre os números conectados, o lead fica no número que falou
// com ele (retornos e respostas saem por ele) e, se um número cai, os contatos novos saem pelo outro.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import pino from "pino";
import { prisma, Cargo, Modulo, StatusWhatsapp } from "@filapro/db";
import type { RodadaSdr } from "@filapro/ia/src/sdr.ts";
import { MotorSdr, sessaoDoSdr } from "../src/sdr-motor.js";

const EMP = "emp-sdr2w", ADM = "adm-sdr2w";
const S1 = sessaoDoSdr(EMP, 1), S2 = sessaoDoSdr(EMP, 2);
let agora = new Date("2026-12-02T13:00:00Z"); // quarta, 10:00 em São Paulo
let enviados: { sessao: string; para: string }[] = [];
let ligados = new Set<string>();
let acaoId = "";
const remetente = {
  conectado: (s: string) => ligados.has(s),
  verificarNumero: async (_s: string, tel: string) => `${tel}@s.whatsapp.net`,
  digitando: async () => undefined,
  enviar: async (s: string, jid: string) => { enviados.push({ sessao: s, para: jid.split("@")[0]! }); return undefined; },
};
const responder = async (d: Parameters<typeof import("@filapro/ia/src/sdr.ts").responderSdr>[0]): Promise<RodadaSdr> => {
  const passo = Math.min(5, d.estado.passoAtual + 1);
  const estado = { ...d.estado, passoAtual: passo, totalPassos: 5, ultimaPergunta: "Pergunta?", status: "EM_CONVERSA" as const };
  return { resposta: `Passo ${passo}`, passoAtual: passo, totalPassos: 5, opcaoAtual: 0, ultimaPergunta: "Pergunta?", status: "EM_CONVERSA", estado, avisos: [], custoUsd: 0 };
};
const novoMotor = () => new MotorSdr(remetente, pino({ level: "silent" }), { agora: () => agora, sorteio: () => 0, digitandoMs: () => 0, responder: responder as never, pastaArquivos: "/tmp" });
let motor: MotorSdr;
const tel = (n: number) => `55119910000${String(n).padStart(2, "0")}`;
const leadDe = (n: number) => prisma.sdrLead.findFirstOrThrow({ where: { sdrAcaoId: acaoId, telefone: tel(n) } });
const horas = (h: number) => { agora = new Date(agora.getTime() + h * 3_600_000); };
const sessaoPronta = (id: string, numero: string) => prisma.whatsappSessao.create({ data: { id, usuarioId: ADM, sdr: true, status: StatusWhatsapp.CONECTADO, numero, primeiraConexaoEm: new Date("2026-10-01T00:00:00Z") } });

async function limpar() {
  await prisma.fichaEmpresa.deleteMany({ where: { sdrEmpresaId: EMP } });
  await prisma.sdrAcao.deleteMany({ where: { empresaId: EMP } });
  await prisma.sdrScript.deleteMany({ where: { empresaId: EMP } });
  await prisma.whatsappSessao.deleteMany({ where: { id: { in: [S1, S2] } } });
}
before(async () => {
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: ADM } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "SDR2W", nome: "Empresa 2W", modulo: Modulo.EMPRESARIAL, pacote: "Teste", limiteUsuarios: 9, expiraEm: new Date("2031-01-01"), sdrAte: new Date("2031-01-01") } });
  await prisma.usuario.create({ data: { id: ADM, codigo: "SDR2WA", nome: "Chefe", email: "sdr2w-adm@teste.local", cargo: Cargo.ADMIN_EMPRESA, empresaId: EMP } });
});
beforeEach(async () => {
  agora = new Date("2026-12-02T13:00:00Z"); enviados = []; ligados = new Set([S1, S2]);
  await limpar();
  await sessaoPronta(S1, "5511940000001"); await sessaoPronta(S2, "5511940000002");
  const s = await prisma.sdrScript.create({ data: { empresaId: EMP, usuarioId: ADM, nome: "S", conteudoScript: "Passo 1: abrir", status: "ATIVO" } });
  const a = await prisma.sdrAcao.create({ data: { empresaId: EMP, usuarioId: ADM, nome: "A", sdrScriptId: s.id, produtoOrigem: "Apto", status: "ATIVA", intervaloMinSeg: 40, intervaloMaxSeg: 120, nomeAtendenteIA: "Bia" } });
  acaoId = a.id;
  for (let i = 1; i <= 4; i++) await prisma.sdrLead.create({ data: { empresaId: EMP, usuarioId: ADM, sdrAcaoId: a.id, nome: `Lead ${i}`, telefone: tel(i), produtoOrigem: "Apto", criadoEm: new Date(agora.getTime() + i) } });
  for (let i = 1; i <= 5; i++) await prisma.sdrOpcao.create({ data: { sdrAcaoId: a.id, ordem: i, nomeEmpreendimento: `Op ${i}`, valor: "R$ 1", regiao: "X", diferencial: "Y" } });
  motor = novoMotor();
});
after(async () => {
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: ADM } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("com os 2 números conectados, o 1º contato sai pelos dois no mesmo ciclo e cada lead fica no seu número", async () => {
  assert.equal(await motor.passoConta(EMP), "enviou");
  assert.deepEqual(enviados.map((e) => e.sessao).sort(), [S1, S2]);
  assert.equal((await leadDe(1)).sessaoId, S1);
  assert.equal((await leadDe(2)).sessaoId, S2);
});

test("alterna entre os números nos ciclos seguintes (o que enviou menos vai primeiro)", async () => {
  await motor.passoConta(EMP);
  horas(1);
  await motor.passoConta(EMP);
  assert.equal(enviados.length, 4);
  assert.equal((await leadDe(3)).sessaoId, S1);
  assert.equal((await leadDe(4)).sessaoId, S2);
});

test("retorno de 48 h sai SEMPRE pelo número do próprio lead", async () => {
  await motor.passoConta(EMP); // lead 1 no principal, lead 2 no segundo
  enviados = [];
  horas(49);
  // só o número 2 está conectado: o retorno do lead 1 (que é do número 1) espera; o do lead 2 sai pelo número 2
  ligados = new Set([S2]);
  await motor.passoConta(EMP);
  const retornos = enviados.filter((e) => e.para === tel(1) || e.para === tel(2));
  assert.ok(retornos.some((e) => e.para === tel(2) && e.sessao === S2), "o lead do número 2 foi atendido pelo número 2");
  assert.ok(!retornos.some((e) => e.para === tel(1)), "o lead do número 1 espera o número 1 voltar");
});

test("número 2 caiu: os contatos novos saem só pelo principal", async () => {
  ligados = new Set([S1]);
  await motor.passoConta(EMP);
  assert.deepEqual(enviados.map((e) => e.sessao), [S1]);
  assert.equal((await leadDe(1)).sessaoId, S1);
});

test("principal caiu: os contatos novos saem pelo número 2", async () => {
  ligados = new Set([S2]);
  await motor.passoConta(EMP);
  assert.deepEqual(enviados.map((e) => e.sessao), [S2]);
  assert.equal((await leadDe(1)).sessaoId, S2);
});

test("os 2 números caídos: nada é enviado", async () => {
  ligados = new Set();
  assert.equal(await motor.passoConta(EMP), "aguardar");
  assert.equal(enviados.length, 0);
});

test("a resposta ao cliente sai pelo número que fez o 1º contato com ele", async () => {
  await motor.passoConta(EMP); // lead 2 no número 2
  enviados = [];
  horas(1);
  await motor.aoReceber(EMP, tel(2), "oi, tenho interesse");
  assert.deepEqual(enviados.map((e) => ({ s: e.sessao, p: e.para })), [{ s: S2, p: tel(2) }]);
});

test("lead antigo (sem número gravado) continua no principal", async () => {
  await prisma.sdrLead.updateMany({ where: { sdrAcaoId: acaoId, telefone: { in: [tel(2), tel(3), tel(4)] } }, data: { status: "SEM_RESPOSTA" } });
  await prisma.sdrLead.update({ where: { id: (await leadDe(1)).id }, data: { status: "EM_CONVERSA", conversaAtiva: true, sessaoId: null } });
  await prisma.sdrFilaEnvio.create({ data: { sdrLeadId: (await leadDe(1)).id, sdrAcaoId: acaoId, tipo: "TENTATIVA_1", agendadoPara: new Date(agora.getTime() - 1000), status: "AGENDADO" } });
  await motor.passoConta(EMP);
  assert.deepEqual(enviados, [{ sessao: S1, para: tel(1) }]);
});
