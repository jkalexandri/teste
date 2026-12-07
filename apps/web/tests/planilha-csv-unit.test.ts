// Módulo 5 (M3): CSV do Excel do Windows (Windows-1252 ou UTF-16) não pode estragar os acentos.
// Uso: npx tsx --test apps/web/tests/planilha-csv-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodificarTexto, lerCsv, lerTabela } from "../lib/planilha";

const latin1 = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0) & 0xff));

test("UTF-8 continua igual", () => {
  assert.equal(decodificarTexto(new TextEncoder().encode("Nome;Telefone\nJoão;11987654321")), "Nome;Telefone\nJoão;11987654321");
});
test("Windows-1252 (Excel do Windows) mantém os acentos", () => {
  const t = decodificarTexto(latin1("Nome;Telefone\nJoão;11987654321\nConceição;11987654322"));
  const r = lerTabela(lerCsv(t));
  assert.deepEqual(r.linhas.map((l) => l.nome), ["João", "Conceição"]);
});
test("UTF-16 com marca (BOM) é lido", () => {
  const txt = "Nome;Telefone\nZé;11987654321";
  const bytes = new Uint8Array(2 + txt.length * 2);
  bytes[0] = 0xff; bytes[1] = 0xfe;
  for (let i = 0; i < txt.length; i++) { bytes[2 + i * 2] = txt.charCodeAt(i) & 0xff; bytes[3 + i * 2] = txt.charCodeAt(i) >> 8; }
  assert.equal(lerTabela(lerCsv(decodificarTexto(bytes))).linhas[0]?.nome, "Zé");
});
test("arquivo vazio não quebra", () => {
  assert.equal(decodificarTexto(new Uint8Array()), "");
});
