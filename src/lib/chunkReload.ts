/**
 * Depois de um deploy, uma aba aberta antes dele ainda aponta para os arquivos antigos
 * (assets com hash). Ao abrir uma tela carregada sob demanda (ex.: Publicidade), o navegador
 * pede um arquivo que não existe mais e a tela quebra. Aqui a página é recarregada uma vez,
 * no mesmo endereço, para buscar a versão nova.
 */
const CHAVE = "mm_chunk_reload_at";
const JANELA_MS = 30_000; // evita laço de recarga se o erro persistir

export function isChunkLoadError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message ?? err ?? "");
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|Failed to fetch dynamically|ChunkLoadError|Loading chunk .* failed|is not a valid JavaScript MIME type|Unable to preload CSS/i.test(msg);
}

/** Recarrega a página atual uma vez. Devolve false se já recarregou há pouco (aí mostra a tela de erro). */
export function reloadOnceForNewVersion(): boolean {
  try {
    const ultima = Number(sessionStorage.getItem(CHAVE) || 0);
    if (Date.now() - ultima < JANELA_MS) return false;
    sessionStorage.setItem(CHAVE, String(Date.now()));
  } catch {
    /* sem sessionStorage: recarrega mesmo assim */
  }
  window.location.reload();
  return true;
}

export function installChunkReloadHandler(): void {
  window.addEventListener("vite:preloadError", (event) => {
    if (reloadOnceForNewVersion()) event.preventDefault();
  });
}
