import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ILike } from 'typeorm';
import { Property } from './entities/property.entity';
import { PropertiesService } from './properties.service';

describe('PropertiesService', () => {
  let service: PropertiesService;
  const repository = { findAndCount: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PropertiesService,
        { provide: getRepositoryToken(Property), useValue: repository },
      ],
    }).compile();

    service = module.get<PropertiesService>(PropertiesService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('paginates and filters via findAndCount', async () => {
    repository.findAndCount.mockResolvedValue([[], 0]);

    const result = await service.findAll({
      page: 2,
      limit: 10,
      state: 'ac',
      city: 'cruzeiro',
    });

    expect(repository.findAndCount).toHaveBeenCalledWith({
      where: { state: 'AC', city: ILike('%cruzeiro%') },
      order: { id: 'ASC' },
      skip: 10,
      take: 10,
    });
    expect(result).toEqual({ data: [], total: 0, page: 2, limit: 10 });
  });
});
