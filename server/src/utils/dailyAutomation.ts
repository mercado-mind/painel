const SAO_PAULO_TIME_ZONE = 'America/Sao_Paulo';

export function isSundayInSaoPaulo(date = new Date()): boolean {
    const weekday = new Intl.DateTimeFormat('en-US', {
        timeZone: SAO_PAULO_TIME_ZONE,
        weekday: 'long',
    }).format(date);
    return weekday === 'Sunday';
}
