// Testes da Camada 6 (decisão #236): regras puras de alternância de imagens.
// Uso: npx tsx --test apps/web/tests/midia-unit.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_MIDIAS_EXTRAS, avisoPoucasMidias, candidatosMidia, ehImagemRodizio, escolherMidia, idsMidias } from "@filapro/db/src/midia";

const img = (id: string, hash = id, extra: object = {}) => ({ id, tipo: "image/png", tamanho: 1000, hash, ...extra });

test("só JPG e PNG de até 5 MB alternam", () => {
  assert.ok(ehImagemRodizio({ tipo: "image/jpeg", tamanho: 5 * 1024 * 1024 }));
  assert.ok(!ehImagemRodizio({ tipo: "image/jpeg", tamanho: 5 * 1024 * 1024 + 1 }));
  assert.ok(!ehImagemRodizio({ tipo: "application/pdf", tamanho: 10 }));
  assert.ok(!ehImagemRodizio({ tipo: "video/mp4", tamanho: 10 }));
});

test("o principal conta como a 1ª imagem e as extras vêm depois", () => {
  const pool = candidatosMidia(img("p"), [img("a"), img("b")], true);
  assert.deepEqual(pool.map((m) => m.id), ["p", "a", "b"]);
});

test("sem principal, as extras alternam; com a camada desligada vale só o principal", () => {
  assert.deepEqual(candidatosMidia(null, [img("a"), img("b")], true).map((m) => m.id), ["a", "b"]);
  assert.deepEqual(candidatosMidia(img("p"), [img("a")], false).map((m) => m.id), ["p"]);
  assert.deepEqual(candidatosMidia(null, [img("a")], false), []);
});

test("principal que não é imagem: não há rodízio, só ele é enviado", () => {
  const pdf = { id: "pdf", tipo: "application/pdf", tamanho: 10, hash: "x" };
  assert.deepEqual(candidatosMidia(pdf, [img("a")], true).map((m) => m.id), ["pdf"]);
});

test("imagens com o mesmo conteúdo (mesmo hash) contam uma vez; extras grandes ou de outro tipo são ignoradas; no máximo 4 extras", () => {
  assert.deepEqual(candidatosMidia(img("p", "h1"), [img("a", "h1"), img("b", "h2")], true).map((m) => m.id), ["p", "b"]);
  assert.deepEqual(candidatosMidia(img("p"), [img("g", "g", { tamanho: 6 * 1024 * 1024 })], true).map((m) => m.id), ["p"]);
  const muitas = Array.from({ length: 8 }, (_, i) => img(`e${i}`));
  assert.equal(candidatosMidia(img("p"), muitas, true).length, 1 + MAX_MIDIAS_EXTRAS);
});

test("sorteio nunca repete a imagem do lead anterior (com mais de uma) e sempre devolve alguma", () => {
  const pool = [img("a"), img("b"), img("c")];
  for (const anterior of ["a", "b", "c"]) for (const s of [0, 0.2, 0.5, 0.99, 1, NaN]) assert.notEqual(escolherMidia(pool, anterior, s)!.id, anterior);
  assert.equal(escolherMidia([img("a")], "a", 0.3)!.id, "a", "com 1 imagem só, repete (não há outra)");
  assert.equal(escolherMidia([], null, 0.3), null);
});

test("ids vindos da tela: texto ou objeto, sem repetidos e no máximo 4", () => {
  assert.deepEqual(idsMidias(["a", { id: "b" }, "a", "", null, { id: "c" }, "d", "e"]), ["a", "b", "c", "d"]);
  assert.deepEqual(idsMidias("x"), []);
});

test("aviso amarelo: 1 imagem para mais de 500 leads", () => {
  assert.ok(avisoPoucasMidias(1, 501));
  assert.ok(!avisoPoucasMidias(1, 500));
  assert.ok(!avisoPoucasMidias(2, 5000));
  assert.ok(!avisoPoucasMidias(0, 5000));
});
