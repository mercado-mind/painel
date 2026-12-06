/**
 * Mercado Mind · agenda do Kaue para a IA do atendimento (Google Meet da cadência).
 * Publicar como App da Web: Executar como "Eu", Quem tem acesso "Qualquer pessoa".
 * Serviços: adicionar "Google Calendar API" (Calendar).
 * Propriedades do script: SEGREDO = a mesma frase de SDR_AGENDA_GOOGLE_SECRET no Railway.
 */
const CAL = 'primary';
const TZ = 'America/Sao_Paulo';

function doPost(e) {
  let b = {};
  try { b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return out({ ok: false, erro: 'json' }); }
  const segredo = PropertiesService.getScriptProperties().getProperty('SEGREDO');
  if (!segredo || b.secret !== segredo) return out({ ok: false, erro: 'segredo' });
  try {
    if (b.action === 'livres') return out(livres(b));
    if (b.action === 'marcar') return out(marcar(b));
    if (b.action === 'convidar') return out(convidar(b));
    if (b.action === 'mover') return out(mover(b));
    if (b.action === 'cancelar') return out(cancelar(b));
    if (b.action === 'eventos') return out(eventos(b));
    return out({ ok: false, erro: 'acao' });
  } catch (err) { return out({ ok: false, erro: String(err).slice(0, 200) }); }
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function ocupados(ini, fim) {
  const r = Calendar.Freebusy.query({ timeMin: ini.toISOString(), timeMax: fim.toISOString(), timeZone: TZ, items: [{ id: CAL }] });
  return (r.calendars[CAL].busy || []).map(function (x) { return [new Date(x.start).getTime(), new Date(x.end).getTime()]; });
}

function grade(b) {
  const r = [], dur = b.duracao || 30, passo = b.passo || 30;
  const a = (b.ini || '08:30').split(':').map(Number), z = (b.fim || '17:00').split(':').map(Number);
  const almoco = b.almoco || ['12:00', '13:00'];
  for (let m = a[0] * 60 + a[1]; m + dur <= z[0] * 60 + z[1]; m += passo) {
    const hm = ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2);
    const fimHm = ('0' + Math.floor((m + dur) / 60)).slice(-2) + ':' + ('0' + ((m + dur) % 60)).slice(-2);
    if (hm < almoco[1] && fimHm > almoco[0]) continue;
    r.push(hm);
  }
  return r;
}

function livres(b) {
  const desde = new Date(b.desde || Date.now()), ate = new Date(desde.getTime() + (b.dias || 6) * 86400000);
  const busy = ocupados(desde, ate), dur = (b.duracao || 30) * 60000, slots = [];
  for (let d = new Date(desde.getTime()); d < ate; d = new Date(d.getTime() + 86400000)) {
    const dow = Number(Utilities.formatDate(d, TZ, 'u')); // 1 = segunda ... 7 = domingo
    if (dow > 5) continue;
    const dia = Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
    grade(b).forEach(function (hm) {
      const ini = new Date(dia + 'T' + hm + ':00-03:00').getTime(), fim = ini + dur;
      if (ini < desde.getTime()) return;
      if (busy.some(function (x) { return ini < x[1] && fim > x[0]; })) return;
      slots.push(new Date(ini).toISOString());
    });
  }
  return { ok: true, slots: slots };
}

function marcar(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ini = new Date(b.inicio), fim = new Date(ini.getTime() + (b.duracao || 30) * 60000);
    if (ocupados(ini, fim).length) return { ok: false, erro: 'ocupado' };
    const ev = {
      summary: b.titulo || 'Análise de publicidade (Mercado Mind)',
      description: b.descricao || '',
      start: { dateTime: ini.toISOString(), timeZone: TZ },
      end: { dateTime: fim.toISOString(), timeZone: TZ },
      attendees: b.email ? [{ email: b.email }] : [],
    };
    if (!b.semMeet) ev.conferenceData = { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } };
    const r = Calendar.Events.insert(ev, CAL, { conferenceDataVersion: 1, sendUpdates: b.email ? 'all' : 'none' });
    const video = ((r.conferenceData && r.conferenceData.entryPoints) || []).filter(function (x) { return x.entryPointType === 'video'; })[0];
    return { ok: true, id: r.id, link: r.hangoutLink || (video && video.uri) || null };
  } finally { lock.releaseLock(); }
}

function convidar(b) {
  const ev = Calendar.Events.get(CAL, b.id);
  const lista = ev.attendees || [];
  if (!lista.some(function (x) { return x.email === b.email; })) lista.push({ email: b.email });
  Calendar.Events.patch({ attendees: lista }, CAL, b.id, { sendUpdates: 'all' });
  return { ok: true };
}

/** Remarcação: muda o horário do MESMO evento (mantém o link do Meet e avisa o convidado). Ignora o próprio evento na checagem de ocupado. */
function mover(b) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const atual = Calendar.Events.get(CAL, b.id);
    const ini = new Date(b.inicio), fim = new Date(ini.getTime() + (b.duracao || 30) * 60000);
    const aS = new Date(atual.start.dateTime).getTime(), aE = new Date(atual.end.dateTime).getTime();
    const outros = ocupados(ini, fim).filter(function (x) { return !(x[0] >= aS && x[1] <= aE); });
    if (outros.length) return { ok: false, erro: 'ocupado' };
    Calendar.Events.patch({ start: { dateTime: ini.toISOString(), timeZone: TZ }, end: { dateTime: fim.toISOString(), timeZone: TZ } }, CAL, b.id, { sendUpdates: 'all' });
    const r = Calendar.Events.get(CAL, b.id);
    return { ok: true, id: b.id, link: r.hangoutLink || null };
  } finally { lock.releaseLock(); }
}

/** Tira o evento da agenda (troca de ligação para Meet, ou lead desmarcou). */
function cancelar(b) {
  try { Calendar.Events.remove(CAL, b.id, { sendUpdates: 'all' }); } catch (err) { /* já não existe */ }
  return { ok: true };
}

/** Rode uma vez pelo editor (botão Executar) para autorizar a agenda e conferir os horários livres no log. */
function testar() { Logger.log(JSON.stringify(livres({ desde: new Date().toISOString(), dias: 3 }))); }

/** 06/12: eventos da agenda num período (para o assistente do Kaue ver conflitos e o dia). Só leitura. */
function eventos(b) {
  const desde = new Date(b.desde || Date.now()), ate = new Date(b.ate || (desde.getTime() + 2 * 86400000));
  const r = Calendar.Events.list(CAL, { timeMin: desde.toISOString(), timeMax: ate.toISOString(), singleEvents: true, orderBy: 'startTime', maxResults: 100 });
  const lista = (r.items || []).filter(function (x) { return x.status !== 'cancelled'; }).map(function (x) {
    return { titulo: x.summary || '(sem título)', inicio: (x.start && (x.start.dateTime || x.start.date)) || '', fim: (x.end && (x.end.dateTime || x.end.date)) || '',
      criador: (x.creator && x.creator.email) || '', convidados: (x.attendees || []).map(function (a) { return a.email + ':' + a.responseStatus; }).slice(0, 10), meet: x.hangoutLink || '' };
  });
  return { ok: true, eventos: lista };
}
