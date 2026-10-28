export const brasiliaDateTime = (date: string) => new Date(date).toLocaleString("pt-BR", {
  timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
});
