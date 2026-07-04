import { ApiProperty } from '@nestjs/swagger';
import { Property } from '../entities/property.entity';

export class PaginatedPropertiesDto {
  @ApiProperty({ type: () => [Property] })
  data: Property[];

  @ApiProperty({ description: 'Total de registros encontrados' })
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  limit: number;
}
