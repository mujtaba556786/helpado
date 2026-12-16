import '@testing-library/jest-dom/vitest';

// recharts' ResponsiveContainer needs ResizeObserver, which jsdom lacks.
if (!(globalThis as any).ResizeObserver) {
  (globalThis as any).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}
