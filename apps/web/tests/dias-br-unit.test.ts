// Dias no horário de Brasília (Módulo 3, M3 e M5 — decisão #276). Rodar: cd apps/web && node_modules/.bin/tsx --test tests/dias-br-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { dataBR, diasAteBR, inicioDoDiaBR } from "../lib/dias-br";

test("dataBR: depois das 21h de Brasília ainda é o mesmo dia (em UTC já seria o seguinte)", () => {
  assert.equal(dataBR(new Date("2026-12-04T23:30:00-03:00")), "2026-12-04"); // 02:30 UTC do dia 05
  assert.equal(dataBR(new Date("2026-12-05T00:10:00-03:00")), "2026-12-05");
});

test("diasAteBR conta dias de calendário de Brasília, mesmo perto da meia-noite", () => {
  const venc = new Date("2026-12-07T23:59:59-03:00"); // vence dia 7
  assert.equal(diasAteBR(venc, new Date("2026-12-04T22:00:00-03:00")), 3); // 01:00 UTC do dia 5: antes dava 2
  assert.equal(diasAteBR(venc, new Date("2026-12-04T03:00:00-03:00")), 3);
  assert.equal(diasAteBR(venc, new Date("2026-12-07T10:00:00-03:00")), 0);
  assert.equal(diasAteBR(venc, new Date("2026-12-08T00:05:00-03:00")), -1);
});

test("inicioDoDiaBR é a meia-noite de Brasília", () => {
  assert.equal(inicioDoDiaBR(new Date("2026-12-04T23:30:00-03:00")).toISOString(), "2026-12-04T03:00:00.000Z");
});
