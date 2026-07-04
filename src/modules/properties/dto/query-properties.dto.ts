import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

export class QueryPropertiesDto {
  @ApiPropertyOptional({ description: 'Página (a partir de 1)', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ description: 'Itens por página', default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiPropertyOptional({ description: 'Filtrar pela importação (id)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  importId?: number;

  @ApiPropertyOptional({ description: 'UF (2 letras)', example: 'AC' })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  state?: string;

  @ApiPropertyOptional({ description: 'Cidade (busca parcial)' })
  @IsOptional()
  @IsString()
  city?: string;
}
