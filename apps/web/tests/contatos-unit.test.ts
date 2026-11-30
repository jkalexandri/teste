// Importar dos contatos (decisão #206): leitura do .vcf, do seletor e a busca enquanto se digita.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deSeletor, filtrarContatos, linhasParaSalvar, lerVcf, semAcento } from "../lib/contatos";

const VCF = `BEGIN:VCARD
VERSION:3.0
FN:João da Silva
N:Silva;João;;;
TEL;TYPE=CELL:(11) 98765-4321
TEL;TYPE=HOME:+55 11 3333-4444
END:VCARD
BEGIN:VCARD
VERSION:2.1
N:Souza;Maria;;;
TEL;CELL:+55 21 99876-5432
END:VCARD
BEGIN:VCARD
VERSION:2.1
FN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Jos=C3=A9 =C3=81vila
TEL;CELL:11 97777-1234
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Sem Número Válido
TEL:123
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Repetido
TEL:(11) 98765-4321
END:VCARD
BEGIN:VCARD
VERSION:3.0
FN:Gringo
TEL:+1 305 555 1234
END:VCARD
`;

test("lê o .vcf: nome (FN ou N), vários números, acentos, repetidos e números inválidos", () => {
  const r = lerVcf(VCF);
  const por = (n: string) => r.contatos.filter((c) => c.nome === n);
  assert.equal(por("João da Silva").length, 2, "dois números do mesmo contato");
  assert.ok(por("João da Silva").some((c) => c.digitos === "5511987654321"));
  assert.equal(por("Maria Souza")[0]?.digitos, "5521998765432", "nome montado do campo N");
  assert.equal(por("José Ávila")[0]?.digitos, "5511977771234", "acentos em quoted-printable");
  assert.equal(por("Sem Número Válido")[0]?.digitos, "", "número inválido aparece, mas sem dígitos");
  assert.equal(r.repetidos, 1, "o número repetido entra uma vez só");
  assert.equal(por("Repetido").length, 0);
  assert.equal(por("Gringo")[0]?.digitos, "13055551234", "número internacional");
});

test("a busca filtra enquanto digita: sem acento, em qualquer parte do nome e pelo número", () => {
  const { contatos } = lerVcf(VCF);
  const nomes = (b: string) => filtrarContatos(contatos, b).map((c) => c.nome);
  assert.equal(filtrarContatos(contatos, "").length, contatos.length, "vazio mostra todos");
  assert.deepEqual([...new Set(nomes("jo"))].sort((a, b) => a.localeCompare(b)), ["João da Silva", "José Ávila"]);
  assert.deepEqual([...new Set(nomes("joa"))], ["João da Silva"]);
  assert.deepEqual([...new Set(nomes("avila"))], ["José Ávila"], "sem acento acha 'Ávila'");
  assert.deepEqual([...new Set(nomes("SILVA"))], ["João da Silva"], "maiúsculas");
  assert.deepEqual([...new Set(nomes("99876"))], ["Maria Souza"], "pelo número");
  assert.deepEqual(nomes("zzz"), []);
  assert.equal(semAcento("  AÇÃO "), "acao");
});

test("seletor do Android: nome e telefones viram linhas; salva só os números válidos no formato Nome; telefone", () => {
  const { contatos } = deSeletor([{ name: ["Ana; Paula\nTeste"], tel: ["(11) 91111-2222", "abc"] }, { name: [], tel: ["(21) 92222-3333"] }]);
  assert.equal(contatos.length, 3);
  const linhas = linhasParaSalvar(contatos);
  assert.equal(linhas.length, 2, "o 'abc' não é válido");
  assert.ok(linhas.includes("Ana Paula Teste; +5511911112222"), "nome sem ';' nem quebra de linha");
  assert.ok(linhas.includes("; +5521922223333"), "contato sem nome continua entrando");
});
