import { ApiProperty } from '@nestjs/swagger';

export class ScraperBatchResultDto {
  @ApiProperty({ description: 'Imóveis processados neste lote' })
  processed: number;

  @ApiProperty({ description: 'Detalhes gravados com sucesso' })
  succeeded: number;

  @ApiProperty({ description: 'Falhas (serão tentadas novamente)' })
  failed: number;

  @ApiProperty({ description: 'Imóveis não encontrados na Caixa' })
  notFound: number;

  @ApiProperty({ description: 'Imagens baixadas no lote' })
  imagesDownloaded: number;

  @ApiProperty({ description: 'Duração do lote em ms' })
  durationMs: number;

  @ApiProperty({ type: [String], description: 'Avisos (limitado a 50)' })
  warnings: string[];
}

export class ScraperStatusDto {
  @ApiProperty({
    description: 'Contagem de imóveis por status de coleta',
    example: {
      pending: 27968,
      processing: 0,
      done: 0,
      failed: 0,
      not_found: 0,
    },
  })
  counts: Record<string, number>;

  @ApiProperty({ description: 'Se o cron está habilitado (SCRAPER_ENABLED)' })
  cronEnabled: boolean;

  @ApiProperty({ description: 'Se um lote está em execução agora' })
  running: boolean;

  @ApiProperty({
    type: ScraperBatchResultDto,
    nullable: true,
    description: 'Resultado do último lote executado nesta sessão',
  })
  lastRun: ScraperBatchResultDto | null;
}
