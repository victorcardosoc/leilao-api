import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaginatedPropertiesDto } from './dto/paginated-properties.dto';
import { QueryPropertiesDto } from './dto/query-properties.dto';
import { PropertiesService } from './properties.service';

@ApiTags('properties')
@Controller('properties')
export class PropertiesController {
  constructor(private readonly propertiesService: PropertiesService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista imóveis importados, com paginação e filtros',
  })
  @ApiOkResponse({ type: PaginatedPropertiesDto })
  findAll(@Query() query: QueryPropertiesDto): Promise<PaginatedPropertiesDto> {
    return this.propertiesService.findAll(query);
  }
}
