/** L'app per Windows (Electron) espone questi comandi; nel browser non esistono. */
export interface DesktopBridge {
  quit(): void;
  setFullscreen(on: boolean): void;
  isFullscreen(): Promise<boolean>;
  onFullscreen(cb: (on: boolean) => void): () => void;
  /** Discord Rich Presence (dall'app 1.1.0 in poi). */
  setPresence?(a: Presence | null): void;
}

export interface Presence {
  details: string;
  state?: string;
  startTimestamp?: number;
  partySize?: number;
  partyMax?: number;
}

export const desktop: DesktopBridge | undefined = (window as unknown as { piattoleDesktop?: DesktopBridge }).piattoleDesktop;
