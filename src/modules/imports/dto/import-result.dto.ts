import { ApiProperty } from '@nestjs/swagger';
import { Import, ImportStatus } from '../entities/import.entity';

export class ImportResultDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  filename: string;

  @ApiProperty({ enum: ImportStatus })
  status: ImportStatus;

  @ApiProperty({
    nullable: true,
    description: 'Data de geração informada na planilha (yyyy-mm-dd)',
  })
  generatedAt: string | null;

  @ApiProperty()
  startedAt: Date;

  @ApiProperty({ nullable: true })
  finishedAt: Date | null;

  @ApiProperty({ nullable: true, description: 'Duração da importação em ms' })
  durationMs: number | null;

  @ApiProperty({ description: 'Linhas de dados encontradas na planilha' })
  totalRows: number;

  @ApiProperty({ description: 'Linhas inseridas no banco' })
  importedRows: number;

  @ApiProperty({ description: 'Linhas ignoradas (inválidas)' })
  skippedRows: number;

  @ApiProperty({
    type: [String],
    description: 'Colunas presentes na planilha mas não reconhecidas',
  })
  unknownColumns: string[];

  @ApiProperty({
    type: [String],
    description: 'Colunas esperadas mas ausentes na planilha',
  })
  missingColumns: string[];

  @ApiProperty({ nullable: true })
  errorMessage: string | null;

  @ApiProperty({
    type: [String],
    description: 'Avisos de validação (limitado às 50 primeiras ocorrências)',
  })
  warnings: string[];

  static fromEntity(entity: Import, warnings: string[] = []): ImportResultDto {
    const dto = new ImportResultDto();
    dto.id = entity.id;
    dto.filename = entity.filename;
    dto.status = entity.status;
    dto.generatedAt = entity.generatedAt;
    dto.startedAt = entity.startedAt;
    dto.finishedAt = entity.finishedAt;
    dto.durationMs = entity.finishedAt
      ? entity.finishedAt.getTime() - entity.startedAt.getTime()
      : null;
    dto.totalRows = entity.totalRows;
    dto.importedRows = entity.importedRows;
    dto.skippedRows = entity.skippedRows;
    dto.unknownColumns = entity.unknownColumns;
    dto.missingColumns = entity.missingColumns;
    dto.errorMessage = entity.errorMessage;
    dto.warnings = warnings;
    return dto;
  }
}
