// Menu e rotas do módulo SDR (decisão #256): cadeados e redirecionamentos.
import test from "node:test";
import assert from "node:assert/strict";
import { menuDoCargo, menuSdr, rotaPermitida, telaInicial } from "../lib/menu";

const tudo = { principal: true, sdr: true };
const semSdr = { principal: true, sdr: false };
const soSdr = { principal: false, sdr: true };
const nada = { principal: false, sdr: false };
const perm = ["leads", "sdr"];

test("sem SDR contratado: item SDR com cadeado, mas abre (tela de contratação)", () => {
  const sdr = menuDoCargo("ADMIN_EMPRESA", undefined, semSdr).find((i) => i.href === "/sdr")!;
  assert.equal(sdr.bloqueado, true);
  assert.equal(rotaPermitida("ADMIN_EMPRESA", "/sdr", undefined, semSdr), true);
  assert.equal(rotaPermitida("ADMIN_EMPRESA", "/sdr/scripts", undefined, semSdr), false);
});

test("com tudo em dia nada fica bloqueado", () => {
  assert.ok(menuDoCargo("ADMIN_EMPRESA", undefined, tudo).every((i) => !i.bloqueado));
  assert.equal(rotaPermitida("ADMIN_EMPRESA", "/sdr/scripts", undefined, tudo), true);
});

test("só SDR: demais telas bloqueadas, Segurança e Ajuda liberadas", () => {
  const m = menuDoCargo("ADMIN_EMPRESA", undefined, soSdr);
  assert.equal(m.find((i) => i.href === "/usuarios")!.bloqueado, true);
  assert.equal(rotaPermitida("ADMIN_EMPRESA", "/usuarios", undefined, soSdr), false);
  assert.equal(rotaPermitida("ADMIN_EMPRESA", "/sdr/acoes", undefined, soSdr), true);
  assert.equal(telaInicial(soSdr), "/sdr");
  assert.equal(telaInicial(tudo), "/dashboard");
});

test("nenhum acesso: SDR e demais bloqueados", () => {
  assert.equal(rotaPermitida("ADMIN_EMPRESA", "/sdr/leads", undefined, nada), false);
  assert.equal(rotaPermitida("ADMIN_EMPRESA", "/usuarios", undefined, nada), false);
});

test("Usuário só vê o SDR se o Admin liberou a permissão", () => {
  assert.equal(rotaPermitida("USUARIO", "/sdr", ["leads"], tudo), false);
  assert.equal(rotaPermitida("USUARIO", "/sdr", perm, tudo), true);
  assert.ok(!menuDoCargo("USUARIO", ["leads"], tudo).some((i) => i.href === "/sdr"));
});

test("Super Admin não usa o SDR; a Roleta SDR deixou de existir (v1.132.0)", () => {
  assert.equal(rotaPermitida("SUPERADMIN", "/sdr", undefined, tudo), false);
  assert.deepEqual(menuSdr("SUPERADMIN"), []);
  assert.ok(!menuSdr("ADMIN_EMPRESA").some((i) => i.href === "/sdr/roleta"));
  assert.ok(!menuSdr("USUARIO").some((i) => i.href === "/sdr/roleta"));
});

test("sem informação de acesso nada é bloqueado (compatibilidade)", () => {
  assert.ok(menuDoCargo("USUARIO", ["leads"]).every((i) => !i.bloqueado));
});
