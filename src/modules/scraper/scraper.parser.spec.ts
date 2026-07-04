import {
  parseArea,
  parseBrDateTime,
  parseBrMoney,
  parseDescription,
  parseDetailPage,
} from './scraper.parser';

describe('scraper.parser', () => {
  describe('parseBrMoney', () => {
    it('parses BR currency', () => {
      expect(parseBrMoney('R$ 1.064.267,70')).toBe(1064267.7);
      expect(parseBrMoney('945.448,54')).toBe(945448.54);
      expect(parseBrMoney('')).toBeNull();
      expect(parseBrMoney(null)).toBeNull();
    });
  });

  describe('parseArea', () => {
    it('parses dot-decimal areas from description', () => {
      expect(parseArea('111.70')).toBe(111.7);
      expect(parseArea('0.00')).toBe(0);
    });
    it('parses comma-decimal areas from the detail page', () => {
      expect(parseArea('76,32')).toBe(76.32);
    });
  });

  describe('parseBrDateTime', () => {
    it('parses date with time', () => {
      const d = parseBrDateTime('20/08/2026 às 10h00');
      expect(d?.toISOString()).toBe('2026-08-20T13:00:00.000Z'); // 10h BRT = 13h UTC
    });
    it('parses date without time', () => {
      expect(parseBrDateTime('20/08/2026')?.getUTCFullYear()).toBe(2026);
    });
    it('returns null on garbage', () => {
      expect(parseBrDateTime('n/a')).toBeNull();
    });
  });

  describe('parseDescription', () => {
    it('extracts type, areas and rooms from a real Caixa description', () => {
      const desc =
        'Casa, 111.70 de área total, 111.70 de área privativa, 300.00 de área do terreno,  1 qto(s), a.serv, WC, 1 sala(s), cozinha, 1 vaga(s) de garagem.';
      expect(parseDescription(desc)).toEqual({
        propertyType: 'Casa',
        totalArea: 111.7,
        privateArea: 111.7,
        landArea: 300,
        rooms: 1,
        parkingSpots: 1,
      });
    });

    it('handles a terreno with no rooms/parking', () => {
      const desc =
        'Terreno, 0.00 de área total, 0.00 de área privativa, 600.00 de área do terreno.';
      const parsed = parseDescription(desc);
      expect(parsed.propertyType).toBe('Terreno');
      expect(parsed.landArea).toBe(600);
      expect(parsed.rooms).toBeNull();
      expect(parsed.parkingSpots).toBeNull();
    });
  });

  describe('parseDetailPage', () => {
    // Synthetic body matching the documented Caixa layout — re-validate against a
    // live page once running from an allowed IP.
    const body = [
      'Apartamento 76m² em Brasília - DF',
      'Tipo de imóvel: Apartamento',
      'Situação: Desocupado',
      'Valor de avaliação: R$ 945.448,54',
      'Valor mínimo de venda 1º Leilão: R$ 1.064.267,70',
      'Valor mínimo de venda 2º Leilão: R$ 902.101,44',
      '1º Leilão - 20/08/2026 às 10h00',
      '2º Leilão - 26/08/2026 às 10h00',
      'Descrição: Apartamento, 154.30 de área total, 76.32 de área privativa, 0.00 de área do terreno, 3 qto(s), 2 vaga(s) de garagem.',
      'Formas de pagamento: FGTS, Parcelamento',
    ].join('\n');

    const snapshot = {
      bodyText: body,
      links: [
        'https://venda-imoveis.caixa.gov.br/editais/matricula/DF/1787701889026.pdf',
        'https://venda-imoveis.caixa.gov.br/editais/EL00370226CPARE.PDF',
      ],
      imageUrls: ['https://cdn.example.com/a.jpg'],
    };

    it('extracts the flattened detail', () => {
      const { detail, imageUrls } = parseDetailPage(
        snapshot,
        '1787701889026',
        'https://x',
      );
      expect(detail.propertyType).toBe('Apartamento');
      expect(detail.situation).toBe('Desocupado');
      expect(detail.unoccupied).toBe(true);
      expect(detail.appraisalValue).toBe(945448.54);
      expect(detail.firstAuctionValue).toBe(1064267.7);
      expect(detail.secondAuctionValue).toBe(902101.44);
      expect(detail.firstAuctionDate?.toISOString()).toBe(
        '2026-08-20T13:00:00.000Z',
      );
      expect(detail.totalArea).toBe(154.3);
      expect(detail.privateArea).toBe(76.32);
      expect(detail.rooms).toBe(3);
      expect(detail.parkingSpots).toBe(2);
      expect(detail.allowsFgts).toBe(true);
      expect(detail.allowsInstallment).toBe(true);
      expect(detail.allowsConsortium).toBe(false);
      expect(detail.registrationPdfUrl).toContain('matricula');
      expect(detail.editalPdfUrl).toContain('EL00370226');
      expect(imageUrls).toEqual(['https://cdn.example.com/a.jpg']);
    });
  });
});
