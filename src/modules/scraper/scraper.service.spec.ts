import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Property } from '../properties/entities/property.entity';
import { PropertyDetail } from './entities/property-detail.entity';
import { PropertyImage } from './entities/property-image.entity';
import { ScraperService } from './scraper.service';

describe('ScraperService', () => {
  let service: ScraperService;

  const propertiesRepository = {
    createQueryBuilder: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
  };
  const detailsRepository = { upsert: jest.fn() };
  const imagesRepository = { delete: jest.fn(), insert: jest.fn() };
  const config = {
    get: jest.fn((key: string, def?: unknown) => def),
  };
  const scheduler = {
    addInterval: jest.fn(),
    deleteInterval: jest.fn(),
    doesExist: jest.fn().mockReturnValue(false),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScraperService,
        {
          provide: getRepositoryToken(Property),
          useValue: propertiesRepository,
        },
        {
          provide: getRepositoryToken(PropertyDetail),
          useValue: detailsRepository,
        },
        {
          provide: getRepositoryToken(PropertyImage),
          useValue: imagesRepository,
        },
        { provide: ConfigService, useValue: config },
        { provide: SchedulerRegistry, useValue: scheduler },
      ],
    }).compile();

    service = module.get<ScraperService>(ScraperService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('does not register the cron when disabled', () => {
    service.onModuleInit();
    expect(scheduler.addInterval).not.toHaveBeenCalled();
  });

  it('reports status counts grouped by detail_status', async () => {
    const qb = {
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest
        .fn()
        .mockResolvedValue([{ status: 'pending', count: '27968' }]),
    };
    propertiesRepository.createQueryBuilder.mockReturnValue(qb);

    const status = await service.getStatus();
    expect(status.counts).toEqual({ pending: 27968 });
    expect(status.cronEnabled).toBe(false);
    expect(status.running).toBe(false);
  });
});
