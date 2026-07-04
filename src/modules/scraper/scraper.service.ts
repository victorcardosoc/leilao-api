import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import {
  Browser,
  BrowserContext,
  chromium,
  Page,
  Response as PwResponse,
} from 'playwright';
import { In, Repository } from 'typeorm';
import {
  Property,
  PropertyDetailStatus,
} from '../properties/entities/property.entity';
import { RunScraperDto } from './dto/run-scraper.dto';
import {
  ScraperBatchResultDto,
  ScraperStatusDto,
} from './dto/scraper-status.dto';
import { PropertyDetail } from './entities/property-detail.entity';
import { PropertyImage } from './entities/property-image.entity';
import { PageSnapshot, parseDetailPage } from './scraper.parser';

const CRON_NAME = 'scraper-drain';
const WARNING_DETAIL_LIMIT = 50;
const BUSCA_URL = 'https://venda-imoveis.caixa.gov.br/sistema/busca-imovel.asp';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

interface PendingProperty {
  propertyNumber: string;
  accessLink: string | null;
}

@Injectable()
export class ScraperService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ScraperService.name);
  private browser: Browser | null = null;
  private running = false;
  private lastRun: ScraperBatchResultDto | null = null;

  private readonly enabled: boolean;
  private readonly intervalMs: number;
  private readonly batchSize: number;
  private readonly concurrency: number;
  private readonly maxAttempts: number;
  private readonly minDelayMs: number;
  private readonly headless: boolean;
  private readonly storageDir: string;
  private readonly proxyUrl?: string;

  constructor(
    @InjectRepository(Property)
    private readonly propertiesRepository: Repository<Property>,
    @InjectRepository(PropertyDetail)
    private readonly detailsRepository: Repository<PropertyDetail>,
    @InjectRepository(PropertyImage)
    private readonly imagesRepository: Repository<PropertyImage>,
    private readonly config: ConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {
    this.enabled = config.get<boolean>('SCRAPER_ENABLED', false);
    this.intervalMs = config.get<number>('SCRAPER_INTERVAL_MS', 300000);
    this.batchSize = config.get<number>('SCRAPER_BATCH_SIZE', 20);
    this.concurrency = config.get<number>('SCRAPER_CONCURRENCY', 3);
    this.maxAttempts = config.get<number>('SCRAPER_MAX_ATTEMPTS', 3);
    this.minDelayMs = config.get<number>('SCRAPER_MIN_DELAY_MS', 1000);
    this.headless = config.get<boolean>('SCRAPER_HEADLESS', true);
    this.storageDir = config.get<string>('STORAGE_DIR', './storage');
    this.proxyUrl = config.get<string>('SCRAPER_PROXY_URL') || undefined;
  }

  onModuleInit(): void {
    if (!this.enabled) {
      this.logger.log(
        'Scraper cron desabilitado (SCRAPER_ENABLED=false). Use POST /scraper/run para validar.',
      );
      return;
    }
    const interval = setInterval(() => {
      void this.drainOnce();
    }, this.intervalMs);
    this.scheduler.addInterval(CRON_NAME, interval);
    this.logger.log(
      `Scraper cron ativo: lote de ${this.batchSize} a cada ${this.intervalMs}ms`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.scheduler.doesExist('interval', CRON_NAME)) {
      this.scheduler.deleteInterval(CRON_NAME);
    }
    await this.closeBrowser();
  }

  /** Cron entry point: process one batch of pending properties. */
  private async drainOnce(): Promise<void> {
    if (this.running) {
      this.logger.debug('Tick ignorado: lote anterior ainda em execução');
      return;
    }
    try {
      await this.runBatch({});
    } catch (error) {
      this.logError('Falha no lote do cron', error);
    }
  }

  /** Manual/cron batch. Returns a summary of what was processed. */
  async runBatch(options: RunScraperDto): Promise<ScraperBatchResultDto> {
    if (this.running) {
      throw new Error('Um lote já está em execução');
    }
    this.running = true;
    const startedAt = Date.now();
    const warnings: string[] = [];
    const result: ScraperBatchResultDto = {
      processed: 0,
      succeeded: 0,
      failed: 0,
      notFound: 0,
      imagesDownloaded: 0,
      durationMs: 0,
      warnings,
    };

    try {
      const pending = await this.selectPending(options);
      if (pending.length === 0) {
        this.logger.log('Nenhum imóvel pendente para processar');
        return result;
      }
      this.logger.log(`Lote iniciado: ${pending.length} imóvel(is)`);

      const context = await this.newContext();
      try {
        await this.warmUpSession(context);
        await this.mapWithConcurrency(
          pending,
          this.concurrency,
          async (item) => {
            const outcome = await this.scrapeOne(
              context,
              item,
              result,
              warnings,
            );
            this.tallyOutcome(result, outcome);
          },
        );
      } finally {
        await context.close();
      }
    } finally {
      result.durationMs = Date.now() - startedAt;
      this.lastRun = result;
      this.running = false;
      this.logger.log(
        `Lote concluído: processados=${result.processed} ok=${result.succeeded} ` +
          `falha=${result.failed} nao_encontrado=${result.notFound} ` +
          `imagens=${result.imagesDownloaded} duração=${result.durationMs}ms`,
      );
    }
    return result;
  }

  async getStatus(): Promise<ScraperStatusDto> {
    const rows = await this.propertiesRepository
      .createQueryBuilder('p')
      .select('p.detail_status', 'status')
      .addSelect('COUNT(DISTINCT p.property_number)', 'count')
      .groupBy('p.detail_status')
      .getRawMany<{ status: string; count: string }>();

    const counts: Record<string, number> = {};
    for (const row of rows) counts[row.status] = Number(row.count);

    return {
      counts,
      cronEnabled: this.enabled,
      running: this.running,
      lastRun: this.lastRun,
    };
  }

  // --- selection ---

  private async selectPending(
    options: RunScraperDto,
  ): Promise<PendingProperty[]> {
    if (options.propertyNumber) {
      const row = await this.propertiesRepository.findOne({
        where: { propertyNumber: options.propertyNumber },
        select: { propertyNumber: true, accessLink: true },
      });
      return row
        ? [{ propertyNumber: row.propertyNumber, accessLink: row.accessLink }]
        : [];
    }

    const limit = options.limit ?? this.batchSize;
    // Distinct property numbers still to do (rows are per-import snapshots).
    // Includes 'failed' so they are retried until detail_attempts hits the cap.
    const rows = await this.propertiesRepository
      .createQueryBuilder('p')
      .select('p.property_number', 'propertyNumber')
      .addSelect('MIN(p.access_link)', 'accessLink')
      .where('p.detail_status IN (:...statuses)', {
        statuses: [PropertyDetailStatus.Pending, PropertyDetailStatus.Failed],
      })
      .andWhere('p.detail_attempts < :max', { max: this.maxAttempts })
      .groupBy('p.property_number')
      .limit(limit)
      .getRawMany<PendingProperty>();

    if (rows.length > 0) {
      await this.setStatus(
        rows.map((r) => r.propertyNumber),
        PropertyDetailStatus.Processing,
      );
    }
    return rows;
  }

  // --- scraping ---

  private async scrapeOne(
    context: BrowserContext,
    item: PendingProperty,
    result: ScraperBatchResultDto,
    warnings: string[],
  ): Promise<
    | PropertyDetailStatus.Done
    | PropertyDetailStatus.Failed
    | PropertyDetailStatus.NotFound
  > {
    const url =
      item.accessLink ??
      `https://venda-imoveis.caixa.gov.br/sistema/detalhe-imovel.asp?hdnimovel=${item.propertyNumber}`;
    const page = await context.newPage();
    try {
      const resp = await page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      });
      if (this.minDelayMs > 0) await page.waitForTimeout(this.minDelayMs);

      const blocked = await this.detectBlock(resp, page);
      if (blocked) {
        await this.markFailed(item.propertyNumber, `bloqueado: ${blocked}`);
        return PropertyDetailStatus.Failed;
      }

      const snapshot = await this.snapshotPage(page);
      if (/im[óo]vel n[ãa]o (encontrado|dispon)/i.test(snapshot.bodyText)) {
        await this.setStatusOne(
          item.propertyNumber,
          PropertyDetailStatus.NotFound,
        );
        return PropertyDetailStatus.NotFound;
      }

      const parsed = parseDetailPage(snapshot, item.propertyNumber, url);
      this.collectWarnings(warnings, item.propertyNumber, parsed.warnings);

      await this.detailsRepository.upsert(parsed.detail, ['propertyNumber']);
      result.imagesDownloaded += await this.downloadImages(
        context,
        item.propertyNumber,
        parsed.imageUrls,
      );

      await this.markDone(item.propertyNumber);
      return PropertyDetailStatus.Done;
    } catch (error) {
      this.logError(`Erro ao coletar ${item.propertyNumber}`, error);
      await this.markFailed(
        item.propertyNumber,
        error instanceof Error ? error.message : String(error),
      );
      return PropertyDetailStatus.Failed;
    } finally {
      await page.close();
    }
  }

  private async snapshotPage(page: Page): Promise<PageSnapshot> {
    const bodyText = await page.evaluate(() => document.body.innerText);
    const links = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a[href]')).map(
        (a) => (a as HTMLAnchorElement).href,
      ),
    );
    const imageUrls = await page.evaluate(() =>
      Array.from(document.images)
        .map((img) => img.src)
        .filter((src) => /foto|imovel|imagem|\.jpe?g|\.png/i.test(src)),
    );
    return { bodyText, links, imageUrls: [...new Set(imageUrls)] };
  }

  private async detectBlock(
    resp: PwResponse | null,
    page: Page,
  ): Promise<string | null> {
    const status = resp?.status();
    if (status === 403 || status === 429) return `HTTP ${status}`;
    const body = await page.evaluate(() => document.body.innerText);
    if (/^\s*forbidden/i.test(body) || /request id/i.test(body)) return 'WAF';
    return null;
  }

  private async downloadImages(
    context: BrowserContext,
    propertyNumber: string,
    urls: string[],
  ): Promise<number> {
    if (urls.length === 0) return 0;
    const dir = join(this.storageDir, 'properties', propertyNumber);
    await mkdir(dir, { recursive: true });

    // Re-scrape replaces the gallery.
    await this.imagesRepository.delete({ propertyNumber });

    let saved = 0;
    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      try {
        const resp = await context.request.get(url, { timeout: 30000 });
        if (!resp.ok()) continue;
        const buffer = await resp.body();
        const ext = /\.png(\?|$)/i.test(url) ? 'png' : 'jpg';
        const filePath = join(dir, `${i}.${ext}`);
        await writeFile(filePath, buffer);
        await this.imagesRepository.insert({
          propertyNumber,
          sourceUrl: url,
          filePath,
          position: i,
          downloadedAt: new Date(),
        });
        saved++;
      } catch (error) {
        this.logger.warn(
          `Falha ao baixar imagem ${url}: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
    return saved;
  }

  // --- browser ---

  private async ensureBrowser(): Promise<Browser> {
    if (this.browser && this.browser.isConnected()) return this.browser;
    this.browser = await chromium.launch({
      headless: this.headless,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
      proxy: this.proxyUrl ? this.parseProxy(this.proxyUrl) : undefined,
    });
    return this.browser;
  }

  private async newContext(): Promise<BrowserContext> {
    const browser = await this.ensureBrowser();
    return browser.newContext({
      userAgent: USER_AGENT,
      locale: 'pt-BR',
      extraHTTPHeaders: {
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
      },
    });
  }

  /** Visit the search page once so the ASP session cookie is set for the batch. */
  private async warmUpSession(context: BrowserContext): Promise<void> {
    const page = await context.newPage();
    try {
      await page.goto(BUSCA_URL, {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      });
    } catch (error) {
      this.logger.warn(
        `Não foi possível abrir a busca (sessão): ${error instanceof Error ? error.message : error}`,
      );
    } finally {
      await page.close();
    }
  }

  private parseProxy(url: string): {
    server: string;
    username?: string;
    password?: string;
  } {
    const parsed = new URL(url);
    return {
      server: `${parsed.protocol}//${parsed.host}`,
      username: parsed.username || undefined,
      password: parsed.password || undefined,
    };
  }

  private async closeBrowser(): Promise<void> {
    if (this.browser) {
      await this.browser.close().catch(() => undefined);
      this.browser = null;
    }
  }

  // --- status helpers ---

  private markDone(propertyNumber: string): Promise<unknown> {
    return this.propertiesRepository.update(
      { propertyNumber },
      {
        detailStatus: PropertyDetailStatus.Done,
        detailScrapedAt: new Date(),
        detailError: null,
      },
    );
  }

  private markFailed(
    propertyNumber: string,
    message: string,
  ): Promise<unknown> {
    return this.propertiesRepository
      .createQueryBuilder()
      .update(Property)
      .set({
        detailStatus: PropertyDetailStatus.Failed,
        detailError: message.slice(0, 1000),
        detailAttempts: () => 'detail_attempts + 1',
      })
      .where('property_number = :propertyNumber', { propertyNumber })
      .execute();
  }

  private setStatusOne(
    propertyNumber: string,
    status: PropertyDetailStatus,
  ): Promise<unknown> {
    return this.propertiesRepository.update(
      { propertyNumber },
      { detailStatus: status },
    );
  }

  private setStatus(
    propertyNumbers: string[],
    status: PropertyDetailStatus,
  ): Promise<unknown> {
    return this.propertiesRepository.update(
      { propertyNumber: In(propertyNumbers) },
      { detailStatus: status },
    );
  }

  // --- misc ---

  private tallyOutcome(
    result: ScraperBatchResultDto,
    outcome: PropertyDetailStatus,
  ): void {
    result.processed++;
    if (outcome === PropertyDetailStatus.Done) result.succeeded++;
    else if (outcome === PropertyDetailStatus.NotFound) result.notFound++;
    else result.failed++;
  }

  private collectWarnings(
    sink: string[],
    propertyNumber: string,
    messages: string[],
  ): void {
    for (const message of messages) {
      if (sink.length < WARNING_DETAIL_LIMIT) {
        sink.push(`${propertyNumber}: ${message}`);
      }
    }
  }

  private logError(message: string, error: unknown): void {
    const stack = error instanceof Error ? error.stack : undefined;
    const detail = error instanceof Error ? error.message : String(error);
    this.logger.error(`${message}: ${detail}`, stack);
  }

  /** Runs `worker` over `items` with at most `limit` in flight. */
  private async mapWithConcurrency<T>(
    items: T[],
    limit: number,
    worker: (item: T) => Promise<void>,
  ): Promise<void> {
    const queue = [...items];
    const runners = Array.from({ length: Math.min(limit, queue.length) }, () =>
      (async () => {
        let next: T | undefined;
        while ((next = queue.shift()) !== undefined) {
          await worker(next);
        }
      })(),
    );
    await Promise.all(runners);
  }
}
