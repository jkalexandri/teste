// Importação inteligente de planilha (decisão #369): classificação de telefones e leitura por conteúdo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { classificarTelefone } from "../lib/telefone";
import { lerTabelaInteligente } from "../lib/planilha";

test("celular com DDD vira dígitos com 55; celular antigo ganha o 9", () => {
  assert.deepEqual(classificarTelefone("(11) 98765-4321"), { tipo: "ok", digitos: "5511987654321" });
  assert.deepEqual(classificarTelefone("11 8765-4321"), { tipo: "ok", digitos: "5511987654321" });
  assert.deepEqual(classificarTelefone("+55 11 98765-4321"), { tipo: "ok", digitos: "5511987654321" });
});

test("fixo, sem DDD e inválido não entram", () => {
  assert.equal(classificarTelefone("(11) 3456-7890").tipo, "fixo");
  assert.equal(classificarTelefone("98765-4321").tipo, "sem_ddd");
  assert.equal(classificarTelefone("12345").tipo, "invalido");
  assert.equal(classificarTelefone("").tipo, "invalido");
});

test("com DDD informado, o sem DDD entra (e é marcado)", () => {
  assert.deepEqual(classificarTelefone("98765-4321", "21"), { tipo: "ok", digitos: "5521987654321", dddAssumido: true });
  assert.deepEqual(classificarTelefone("8765-4321", "21"), { tipo: "ok", digitos: "5521987654321", dddAssumido: true });
  assert.equal(classificarTelefone("98765-4321", "00").tipo, "sem_ddd");
});

test("lê nome e telefone pelo conteúdo e conta o que ficou de fora", () => {
  const r = lerTabelaInteligente([
    ["Nome", "Celular"],
    ["Maria", "(11) 98765-4321"],
    ["João", "98765-4322"],
    ["Ana", "(11) 3456-7890"],
    ["", "(21) 98765-0000"],
  ]);
  assert.equal(r.temCabecalho, true);
  assert.deepEqual(r.linhas.map((l) => l.telefone), ["5511987654321", "5521987650000"]);
  assert.equal(r.linhas[1]!.nome, "");
  assert.equal(r.contagem.semDdd, 1);
  assert.equal(r.contagem.fixos, 1);
  assert.equal(r.contagem.semNome, 1);
});

test("DDD informado importa os sem DDD e conta quantos usaram", () => {
  const r = lerTabelaInteligente([["Maria", "98765-4321"], ["João", "(11) 98765-4322"]], "21");
  assert.deepEqual(r.linhas.map((l) => l.telefone), ["5521987654321", "5511987654322"]);
  assert.equal(r.contagem.dddAplicado, 1);
  assert.equal(r.contagem.semDdd, 0);
});

test("mesmo nome com 2 telefones vira 'Nome' e 'Nome - Tel 2'", () => {
  const r = lerTabelaInteligente([["Jackson", "(11) 98765-4321", "(11) 98765-4322"]]);
  assert.deepEqual(r.linhas.map((l) => l.nome), ["Jackson", "Jackson - Tel 2"]);
  assert.equal(r.contagem.comVariosTelefones, 1);
});

test("com cabeçalho, a coluna Nome manda (cidade/estado não viram nome)", () => {
  const r = lerTabelaInteligente([["E-mail", "Cidade", "Celular", "Nome"], ["a@x.com", "SP", "11991110001", "Planilha Um"]]);
  assert.equal(r.linhas[0]!.nome, "Planilha Um");
});
