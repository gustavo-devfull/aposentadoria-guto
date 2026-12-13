// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn(), signIn: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((url: string) => { throw new Error(`redirect:${url}`); }) }));
const { auth, signIn } = await import("@/auth");
const { default: Home } = await import("@/app/page");

const renderHome = async (error?: string) => render(await Home({ searchParams: Promise.resolve({ error }) }));

beforeEach(() => vi.mocked(auth).mockReset().mockResolvedValue(null as never));

describe("Página de login", () => {
  it("só oferece Entrar com Google: sem campo de e-mail nem link por e-mail", async () => {
    await renderHome();
    expect(screen.getByRole("button", { name: "Entrar com Google" })).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/link por e-mail/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Acesso para usuários cadastrados/)).toBeInTheDocument();
  });
  it("o botão inicia o login pelo Google e volta para o dashboard", async () => {
    await renderHome();
    await userEvent.click(screen.getByRole("button", { name: "Entrar com Google" }));
    await waitFor(() => expect(signIn).toHaveBeenCalledWith("google", { redirectTo: "/dashboard" }));
  });
  it("conta não cadastrada: mostra o aviso", async () => {
    await renderHome("AccessDenied");
    expect(screen.getByRole("alert")).toHaveTextContent("Esta conta Google não está cadastrada.");
  });
  it("sem erro, sem aviso", async () => {
    await renderHome();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
  it("já logado vai direto para o dashboard", async () => {
    vi.mocked(auth).mockResolvedValue({ user: { id: "u1" } } as never);
    await expect(renderHome()).rejects.toThrow("redirect:/dashboard");
  });
});
