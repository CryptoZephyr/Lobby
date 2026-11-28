// Minimal in-memory private state provider. The member secret itself is kept by the app (localStorage)
// and handed to each call; nothing here needs to persist.
export function memoryPrivateState() {
  const states = new Map<string, unknown>();
  const keys = new Map<string, unknown>();
  const scoped = (addr: string) => ({
    get: async (id: string) => states.get(`${addr}:${id}`) ?? null,
    set: async (id: string, v: unknown) => { states.set(`${addr}:${id}`, v); },
    remove: async (id: string) => { states.delete(`${addr}:${id}`); },
    clear: async () => { for (const k of [...states.keys()]) if (k.startsWith(`${addr}:`)) states.delete(k); },
    getSigningKey: async () => keys.get(addr) ?? null,
    setSigningKey: async (k: unknown) => { keys.set(addr, k); },
    removeSigningKey: async () => { keys.delete(addr); },
    clearSigningKeys: async () => { keys.delete(addr); },
  });
  let current = '';
  const base: any = {
    forContract: (addr: string) => scoped(addr),
    setContractAddress: (addr: string) => { current = addr; },
  };
  for (const m of ['get', 'set', 'remove', 'clear', 'getSigningKey', 'setSigningKey', 'removeSigningKey', 'clearSigningKeys'])
    base[m] = (...a: unknown[]) => (scoped(current) as any)[m](...a);
  return base;
}
