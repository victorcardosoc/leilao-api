import { Test, TestingModule } from '@nestjs/testing';
import { QueryPropertiesDto } from './dto/query-properties.dto';
import { PropertiesController } from './properties.controller';
import { PropertiesService } from './properties.service';

describe('PropertiesController', () => {
  let controller: PropertiesController;
  const service = { findAll: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PropertiesController],
      providers: [{ provide: PropertiesService, useValue: service }],
    }).compile();

    controller = module.get<PropertiesController>(PropertiesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates findAll to the service', async () => {
    const query: QueryPropertiesDto = { page: 1, limit: 20 };
    const paginated = { data: [], total: 0, page: 1, limit: 20 };
    service.findAll.mockResolvedValue(paginated);

    await expect(controller.findAll(query)).resolves.toBe(paginated);
    expect(service.findAll).toHaveBeenCalledWith(query);
  });
});
