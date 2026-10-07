export type PackageMeasurements = {
    altura: number;
    peso: number;
    largura: number;
    comprimento: number;
};

const positiveNumber = (value: unknown): number | null => {
    const parsed = Number(String(value ?? '').trim().replace(',', '.'));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export function parsePackageMeasurements(values: Record<keyof PackageMeasurements, unknown>): PackageMeasurements | null {
    const altura = positiveNumber(values.altura);
    const peso = positiveNumber(values.peso);
    const largura = positiveNumber(values.largura);
    const comprimento = positiveNumber(values.comprimento);
    if (altura === null || peso === null || largura === null || comprimento === null) return null;
    return { altura, peso, largura, comprimento };
}
