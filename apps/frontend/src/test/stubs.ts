const globals = new Map<string, PropertyDescriptor | undefined>();
const environment = new Map<string, string | undefined>();

export function stubGlobal(key: string, value: unknown): void {
  if (!globals.has(key)) globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
}

export function unstubAllGlobals(): void {
  for (const [key, descriptor] of globals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  globals.clear();
}

export function stubEnv(key: string, value: string): void {
  if (!environment.has(key)) environment.set(key, process.env[key]);
  process.env[key] = value;
}

export function unstubAllEnvs(): void {
  for (const [key, previous] of environment) {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  }
  environment.clear();
}
