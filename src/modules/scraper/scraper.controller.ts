import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RunScraperDto } from './dto/run-scraper.dto';
import {
  ScraperBatchResultDto,
  ScraperStatusDto,
} from './dto/scraper-status.dto';
import { ScraperService } from './scraper.service';

@ApiTags('scraper')
@Controller('scraper')
export class ScraperController {
  constructor(private readonly scraperService: ScraperService) {}

  @Post('run')
  @ApiOperation({
    summary:
      'Executa um lote de coleta de detalhes agora (útil para validar antes de habilitar o cron)',
  })
  @ApiOkResponse({ type: ScraperBatchResultDto })
  run(@Body() body: RunScraperDto): Promise<ScraperBatchResultDto> {
    return this.scraperService.runBatch(body);
  }

  @Get('status')
  @ApiOperation({ summary: 'Contagem de imóveis por status de coleta' })
  @ApiOkResponse({ type: ScraperStatusDto })
  status(): Promise<ScraperStatusDto> {
    return this.scraperService.getStatus();
  }
}
