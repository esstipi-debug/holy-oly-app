import { describe, it, expect, afterEach } from "vitest";
import i18n from "../i18n";
import { LocalRepository } from "./LocalRepository";
import { MemStorage } from "../test-utils/MemStorage";

/** The demo seeds its competition names in the ACTIVE language, and an already-seeded browser that
 *  opens in another language gets the seed's own names relocalized (user-typed names untouched). */
describe("LocalRepository seed language", () => {
  afterEach(async () => { await i18n.changeLanguage("es-419"); });

  it("seeds English competition names under an English UI", async () => {
    await i18n.changeLanguage("en");
    const repo = new LocalRepository(new MemStorage());
    repo.init();
    expect((await repo.getComps("mv"))[0]?.name).toBe("Nationals");
    expect((await repo.getPlan("kv"))?.comps[0]?.name).toBe("South American Championships");
  });

  it("keeps the Spanish names in es-419 / es-AR (unchanged default)", async () => {
    const repo = new LocalRepository(new MemStorage());
    repo.init();
    expect((await repo.getComps("mv"))[0]?.name).toBe("Nacional");
  });

  it("relocalizes only the seed's own names when the same browser reopens in another language", async () => {
    const store = new MemStorage();
    new LocalRepository(store).init(); // seeded in es-419
    const repo = new LocalRepository(store);
    await repo.setComps("sm", [{ name: "Mi torneo", week: 5 }, { name: "Nacional", week: 12 }]);
    await i18n.changeLanguage("en");
    repo.init();
    expect((await repo.getComps("mv"))[0]?.name).toBe("Nationals");
    expect((await repo.getComps("sm")).map((c) => c.name)).toEqual(["Mi torneo", "Nationals"]);
  });
});
