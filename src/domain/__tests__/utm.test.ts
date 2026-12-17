import { describe, expect, it } from 'vitest';
import { converterLatLngParaUtm, formatarUtmCompleto } from '../utm';

describe('utm (SIRGAS 2000)', () => {
  it('converte coordenadas de Videira/SC para Fuso 22 Sul (SIRGAS 2000)', () => {
    const utm = converterLatLngParaUtm(-27.0086, -51.1518);

    expect(utm.fuso).toBe(22);
    expect(utm.hemisferio).toBe('Sul');
    expect(utm.zonaCompleta).toBe('22S');
    expect(utm.datum).toBe('SIRGAS 2000');
    // Videira/SC está próxima ao meridiano central -51° -> Easting ~ 484.9 km, Northing ~ 7.012.3 km
    expect(utm.easting).toBeGreaterThan(484000);
    expect(utm.easting).toBeLessThan(486000);
    expect(utm.northing).toBeGreaterThan(7011000);
    expect(utm.northing).toBeLessThan(7014000);
  });

  it('formata texto UTM completo em português com metros e datum', () => {
    const utm = converterLatLngParaUtm(-27.0086, -51.1518);
    const texto = formatarUtmCompleto(utm);
    expect(texto).toContain('UTM X:');
    expect(texto).toContain('UTM Y:');
    expect(texto).toContain('Fuso 22 (Sul)');
    expect(texto).toContain('SIRGAS 2000');
  });
});
