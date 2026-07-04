import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { PaginatedPropertiesDto } from './dto/paginated-properties.dto';
import { QueryPropertiesDto } from './dto/query-properties.dto';
import { Property } from './entities/property.entity';

@Injectable()
export class PropertiesService {
  constructor(
    @InjectRepository(Property)
    private readonly propertiesRepository: Repository<Property>,
  ) {}

  async findAll(query: QueryPropertiesDto): Promise<PaginatedPropertiesDto> {
    const where: FindOptionsWhere<Property> = {};
    if (query.importId !== undefined) {
      where.importId = query.importId;
    }
    if (query.state) {
      where.state = query.state.toUpperCase();
    }
    if (query.city) {
      where.city = ILike(`%${query.city}%`);
    }

    const [data, total] = await this.propertiesRepository.findAndCount({
      where,
      order: { id: 'ASC' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });

    return { data, total, page: query.page, limit: query.limit };
  }
}
