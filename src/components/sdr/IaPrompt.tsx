export function IaPrompt({ prompt, conhecimento }: { prompt: string; conhecimento: string[] }) {
  return <div className="space-y-4">
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-1 text-sm font-bold text-slate-900">O prompt que ela segue (completo)</div>
      <p className="mb-2 text-xs text-slate-500">É o texto exato enviado à IA em cada resposta. Mudou aqui só por código, com PR e a sua aprovação.</p>
      <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 font-sans text-xs text-slate-800">{prompt}</pre>
    </div>
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-1 text-sm font-bold text-slate-900">Conhecimento fixo</div>
      <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700">{conhecimento.map((c) => <li key={c}>{c}</li>)}</ul>
    </div>
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-1 text-sm font-bold text-slate-900">De onde ela busca dados (só leitura)</div>
      <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700">
        <li>DataCrazy, card do lead: o que ele preencheu no formulário/quiz (campos adicionais), etiquetas, origem, notas e etapa do negócio (em andamento, ganho ou perdido). Telefone e e-mail não vão para a IA.</li>
        <li>Painel, aba do lead: as 10 perguntas de qualificação respondidas em ligação.</li>
        <li>Agenda de ligações: se o lead já tem ligação marcada (e quando).</li>
        <li>WhatsApp (DataCrazy): as últimas 14 mensagens da conversa, rotuladas como lead, Henrique/humano, template/fluxo ou IA.</li>
        <li>Ela não acessa o cérebro (Obsidian), financeiro, outros leads nem outros clientes.</li>
      </ul>
    </div>
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-1 text-sm font-bold text-slate-900">Quando ela fica quieta (para não brigar com os templates)</div>
      <ul className="list-disc space-y-1 pl-4 text-xs text-slate-700">
        <li>O último a falar não foi o lead, ou a mensagem é a resposta de um botão de horário (a agenda por botões cuida).</li>
        <li>O Henrique ou um fluxo falou nas últimas 3 h (fora do modo teste).</li>
        <li>Lead já cliente (negócio ganho) ou com negócio só perdido: atendimento humano.</li>
        <li>Ligação já marcada e o lead só respondeu “ok/valeu”.</li>
        <li>Etiqueta “Não contatar” ou “Presencial 100k+”, lead que disse “sem interesse”, ou 10 respostas já dadas.</li>
        <li>Imagem ou arquivo sem texto: deixa para o Henrique. Áudio: pede para escrever (ainda não transcreve).</li>
      </ul>
    </div>
  </div>;
}
