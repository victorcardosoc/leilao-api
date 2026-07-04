import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { parse } from 'csv-parse/sync';
import * as iconv from 'iconv-lite';
import { DataSource, Repository } from 'typeorm';
import { Property } from '../properties/entities/property.entity';
import { ImportResultDto } from './dto/import-result.dto';
import { Import, ImportStatus } from './entities/import.entity';

/** Encoding of the CSV files published by Caixa. */
const CSV_ENCODING = 'latin1';
const CSV_DELIMITER = ';';
/** Rows scanned when locating the header (title/blank rows come first). */
const HEADER_SCAN_LIMIT = 10;
/** Minimum recognized columns for a row to qualify as the header. */
const HEADER_MIN_MATCHES = 6;
const INSERT_BATCH_SIZE = 1000;
/** Detailed warnings logged/returned before collapsing into a summary count. */
const WARNING_DETAIL_LIMIT = 50;

type WarnFn = (message: string) => void;
type FieldParser = (
  raw: string,
  warn: WarnFn,
) => string | number | boolean | null;

/** lowercase, accent-less, `°º`-less, single-spaced — tolerant to cosmetic header changes. */
function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[°º]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseText(raw: string): string | null {
  const value = raw.trim();
  return value === '' ? null : value;
}

/** Brazilian format: "62.592,83" → 62592.83 */
function parseBrDecimal(raw: string, warn: WarnFn): number | null {
  const value = raw.trim();
  if (value === '') return null;
  const parsed = Number(value.replace(/\./g, '').replace(',', '.'));
  if (Number.isNaN(parsed)) {
    warn(`valor decimal (BR) inválido: "${raw}"`);
    return null;
  }
  return parsed;
}

/** Dot-decimal format used only by "Desconto": "58.28" → 58.28 */
function parseDotDecimal(raw: string, warn: WarnFn): number | null {
  const value = raw.trim();
  if (value === '') return null;
  const parsed = Number(value.replace(',', '.'));
  if (Number.isNaN(parsed)) {
    warn(`valor decimal inválido: "${raw}"`);
    return null;
  }
  return parsed;
}

function parseSimNao(raw: string, warn: WarnFn): boolean | null {
  const value = normalizeHeader(raw);
  if (value === '') return null;
  if (value === 'sim') return true;
  if (value === 'nao') return false;
  warn(`valor Sim/Não inválido: "${raw}"`);
  return null;
}

/** "dd/mm/yyyy" → "yyyy-mm-dd" (title row's "Data de geração"). */
function parseBrDate(raw: string, warn: WarnFn): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw.trim());
  if (!match) {
    warn(`data inválida: "${raw}"`);
    return null;
  }
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/**
 * Single source of truth linking the CSV headers (normalized) to entity
 * fields. Spreadsheet drift lands here: new/renamed columns are reported as
 * unknown/missing and the import carries on.
 */
const HEADER_MAP: Record<
  string,
  { field: keyof Property; parse: FieldParser }
> = {
  'n do imovel': { field: 'propertyNumber', parse: parseText },
  uf: { field: 'state', parse: parseText },
  cidade: { field: 'city', parse: parseText },
  bairro: { field: 'neighborhood', parse: parseText },
  endereco: { field: 'address', parse: parseText },
  preco: { field: 'price', parse: parseBrDecimal },
  'valor de avaliacao': { field: 'appraisalValue', parse: parseBrDecimal },
  desconto: { field: 'discountPercent', parse: parseDotDecimal },
  financiamento: { field: 'allowsFinancing', parse: parseSimNao },
  descricao: { field: 'description', parse: parseText },
  'modalidade de venda': { field: 'saleModality', parse: parseText },
  'link de acesso': { field: 'accessLink', parse: parseText },
};

interface HeaderAnalysis {
  headerRowIndex: number;
  /** CSV column index → mapping entry */
  columnMap: Map<number, { field: keyof Property; parse: FieldParser }>;
  unknownColumns: string[];
  missingColumns: string[];
}

@Injectable()
export class ImportsService {
  private readonly logger = new Logger(ImportsService.name);

  constructor(
    @InjectRepository(Import)
    private readonly importsRepository: Repository<Import>,
    private readonly dataSource: DataSource,
  ) {}

  async importCsv(file: Express.Multer.File): Promise<ImportResultDto> {
    const startedAt = new Date();
    this.logger.log(
      `Importação iniciada: arquivo="${file.originalname}" tamanho=${file.size}B`,
    );

    const warnings: string[] = [];
    let suppressedWarnings = 0;
    const warn: WarnFn = (message) => {
      if (warnings.length < WARNING_DETAIL_LIMIT) {
        warnings.push(message);
        this.logger.warn(message);
      } else {
        suppressedWarnings++;
      }
    };

    let rows: string[][];
    let analysis: HeaderAnalysis;
    try {
      rows = this.parseCsv(file.buffer);
      analysis = this.analyzeHeader(rows, warn);
    } catch (error) {
      await this.saveFailedImport(file.originalname, startedAt, error);
      throw error;
    }

    const generatedAt = this.extractGeneratedAt(
      rows,
      analysis.headerRowIndex,
      warn,
    );

    const importEntity = await this.importsRepository.save(
      this.importsRepository.create({
        filename: file.originalname,
        generatedAt,
        status: ImportStatus.Processing,
        startedAt,
        unknownColumns: analysis.unknownColumns,
        missingColumns: analysis.missingColumns,
      }),
    );

    try {
      const dataRows = rows.slice(analysis.headerRowIndex + 1);
      const { properties, totalRows, skippedRows } = this.mapRows(
        dataRows,
        analysis.columnMap,
        importEntity.id,
        warn,
      );

      await this.insertInBatches(properties);

      importEntity.status = ImportStatus.Completed;
      importEntity.finishedAt = new Date();
      importEntity.totalRows = totalRows;
      importEntity.importedRows = properties.length;
      importEntity.skippedRows = skippedRows;
      await this.importsRepository.save(importEntity);

      if (suppressedWarnings > 0) {
        this.logger.warn(
          `Outros ${suppressedWarnings} avisos foram omitidos do log (limite de ${WARNING_DETAIL_LIMIT})`,
        );
      }
      const durationMs =
        importEntity.finishedAt.getTime() - startedAt.getTime();
      this.logger.log(
        `Importação #${importEntity.id} concluída: total=${totalRows} ` +
          `importados=${properties.length} ignorados=${skippedRows} ` +
          `duração=${durationMs}ms geradaEm=${generatedAt ?? 'desconhecida'}`,
      );

      return ImportResultDto.fromEntity(importEntity, warnings);
    } catch (error) {
      const stack = error instanceof Error ? error.stack : undefined;
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Importação #${importEntity.id} falhou: ${message}`,
        stack,
      );

      importEntity.status = ImportStatus.Failed;
      importEntity.finishedAt = new Date();
      importEntity.errorMessage = message;
      await this.importsRepository.save(importEntity);
      throw error;
    }
  }

  async findAll(): Promise<ImportResultDto[]> {
    const imports = await this.importsRepository.find({
      order: { startedAt: 'DESC' },
    });
    return imports.map((entity) => ImportResultDto.fromEntity(entity));
  }

  async findOne(id: number): Promise<ImportResultDto> {
    const entity = await this.importsRepository.findOneBy({ id });
    if (!entity) {
      throw new NotFoundException(`Importação #${id} não encontrada`);
    }
    return ImportResultDto.fromEntity(entity);
  }

  private parseCsv(buffer: Buffer): string[][] {
    const content = iconv.decode(buffer, CSV_ENCODING);
    return parse(content, {
      delimiter: CSV_DELIMITER,
      trim: true,
      relax_column_count: true,
      skip_empty_lines: true,
      bom: true,
    });
  }

  /**
   * Locates the header row (title/blank rows precede it) and maps each CSV
   * column index to an entity field. Unknown and missing columns are
   * reported but only the absence of the property number is fatal.
   */
  private analyzeHeader(rows: string[][], warn: WarnFn): HeaderAnalysis {
    let headerRowIndex = -1;
    for (let i = 0; i < Math.min(rows.length, HEADER_SCAN_LIMIT); i++) {
      const matches = rows[i].filter(
        (cell) => normalizeHeader(cell) in HEADER_MAP,
      ).length;
      if (matches >= HEADER_MIN_MATCHES) {
        headerRowIndex = i;
        break;
      }
    }
    if (headerRowIndex === -1) {
      throw new UnprocessableEntityException(
        'Cabeçalho não encontrado: o arquivo não parece ser a lista de imóveis da Caixa',
      );
    }

    const columnMap: HeaderAnalysis['columnMap'] = new Map();
    const unknownColumns: string[] = [];
    rows[headerRowIndex].forEach((cell, index) => {
      const entry = HEADER_MAP[normalizeHeader(cell)];
      if (entry) {
        columnMap.set(index, entry);
      } else if (cell.trim() !== '') {
        unknownColumns.push(cell.trim());
        warn(
          `Coluna desconhecida "${cell.trim()}" (índice ${index}) — valores serão ignorados`,
        );
      }
    });

    const foundFields = new Set(
      [...columnMap.values()].map((entry) => entry.field),
    );
    const missingColumns: string[] = [];
    for (const [header, entry] of Object.entries(HEADER_MAP)) {
      if (!foundFields.has(entry.field)) {
        missingColumns.push(header);
        warn(
          `Coluna esperada "${header}" ausente — campo "${entry.field}" ficará nulo`,
        );
      }
    }

    if (!foundFields.has('propertyNumber')) {
      throw new UnprocessableEntityException(
        'Coluna "N° do imóvel" não encontrada — importação abortada',
      );
    }

    this.logger.log(
      `Cabeçalho encontrado na linha ${headerRowIndex + 1}: ` +
        `${foundFields.size}/${Object.keys(HEADER_MAP).length} colunas reconhecidas`,
    );
    return { headerRowIndex, columnMap, unknownColumns, missingColumns };
  }

  /** Reads "Data de geração" from the title rows that precede the header. */
  private extractGeneratedAt(
    rows: string[][],
    headerRowIndex: number,
    warn: WarnFn,
  ): string | null {
    for (const row of rows.slice(0, headerRowIndex)) {
      const labelIndex = row.findIndex((cell) =>
        normalizeHeader(cell).startsWith('data de geracao'),
      );
      if (labelIndex === -1) continue;
      const value = row
        .slice(labelIndex + 1)
        .find((cell) => cell.trim() !== '');
      if (value) return parseBrDate(value, warn);
    }
    warn('"Data de geração" não encontrada na planilha');
    return null;
  }

  private mapRows(
    dataRows: string[][],
    columnMap: HeaderAnalysis['columnMap'],
    importId: number,
    warn: WarnFn,
  ): {
    properties: Partial<Property>[];
    totalRows: number;
    skippedRows: number;
  } {
    const properties: Partial<Property>[] = [];
    let totalRows = 0;
    let skippedRows = 0;

    dataRows.forEach((row, index) => {
      if (row.every((cell) => cell.trim() === '')) return;
      totalRows++;
      const rowNumber = index + 1;

      const property: Partial<Property> = { importId };
      for (const [columnIndex, { field, parse: parseField }] of columnMap) {
        const raw = row[columnIndex] ?? '';
        (property as Record<string, unknown>)[field] = parseField(
          raw,
          (message) => warn(`Linha ${rowNumber}: ${message}`),
        );
      }

      if (!property.propertyNumber) {
        skippedRows++;
        warn(`Linha ${rowNumber} ignorada: sem número do imóvel`);
        return;
      }
      properties.push(property);
    });

    return { properties, totalRows, skippedRows };
  }

  /** Chunked INSERTs inside one transaction — no per-entity hydration. */
  private async insertInBatches(
    properties: Partial<Property>[],
  ): Promise<void> {
    const batchCount = Math.ceil(properties.length / INSERT_BATCH_SIZE);
    await this.dataSource.transaction(async (manager) => {
      for (let i = 0; i < properties.length; i += INSERT_BATCH_SIZE) {
        await manager.insert(
          Property,
          properties.slice(i, i + INSERT_BATCH_SIZE),
        );
        this.logger.debug(
          `Lote ${Math.floor(i / INSERT_BATCH_SIZE) + 1}/${batchCount} inserido`,
        );
      }
    });
  }

  private async saveFailedImport(
    filename: string,
    startedAt: Date,
    error: unknown,
  ): Promise<void> {
    const stack = error instanceof Error ? error.stack : undefined;
    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(`Importação de "${filename}" falhou: ${message}`, stack);
    await this.importsRepository.save(
      this.importsRepository.create({
        filename,
        status: ImportStatus.Failed,
        startedAt,
        finishedAt: new Date(),
        errorMessage: message,
      }),
    );
  }
}
