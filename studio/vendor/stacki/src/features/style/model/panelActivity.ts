
let asleep = false;
const owed = new Set<() => void>();

export function sleepStylePanel(): void {
  asleep = true;
}

export function wakeStylePanel(): void {
  asleep = false;
  const due = [...owed];
  owed.clear();
  for (const listener of due) {
    listener();
  }
}

export function stylePanelAwake(): boolean {
  return !asleep;
}

export function whileAwake(listener: () => void): () => void {
  return () => {
    if (asleep) {
      owed.add(listener);
      return;
    }
    listener();
  };
}

export function forgetOwed(listener: () => void): void {
  owed.delete(listener);
}
