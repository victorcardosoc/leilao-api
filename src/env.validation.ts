import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  validateSync,
} from 'class-validator';

/**
 * Parses a boolean env var from its RAW value. `enableImplicitConversion` would
 * otherwise coerce any non-empty string (including "false") to `true`, so we
 * read `obj[key]` — the original string — instead of the already-converted value.
 */
function BooleanEnv(defaultValue: boolean): PropertyDecorator {
  return Transform(({ obj, key }) => {
    const raw = (obj as Record<string, unknown>)[key];
    if (raw === undefined || raw === '') return defaultValue;
    return raw === true || raw === 'true' || raw === '1';
  });
}

export class EnvironmentVariables {
  @IsInt()
  PORT: number = 3000;

  @IsString()
  DB_HOST: string;

  @IsInt()
  DB_PORT: number = 5432;

  @IsString()
  DB_USERNAME: string;

  @IsString()
  DB_PASSWORD: string;

  @IsString()
  DB_NAME: string;

  @BooleanEnv(false)
  @IsBoolean()
  DB_SYNCHRONIZE: boolean = false;

  @IsOptional()
  @IsString()
  SSL_KEY_PATH?: string;

  @IsOptional()
  @IsString()
  SSL_CERT_PATH?: string;

  // --- Scraper (detail enrichment) ---

  @BooleanEnv(false)
  @IsBoolean()
  SCRAPER_ENABLED: boolean = false;

  @IsInt()
  SCRAPER_INTERVAL_MS: number = 300000;

  @IsInt()
  SCRAPER_BATCH_SIZE: number = 20;

  @IsInt()
  SCRAPER_CONCURRENCY: number = 3;

  @IsInt()
  SCRAPER_MAX_ATTEMPTS: number = 3;

  @IsInt()
  SCRAPER_MIN_DELAY_MS: number = 1000;

  @BooleanEnv(true)
  @IsBoolean()
  SCRAPER_HEADLESS: boolean = true;

  @IsString()
  STORAGE_DIR: string = './storage';

  /**
   * Optional proxy for the scraper, e.g. http://user:pass@host:port.
   * Required when this host's IP is blocked by the Caixa WAF (403).
   */
  @IsOptional()
  @IsString()
  SCRAPER_PROXY_URL?: string;
}

export function validate(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }
  return validatedConfig;
}
