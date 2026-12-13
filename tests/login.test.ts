import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { loginErrorMessage } from "@/lib/login";

const client = new PGlite();
const db = drizzle(client, { schema });
vi.mock("@/db", () => ({ getDb: () => db }));

// Captura a configuração que auth.ts entrega ao NextAuth, sem subir o Auth.js de verdade.
const captured = vi.hoisted(() => ({ config: undefined as unknown, auth: undefined as unknown }));
vi.mock("next-auth", () => ({
  default: (config: unknown) => {
    captured.config = config;
    captured.auth = vi.fn();
    return { handlers: {}, auth: captured.auth, signIn: vi.fn(), signOut: vi.fn() };
  },
}));
vi.mock("next-auth/providers/google", () => ({ default: (opts: object) => ({ id: "google", ...opts }) }));
vi.mock("@auth/drizzle-adapter", () => ({ DrizzleAdapter: () => ({}) }));

const { isRegisteredEmail } = await import("@/db/queries/users");
const { requireUserId } = await import("@/auth");
const sessionAuth = captured.auth as ReturnType<typeof vi.fn>;
type Config = {
    providers: { id: string; allowDangerousEmailAccountLinking?: boolean }[];
    pages: { signIn: string; error: string };
    callbacks: {
      signIn: (p: { user: { email?: string | null }; profile?: { email?: string | null } }) => Promise<boolean>;
      session: (p: { session: { user: { id?: string } }; user: { id: string } }) => { user: { id?: string } };
    };
};
const config = (captured.config as () => Config)();

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "db/migrations" });
  await db.insert(schema.users).values({ id: "u1", email: "Guto@Gmail.com" });
});

describe("isRegisteredEmail", () => {
  it("encontra o e-mail cadastrado sem diferenciar maiúsculas nem espaços", async () => {
    expect(await isRegisteredEmail("guto@gmail.com")).toBe(true);
    expect(await isRegisteredEmail("  GUTO@gmail.com ")).toBe(true);
  });
  it("e-mail desconhecido, vazio ou ausente não está cadastrado", async () => {
    for (const e of ["outro@gmail.com", "", "   ", null, undefined]) expect(await isRegisteredEmail(e)).toBe(false);
  });
  it("não aceita curingas de LIKE nem parte do e-mail", async () => {
    expect(await isRegisteredEmail("%@gmail.com")).toBe(false);
    expect(await isRegisteredEmail("guto@gmail")).toBe(false);
  });
});

describe("configuração do login", () => {
  it("só há o provedor Google", () => {
    expect(config.providers.map((p) => p.id)).toEqual(["google"]);
  });
  it("conta Google liga ao usuário já cadastrado com o mesmo e-mail (ex.: quem usava link por e-mail)", () => {
    expect(config.providers[0]!.allowDangerousEmailAccountLinking).toBe(true);
  });
  it("login e erros de login voltam para a página inicial", () => {
    expect(config.pages).toMatchObject({ signIn: "/", error: "/" });
  });
  it("usuário cadastrado entra; não cadastrado é recusado (o login não cria contas)", async () => {
    expect(await config.callbacks.signIn({ user: { email: "guto@gmail.com" }, profile: { email: "guto@gmail.com" } })).toBe(true);
    expect(await config.callbacks.signIn({ user: { email: "novo@gmail.com" }, profile: { email: "novo@gmail.com" } })).toBe(false);
    expect(await config.callbacks.signIn({ user: {}, profile: {} })).toBe(false);
  });
  it("o login não cria usuário quando é recusado", async () => {
    await config.callbacks.signIn({ user: { email: "novo@gmail.com" } });
    expect(await db.select().from(schema.users)).toHaveLength(1);
  });
});

describe("sessão", () => {
  it("a sessão carrega o id do usuário do banco", () => {
    expect(config.callbacks.session({ session: { user: {} }, user: { id: "u1" } }).user.id).toBe("u1");
  });
  it("requireUserId devolve o id logado ou avisa que a sessão expirou", async () => {
    sessionAuth.mockResolvedValueOnce({ user: { id: "u1" } });
    expect(await requireUserId()).toBe("u1");
    sessionAuth.mockResolvedValueOnce(null);
    await expect(requireUserId()).rejects.toThrow("Sua sessão expirou. Entre novamente.");
  });
});

describe("mensagem de erro do login", () => {
  it("sem erro, nenhuma mensagem", () => expect(loginErrorMessage(undefined)).toBeNull());
  it("conta não cadastrada", () => expect(loginErrorMessage("AccessDenied")).toMatch(/não está cadastrada/));
  it("outros erros: mensagem genérica, sem detalhes técnicos", () => {
    expect(loginErrorMessage("OAuthCallbackError")).toBe("Não foi possível entrar. Tente novamente.");
    expect(loginErrorMessage("Configuration")).toBe("Não foi possível entrar. Tente novamente.");
  });
});
