import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { render, screen } from "@testing-library/react";
import i18n from "../../../i18n";
import { AtencionBlock } from "./AtencionBlock";

// The copy is voseo (Llevás / priorizá / cuentes…): voseo lives ONLY in the es-AR overlay, so the
// Spanish assertions run under es-AR (es-419 is the neutral "tú" base).
describe("AtencionBlock", () => {
  beforeAll(async () => { await i18n.changeLanguage("es-AR"); });
  afterAll(async () => { await i18n.changeLanguage("es-419"); });

  it("no renderiza nada sin heads-up", () => {
    const { container } = render(<AtencionBlock headsUp={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("warn: nombra el factor y la consecuencia, con acción presente", () => {
    render(<AtencionBlock headsUp={{ item: "sueno", days: 3, severity: "warn", alsoStreaking: [] }} />);
    expect(screen.getByText(/Llevás 3 días durmiendo mal/)).toBeInTheDocument();
    expect(screen.getByText(/recuperación caer/)).toBeInTheDocument();
    expect(screen.getByText(/priorizá descanso/)).toBeInTheDocument();
  });

  it("alert deriva al coach", () => {
    render(<AtencionBlock headsUp={{ item: "fatiga", days: 5, severity: "alert", alsoStreaking: [] }} />);
    expect(screen.getByText(/cuentes a tu coach/)).toBeInTheDocument();
  });

  it("dolor deriva al coach aún en warn (ítem sensible)", () => {
    render(<AtencionBlock headsUp={{ item: "dolor", days: 3, severity: "warn", alsoStreaking: [] }} />);
    expect(screen.getByText(/cuentes a tu coach/)).toBeInTheDocument();
  });
});
