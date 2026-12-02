// Formulário do anúncio (decisão #248): o campo "Campanha" traz o NOME DO PRODUTO.
// Uso: cd apps/web && ../worker/node_modules/.bin/tsx --test tests/anuncios-form-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { lerFormulario } from "../lib/anuncios";

const base = { nome: "Maria", telefone: "(11) 98765-4321" };

test("campo Campanha vira o produto (formato livre, Make/Zapier)", () => {
  const f = lerFormulario({ ...base, campanha: "VM268 Vila Mariana", assunto: "Quero o preço" });
  assert.equal(f.produto, "VM268 Vila Mariana");
  assert.match(f.assunto, /Quero o preço/, "o assunto do formulário segue como antes");
  // Sem outro assunto, o próprio campo continua indo para a IA no texto do formulário (como já era)
  assert.equal(lerFormulario({ ...base, campanha: "VM268 Vila Mariana" }).assunto, "VM268 Vila Mariana");
});

test("campo Campanha vem de outras formas: Facebook (field_data), Google (user_column_data), maiúsculas e acentos", () => {
  assert.equal(lerFormulario({ field_data: [{ name: "Campanha", values: ["Jardim Azul"] }, { name: "phone_number", values: ["11987654321"] }] }).produto, "Jardim Azul");
  assert.equal(lerFormulario({ user_column_data: [{ column_id: "CAMPANHA", string_value: "Parque Verde" }, { column_id: "PHONE_NUMBER", string_value: "11987654321" }] }).produto, "Parque Verde");
  assert.equal(lerFormulario({ ...base, "Campanha ": "  Studio 45  " }).produto, "Studio 45");
});

test("alternativas aceitas: produto, product, empreendimento; Campanha tem prioridade", () => {
  assert.equal(lerFormulario({ ...base, produto: "A" }).produto, "A");
  assert.equal(lerFormulario({ ...base, product: "B" }).produto, "B");
  assert.equal(lerFormulario({ ...base, empreendimento: "C" }).produto, "C");
  assert.equal(lerFormulario({ ...base, produto: "A", campanha: "Z" }).produto, "Z");
});

test("campaign_name da plataforma de anúncios NÃO é o produto; sem campo, produto vazio", () => {
  assert.equal(lerFormulario({ ...base, campaign_name: "Black Friday 2026" }).produto, "");
  assert.equal(lerFormulario({ ...base }).produto, "");
});

test("o resto do formulário continua igual: nome, telefone e origem", () => {
  const f = lerFormulario({ ...base, campanha: "X", form_name: "Formulário FB" });
  assert.equal(f.nome, "Maria");
  assert.equal(f.telefone, "5511987654321");
  assert.equal(f.origem, "facebook");
  assert.equal(f.produto, "X");
});
