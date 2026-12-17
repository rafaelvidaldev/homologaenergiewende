import { describe, expect, it } from 'vitest';
import { extrairCoordenadasDeTexto } from '../coordenadas';

describe('extrairCoordenadasDeTexto', () => {
  it('extrai coordenadas separadas por vírgula', () => {
    expect(extrairCoordenadasDeTexto('-27.008000, -51.152000')).toEqual({
      latitude: -27.008,
      longitude: -51.152,
    });
  });

  it('extrai coordenadas de link do Google Maps com ?q=', () => {
    expect(
      extrairCoordenadasDeTexto('https://maps.google.com/?q=-27.008123,-51.152456'),
    ).toEqual({
      latitude: -27.008123,
      longitude: -51.152456,
    });
  });

  it('extrai coordenadas de link do Google Maps com !3d e !4d', () => {
    expect(
      extrairCoordenadasDeTexto(
        'https://www.google.com/maps/place/Videira/@-27.001,-51.151,15z/data=!3m1!4b1!4m6!3m5!1s0x0!8m2!3d-27.008612!4d-51.151834',
      ),
    ).toEqual({
      latitude: -27.008612,
      longitude: -51.151834,
    });
  });

  it('retorna null para texto inválido', () => {
    expect(extrairCoordenadasDeTexto('Videira SC')).toBeNull();
  });
});
