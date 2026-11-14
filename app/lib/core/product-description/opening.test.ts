import { describe, expect, it } from "vitest";
import { checkDescriptionOpening } from "./opening";
it("opening", () => {
  const r = checkDescriptionOpening(
    "Men's waterproof trail running shoe. 268 g, breathable mesh upper, slim fit for hiking.",
    "Acme Speedgoat 5 Trail Shoe",
    "Acme",
  );
  expect(r.passes).toBe(true);
});
