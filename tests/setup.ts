import { afterEach } from "vitest";

// Só carrega os matchers de DOM e a limpeza do RTL quando o arquivo roda em jsdom.
if (typeof window !== "undefined") {
  await import("@testing-library/jest-dom/vitest");
  const { cleanup } = await import("@testing-library/react");
  afterEach(() => cleanup());
  // Recharts (ResponsiveContainer) depende de ResizeObserver, que o jsdom não tem.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
