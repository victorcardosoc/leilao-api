import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class RunScraperDto {
  @ApiPropertyOptional({
    description:
      'Quantos imóveis pendentes processar neste lote (padrão: SCRAPER_BATCH_SIZE)',
    minimum: 1,
    maximum: 500,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  @ApiPropertyOptional({
    description:
      'Processa apenas este número de imóvel (ignora o status; útil para validar)',
  })
  @IsOptional()
  @IsString()
  propertyNumber?: string;
}
