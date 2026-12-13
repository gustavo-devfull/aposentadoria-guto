// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const nav = { path: "/", search: "" };
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
const { AppNav } = await import("@/components/app-nav");

const go = (path: string, search = "") => { nav.path = path; nav.search = search; render(<AppNav />); };
const current = () => screen.getByRole("link", { current: "page" });

beforeEach(() => { nav.path = "/"; nav.search = ""; });

describe("AppNav", () => {
  it("não aparece na página inicial", () => {
    go("/");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
  it("destaca a página atual", () => {
    go("/comparar");
    expect(current()).toHaveTextContent("Comparar");
    expect(screen.getAllByRole("link")).toHaveLength(4);
  });
  it("em /demo os links trocam de visão e o destaque segue ?view", () => {
    go("/demo", "view=mes");
    expect(current()).toHaveTextContent("Mês a mês");
    expect(screen.getByRole("link", { name: "Simulador" })).toHaveAttribute("href", "/demo?view=simulador");
    expect(screen.getByRole("link", { name: "Meu plano" })).toHaveAttribute("href", "/demo");
  });
  it("em /demo sem view, 'Meu plano' é a atual", () => {
    go("/demo");
    expect(current()).toHaveTextContent("Meu plano");
  });
});
