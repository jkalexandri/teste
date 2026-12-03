// Importação de leads do SDR (decisão #261).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lerData, lerLeadsSdr } from "../lib/sdr-importar";

test("lê as 5 colunas pelo título, em qualquer ordem", () => {
  const r = lerLeadsSdr([
    ["Motivo de Não Fechamento", "Telefone", "Nome", "Data de Entrada", "Produto de Origem"],
    ["preço", "(11) 98765-4321", "Maria", "05/03/2026", "Apartamento"],
  ]);
  assert.equal(r.erros.length, 0);
  assert.deepEqual(r.leads[0], { nome: "Maria", telefone: "5511987654321", produtoOrigem: "Apartamento", dataEntrada: new Date(Date.UTC(2026, 2, 5)), motivoNaoFechamento: "preço" });
});

test("telefone inválido e repetido vão para os erros e não são importados", () => {
  const r = lerLeadsSdr([["Nome", "Telefone"], ["A", "123"], ["B", "11987654321"], ["C", "(11) 98765-4321"], ["D", ""]]);
  assert.equal(r.leads.length, 1);
  assert.equal(r.erros.length, 3);
  assert.match(r.erros[0]!.motivo, /inválido/);
  assert.match(r.erros[1]!.motivo, /repetido/);
});

test("sem cabeçalho: acha nome e telefone pelo conteúdo", () => {
  const r = lerLeadsSdr([["Maria Souza", "11987654321"], ["João Lima", "11912345678"]]);
  assert.equal(r.leads.length, 2);
  assert.equal(r.leads[1]!.nome, "João Lima");
});

test("sem coluna de telefone: tudo vira erro", () => {
  const r = lerLeadsSdr([["Nome", "Cidade"], ["Maria", "SP"]]);
  assert.equal(r.leads.length, 0);
  assert.ok(r.erros.length >= 1);
});

test("lerData: dd/mm/aaaa, aaaa-mm-dd, Date e lixo", () => {
  assert.equal(lerData("31/12/2025")?.toISOString().slice(0, 10), "2025-12-31");
  assert.equal(lerData("2025-12-31")?.toISOString().slice(0, 10), "2025-12-31");
  assert.ok(lerData(new Date("2026-01-02")));
  assert.equal(lerData("ontem"), null);
  assert.equal(lerData("01/01/1800"), null);
});
