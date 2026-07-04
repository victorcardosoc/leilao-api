import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ImportsController } from './imports.controller';
import { ImportsService } from './imports.service';

describe('ImportsController', () => {
  let controller: ImportsController;
  const service = {
    importCsv: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ImportsController],
      providers: [{ provide: ImportsService, useValue: service }],
    }).compile();

    controller = module.get<ImportsController>(ImportsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('delegates the uploaded file to the service', async () => {
    const file = { originalname: 'lista.csv' } as Express.Multer.File;
    const summary = { id: 1 };
    service.importCsv.mockResolvedValue(summary);

    await expect(controller.create(file)).resolves.toBe(summary);
    expect(service.importCsv).toHaveBeenCalledWith(file);
  });

  it('rejects requests without a file', () => {
    expect(() => controller.create(undefined)).toThrow(BadRequestException);
  });
});
