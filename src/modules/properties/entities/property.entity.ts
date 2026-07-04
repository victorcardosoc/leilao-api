import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../common/decimal.transformer';
import { Import } from '../../imports/entities/import.entity';

/** State of the detail-scraping enrichment for a property (see ScraperModule). */
export enum PropertyDetailStatus {
  Pending = 'pending',
  Processing = 'processing',
  Done = 'done',
  Failed = 'failed',
  NotFound = 'not_found',
}

@Entity('properties')
export class Property {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: string;

  @Index()
  @Column({ name: 'import_id' })
  importId: number;

  @ManyToOne(() => Import, (importEntity) => importEntity.properties, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'import_id' })
  import: Import;

  /** CSV "N° do imóvel" — identifier, kept as text to preserve leading zeros. */
  @Index()
  @Column({ name: 'property_number', length: 20 })
  propertyNumber: string;

  /** CSV "UF" */
  @Column({ type: 'varchar', length: 2, nullable: true })
  state: string | null;

  /** CSV "Cidade" */
  @Column({ type: 'varchar', length: 80, nullable: true })
  city: string | null;

  /** CSV "Bairro" */
  @Column({ type: 'varchar', length: 120, nullable: true })
  neighborhood: string | null;

  /** CSV "Endereço" */
  @Column({ type: 'varchar', length: 255, nullable: true })
  address: string | null;

  /** CSV "Preço" */
  @Column({
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  price: number | null;

  /** CSV "Valor de avaliação" */
  @Column({
    name: 'appraisal_value',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  appraisalValue: number | null;

  /** CSV "Desconto" */
  @Column({
    name: 'discount_percent',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  discountPercent: number | null;

  /** CSV "Financiamento" (Sim/Não) */
  @Column({ name: 'allows_financing', type: 'boolean', nullable: true })
  allowsFinancing: boolean | null;

  /** CSV "Descrição" */
  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** CSV "Modalidade de venda" */
  @Column({
    name: 'sale_modality',
    type: 'varchar',
    length: 60,
    nullable: true,
  })
  saleModality: string | null;

  /** CSV "Link de acesso" */
  @Column({ name: 'access_link', type: 'varchar', length: 500, nullable: true })
  accessLink: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  // --- Detail-scraping enrichment state (populated by ScraperModule) ---

  @Index()
  @Column({
    name: 'detail_status',
    type: 'varchar',
    length: 20,
    default: PropertyDetailStatus.Pending,
  })
  detailStatus: PropertyDetailStatus;

  @Column({ name: 'detail_scraped_at', type: 'timestamptz', nullable: true })
  detailScrapedAt: Date | null;

  @Column({ name: 'detail_attempts', type: 'int', default: 0 })
  detailAttempts: number;

  @Column({ name: 'detail_error', type: 'text', nullable: true })
  detailError: string | null;
}
