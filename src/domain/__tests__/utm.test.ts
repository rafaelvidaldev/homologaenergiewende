import { describe, expect, it } from 'vitest';
import {
  converterGdParaGms,
  converterLatLngParaUtm,
  formatarMetrosUtm,
  formatarUtmCompleto,
} from '../utm';

describe('utm (SIRGAS 2000)', () => {
  it('reproduz exatamente o padrão INPE/SIRGAS 2000 para (-27.0035934, -51.135585)', () => {
    const lat = -27.0035934;
    const lng = -51.135585;
    const utm = converterLatLngParaUtm(lat, lng);

    expect(utm.fuso).toBe(22);
    expect(utm.hemisferio).toBe('Sul');
    expect(utm.zonaCompleta).toBe('22S');
    expect(utm.datum).toBe('SIRGAS 2000');
    expect(formatarMetrosUtm(utm.easting)).toBe('486548.32887799');
    expect(utm.northing).toBeCloseTo(7013159.5286698, 4);
    expect(formatarMetrosUtm(utm.northing)).toMatch(/^7013159\.5286\d{3}$/);
    expect(converterGdParaGms(lng, 'lng')).toBe('O 51 8 8.106');
    expect(converterGdParaGms(lat, 'lat')).toBe('S 27 0 12.936');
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
