import { expect, test } from "bun:test";
import { parsePackCode } from "./pack-code";

const ID = "8f3a1c2e-5b6d-4e7f-9a0b-1c2d3e4f5a6b";

test("a pasted code is trimmed and lower-cased", () => {
  expect(parsePackCode(`  ${ID.toUpperCase()}\n`)).toBe(ID);
});

test("quotes copied along with the code are dropped", () => {
  expect(parsePackCode(`"${ID}"`)).toBe(ID);
  expect(parsePackCode(`'${ID}'`)).toBe(ID);
});

test("anything that isn't a pack code is refused", () => {
  expect(parsePackCode("")).toBeNull();
  expect(parsePackCode("hello")).toBeNull();
  expect(parsePackCode(ID.slice(0, 30))).toBeNull();
  expect(parsePackCode(`${ID} ${ID}`)).toBeNull();
});
