/** Każda funkcja bota to osobny moduł; rdzeń tylko je rejestruje. */
export interface BotModule<TContext> {
  readonly name: string;
  register(context: TContext): void | Promise<void>;
}

export async function registerModules<T>(context: T, modules: BotModule<T>[]): Promise<void> {
  const names = new Set<string>();
  for (const module of modules) {
    if (names.has(module.name)) throw new Error(`Zduplikowany moduł: ${module.name}`);
    names.add(module.name);
    await module.register(context);
  }
}
