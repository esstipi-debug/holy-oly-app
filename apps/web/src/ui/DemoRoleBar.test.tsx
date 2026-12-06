import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DemoRoleBar } from "./DemoRoleBar";

describe("DemoRoleBar", () => {
  test("renders Coach and Athlete switcher with Coach active on /coach", () => {
    render(
      <MemoryRouter initialEntries={["/coach"]}>
        <DemoRoleBar />
      </MemoryRouter>,
    );

    const coachLink = screen.getByRole("link", { name: "Coach" });
    const athleteLink = screen.getByRole("link", { name: "Atleta" });

    expect(coachLink).toHaveAttribute("href", "/coach");
    expect(coachLink).toHaveAttribute("aria-current", "page");
    expect(athleteLink).toHaveAttribute("href", "/atleta");
    expect(athleteLink).not.toHaveAttribute("aria-current");
    expect(screen.queryByRole("link", { name: /Inicio/i })).not.toBeInTheDocument();
  });

  test("marks Athlete active on /atleta routes", () => {
    render(
      <MemoryRouter initialEntries={["/atleta/progreso"]}>
        <DemoRoleBar />
      </MemoryRouter>,
    );

    const coachLink = screen.getByRole("link", { name: "Coach" });
    const athleteLink = screen.getByRole("link", { name: "Atleta" });

    expect(athleteLink).toHaveAttribute("aria-current", "page");
    expect(coachLink).not.toHaveAttribute("aria-current");
  });

  test("renders landing back-link when landingUrl is provided", () => {
    render(
      <MemoryRouter initialEntries={["/coach"]}>
        <DemoRoleBar landingUrl="/holy-oly-app/" />
      </MemoryRouter>,
    );

    const landingLink = screen.getByRole("link", { name: /Inicio/i });
    expect(landingLink).toHaveAttribute("href", "/holy-oly-app/");
  });
});
