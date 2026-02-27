import { vi } from 'vitest';

// $app/navigation mocks
export const goto = vi.fn();
export const invalidate = vi.fn();
export const invalidateAll = vi.fn();
export const beforeNavigate = vi.fn();
export const afterNavigate = vi.fn();

// $app/environment mocks
export const browser = true;
export const dev = true;
export const building = false;
export const version = 'test';
