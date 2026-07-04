import { Test, TestingModule } from '@nestjs/testing';
import { ScraperController } from './scraper.controller';
import { ScraperService } from './scraper.service';

describe('ScraperController', () => {
  let controller: ScraperController;
  const service = { runBatch: jest.fn(), getStatus: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ScraperController],
      providers: [{ provide: ScraperService, useValue: service }],
    }).compile();

    controller = module.get<ScraperController>(ScraperController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates run to the service', async () => {
    const result = { processed: 1 };
    service.runBatch.mockResolvedValue(result);
    await expect(controller.run({ limit: 5 })).resolves.toBe(result);
    expect(service.runBatch).toHaveBeenCalledWith({ limit: 5 });
  });

  it('delegates status to the service', async () => {
    const status = { counts: {} };
    service.getStatus.mockResolvedValue(status);
    await expect(controller.status()).resolves.toBe(status);
  });
});
