import { UnprocessableEntityException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as iconv from 'iconv-lite';
import { DataSource } from 'typeorm';
import { Import, ImportStatus } from './entities/import.entity';
import { ImportsService } from './imports.service';

const CSV_SAMPLE = [
  '',
  ' Lista de Imóveis da Caixa;;Data de geração:;03/07/2026;;;;;;;',
  ' N° do imóvel;UF;Cidade;Bairro;Endereço;Preço;Valor de avaliação;Desconto;Financiamento;Descrição;Modalidade de venda;Link de acesso',
  '',
  ' 10005120 ;AC ;CRUZEIRO DO SUL ;BAIRRO COHAB ;RUA DO PURUS, N. S/N ;62.592,83;150.000,00;58.28;Sim;Terreno com área.;Venda Direta Online;https://example.com/1',
  ' ;AC ;SEM NUMERO ;BAIRRO ;RUA X ;1.000,00;2.000,00;10.00;Não;Casa.;Venda Online;https://example.com/2',
].join('\n');

function makeFile(content: string, name = 'lista.csv'): Express.Multer.File {
  const buffer = iconv.encode(content, 'latin1');
  return {
    originalname: name,
    buffer,
    size: buffer.length,
  } as Express.Multer.File;
}

describe('ImportsService', () => {
  let service: ImportsService;

  const repository = {
    create: jest.fn((data: Partial<Import>) => data as Import),
    save: jest.fn(),
    find: jest.fn(),
    findOneBy: jest.fn(),
  };
  const entityManager = {
    insert: jest.fn((target: unknown, rows: Record<string, unknown>[]) =>
      Promise.resolve({ target, rows }),
    ),
  };
  const dataSource = {
    transaction: jest.fn(
      async (run: (manager: typeof entityManager) => Promise<void>) =>
        run(entityManager),
    ),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    repository.save.mockImplementation((entity: Import) =>
      Promise.resolve({ ...entity, id: entity.id ?? 1 }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ImportsService,
        { provide: getRepositoryToken(Import), useValue: repository },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get<ImportsService>(ImportsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('imports valid rows, skips rows without property number', async () => {
    const result = await service.importCsv(makeFile(CSV_SAMPLE));

    expect(result.status).toBe(ImportStatus.Completed);
    expect(result.totalRows).toBe(2);
    expect(result.importedRows).toBe(1);
    expect(result.skippedRows).toBe(1);
    expect(result.generatedAt).toBe('2026-07-03');

    const inserted = entityManager.insert.mock.calls[0][1];
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      propertyNumber: '10005120',
      state: 'AC',
      price: 62592.83,
      appraisalValue: 150000,
      discountPercent: 58.28,
      allowsFinancing: true,
    });
  });

  it('reports unknown and missing columns but continues', async () => {
    const csv = CSV_SAMPLE.replace('Desconto', 'Nova Coluna');
    const result = await service.importCsv(makeFile(csv));

    expect(result.status).toBe(ImportStatus.Completed);
    expect(result.unknownColumns).toEqual(['Nova Coluna']);
    expect(result.missingColumns).toEqual(['desconto']);
  });

  it('rejects files without the expected header', async () => {
    await expect(
      service.importCsv(makeFile('a;b;c\n1;2;3')),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    // failure is still recorded
    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: ImportStatus.Failed }),
    );
  });
});
