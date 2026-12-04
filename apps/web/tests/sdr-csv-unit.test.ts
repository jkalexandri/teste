// Exportação CSV do SDR (decisão #270): campo protegido contra fórmula e filtro compartilhado com a tela.
import { test } from "node:test";
import assert from "node:assert/strict";
import { campoCsv, lerFiltro, whereLeads } from "../lib/sdr-leads-filtro";

test("campo de CSV: aspas duplicadas e proteção contra fórmula de planilha", () => {
  assert.equal(campoCsv('Ana "A"'), '"Ana ""A"""');
  assert.equal(campoCsv("=1+1"), `"'=1+1"`);
  assert.equal(campoCsv("+55 11"), `"'+55 11"`);
  assert.equal(campoCsv("@cmd"), `"'@cmd"`);
  assert.equal(campoCsv(null), '""');
  assert.equal(campoCsv(3), '"3"');
});

test("filtro: status inválido é ignorado e o membro não filtra por responsável", () => {
  assert.equal(lerFiltro({ status: "XYZ" }, true).status, "");
  assert.equal(lerFiltro({ status: "COMPROU" }, true).status, "COMPROU");
  assert.equal(lerFiltro({ resp: "u1" }, false).resp, "");
  assert.equal(lerFiltro({ resp: "u1" }, true).resp, "u1");
});

test("where: membro só vê os dele; dono vê a conta toda", () => {
  const f = lerFiltro({}, false);
  assert.equal((whereLeads(f, { empresaId: "e", usuarioId: "m", dono: false }) as { usuarioId?: string }).usuarioId, "m");
  assert.equal((whereLeads(f, { empresaId: "e", usuarioId: "d", dono: true }) as { usuarioId?: string }).usuarioId, undefined);
});
