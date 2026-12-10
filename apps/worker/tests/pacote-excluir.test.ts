// Excluir pacote com todo o conteúdo: nada do pacote pode ficar no banco (pedido do dono).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { prisma, Cargo, Modulo } from "@filapro/db";
import { excluirPacoteComConteudo, resumoExclusaoPacote } from "@filapro/db/src/pacote-excluir.ts";

const EMP = "emp-excl", USU = "usu-excl";
const limpar = async () => {
  await prisma.importacaoLeads.deleteMany({ where: { atorId: USU } });
  await prisma.campanha.deleteMany({ where: { usuarioId: USU } });
  await prisma.leadAnuncio.deleteMany({ where: { usuarioId: USU } });
  await prisma.lead.deleteMany({ where: { usuarioId: USU } });
  await prisma.pacoteLeads.deleteMany({ where: { usuarioId: USU } });
  await prisma.numeroWhatsapp.deleteMany({ where: { telefone: { startsWith: "5511991" } } });
};
before(async () => {
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.empresa.create({ data: { id: EMP, codigo: "EXC", nome: "Conta Excluir", modulo: Modulo.INDIVIDUAL, pacote: "Teste", limiteUsuarios: 1, expiraEm: new Date("2031-01-01") } });
  await prisma.usuario.create({ data: { id: USU, codigo: "EXCU", nome: "Excluidor", email: "excl@teste.local", cargo: Cargo.USUARIO, empresaId: EMP } });
});
after(async () => {
  await limpar();
  await prisma.usuario.deleteMany({ where: { id: USU } });
  await prisma.empresa.deleteMany({ where: { id: EMP } });
  await prisma.$disconnect();
});

test("apaga leads, mensagens, importação, cache e pacote; envios ENVIADOS ficam anônimos e os pendentes somem", async () => {
  const outro = await prisma.pacoteLeads.create({ data: { nome: "Outro", usuarioId: USU } });
  const outroLead = await prisma.lead.create({ data: { codigo: "EXC-O", telefone: "5511991000009", nome: "Fica", usuarioId: USU, codigoUsuario: "EXCU", pacoteId: outro.id } });
  const pac = await prisma.pacoteLeads.create({ data: { nome: "Apagar", usuarioId: USU } });
  const l1 = await prisma.lead.create({ data: { codigo: "EXC-1", telefone: "5511991000001", nome: "A", usuarioId: USU, codigoUsuario: "EXCU", pacoteId: pac.id } });
  const l2 = await prisma.lead.create({ data: { codigo: "EXC-2", telefone: "5511991000002", nome: "B", usuarioId: USU, codigoUsuario: "EXCU", pacoteId: pac.id } });
  await prisma.mensagem.create({ data: { leadId: l1.id, autor: "LEAD", texto: "oi" } });
  await prisma.numeroWhatsapp.createMany({ data: [{ telefone: l1.telefone, tem: true }, { telefone: l2.telefone, tem: true }, { telefone: outroLead.telefone, tem: true }] });
  await prisma.importacaoLeads.create({ data: { atorId: USU, donoId: USU, origem: "colados", linhas: [{ nome: "Z", telefone: "5511991000003" }], total: 1, pacoteId: pac.id } });
  const camp = await prisma.campanha.create({ data: { usuarioId: USU } });
  await prisma.envio.create({ data: { campanhaId: camp.id, leadId: l1.id, telefone: l1.telefone, nome: "A", status: "ENVIADO" } });
  await prisma.envio.create({ data: { campanhaId: camp.id, leadId: l2.id, telefone: l2.telefone, nome: "B", status: "PENDENTE" } });

  const r = await resumoExclusaoPacote(pac.id);
  assert.deepEqual(r, { leads: 2, mensagens: 1, importacoes: 1 });

  await excluirPacoteComConteudo(pac.id);

  assert.equal(await prisma.pacoteLeads.count({ where: { id: pac.id } }), 0);
  assert.equal(await prisma.lead.count({ where: { pacoteId: pac.id } }), 0);
  assert.equal(await prisma.mensagem.count({ where: { leadId: l1.id } }), 0);
  assert.equal(await prisma.importacaoLeads.count({ where: { pacoteId: pac.id } }), 0);
  assert.equal(await prisma.numeroWhatsapp.count({ where: { telefone: { in: [l1.telefone, l2.telefone] } } }), 0);
  const envios = await prisma.envio.findMany({ where: { campanhaId: camp.id } });
  assert.equal(envios.length, 1);
  assert.equal(envios[0]!.status, "ENVIADO");
  assert.equal(envios[0]!.nome, "");
  assert.equal(envios[0]!.leadId, null);
  assert.ok(envios[0]!.telefone.startsWith("removido-"));
  // O que é de outro pacote não é tocado
  assert.equal(await prisma.lead.count({ where: { id: outroLead.id } }), 1);
  assert.equal(await prisma.numeroWhatsapp.count({ where: { telefone: outroLead.telefone } }), 1);
});
