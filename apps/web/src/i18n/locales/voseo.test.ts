import { describe, test, expect } from "vitest";

/**
 * The neutral es-419 base must stay "tú": voseo (tocá, llevás, elegí, podés…) belongs ONLY in the
 * es-AR overlay. Guards the rule from docs/domain + the i18n audit against a hardcoded-voseo string
 * being moved into the base catalog verbatim.
 */
const VOSEO =
  /\b(tocá|llevás|elegí|venís|mantenés|mirá|frenás|registrá|cuidá|bajá|priorizá|buscá|contáselo|aflojá|volvé|disfrutás|creá|elegís|vinculate|empezá|ajustá|respondés|entrenás|podés|tenés|querés|sabés|hacés|decidís|vos)\b/i;

const modules = import.meta.glob("./es-419/*.json", { eager: true }) as Record<string, { default: Record<string, unknown> }>;

function* strings(obj: Record<string, unknown>, prefix = ""): Generator<[string, string]> {
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === "string") yield [prefix + k, v];
    else if (v && typeof v === "object") yield* strings(v as Record<string, unknown>, `${prefix}${k}.`);
  }
}

describe("es-419 is neutral (no voseo)", () => {
  test("no voseo forms in any es-419 namespace", () => {
    const hits: string[] = [];
    for (const [path, mod] of Object.entries(modules)) {
      for (const [key, value] of strings(mod.default)) {
        const m = VOSEO.exec(value);
        if (m) hits.push(`${path}#${key}: "${m[0]}"`);
      }
    }
    expect(hits).toEqual([]);
  });
});
