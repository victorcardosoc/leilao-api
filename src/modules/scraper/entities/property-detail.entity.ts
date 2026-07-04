import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { decimalTransformer } from '../../../common/decimal.transformer';
import { PropertyImage } from './property-image.entity';

/**
 * Refined data scraped from the Caixa property detail page. Flattened (no JSON)
 * so every field is queryable via SQL. Keyed by propertyNumber (the Caixa
 * `hdnimovel` id), one row per property, upserted on re-scrape.
 */
@Entity('property_details')
export class PropertyDetail {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: string;

  @Index({ unique: true })
  @Column({ name: 'property_number', type: 'varchar', length: 20 })
  propertyNumber: string;

  @Column({ name: 'source_url', type: 'text', nullable: true })
  sourceUrl: string | null;

  // --- Core ---
  @Column({ type: 'text', nullable: true })
  title: string | null;

  @Column({
    name: 'property_type',
    type: 'varchar',
    length: 80,
    nullable: true,
  })
  propertyType: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /** Ocupado / Desocupado */
  @Column({ type: 'varchar', length: 40, nullable: true })
  situation: string | null;

  @Column({
    name: 'sale_modality',
    type: 'varchar',
    length: 60,
    nullable: true,
  })
  saleModality: string | null;

  /** Judicial / Extrajudicial */
  @Column({ name: 'sale_type', type: 'varchar', length: 40, nullable: true })
  saleType: string | null;

  @Column({
    name: 'edital_number',
    type: 'varchar',
    length: 60,
    nullable: true,
  })
  editalNumber: string | null;

  @Column({ name: 'item_number', type: 'varchar', length: 60, nullable: true })
  itemNumber: string | null;

  /** Matrícula */
  @Column({
    name: 'registration_number',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  registrationNumber: string | null;

  /** Comarca / Ofício */
  @Column({
    name: 'registry_office',
    type: 'varchar',
    length: 160,
    nullable: true,
  })
  registryOffice: string | null;

  /** Inscrição imobiliária */
  @Column({
    name: 'property_registration',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  propertyRegistration: string | null;

  @Column({ type: 'varchar', length: 160, nullable: true })
  auctioneer: string | null;

  // --- Address ---
  @Column({ type: 'text', nullable: true })
  address: string | null;

  @Column({ type: 'varchar', length: 2, nullable: true })
  state: string | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  city: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  neighborhood: string | null;

  @Column({ name: 'zip_code', type: 'varchar', length: 12, nullable: true })
  zipCode: string | null;

  // --- Values ---
  @Column({
    name: 'appraisal_value',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  appraisalValue: number | null;

  @Column({
    name: 'first_auction_value',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  firstAuctionValue: number | null;

  @Column({
    name: 'first_auction_date',
    type: 'timestamptz',
    nullable: true,
  })
  firstAuctionDate: Date | null;

  @Column({
    name: 'first_auction_discount',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  firstAuctionDiscount: number | null;

  @Column({
    name: 'second_auction_value',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  secondAuctionValue: number | null;

  @Column({
    name: 'second_auction_date',
    type: 'timestamptz',
    nullable: true,
  })
  secondAuctionDate: Date | null;

  @Column({
    name: 'second_auction_discount',
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  secondAuctionDiscount: number | null;

  @Column({
    name: 'minimum_sale_value',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  minimumSaleValue: number | null;

  // --- Areas (m²) ---
  @Column({
    name: 'total_area',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  totalArea: number | null;

  @Column({
    name: 'private_area',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  privateArea: number | null;

  @Column({
    name: 'land_area',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  landArea: number | null;

  @Column({
    name: 'useful_area',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  usefulArea: number | null;

  // --- Rooms ---
  @Column({ type: 'int', nullable: true })
  rooms: number | null;

  @Column({ type: 'int', nullable: true })
  bathrooms: number | null;

  @Column({ name: 'parking_spots', type: 'int', nullable: true })
  parkingSpots: number | null;

  // --- Payment flags ---
  @Column({ name: 'allows_financing', type: 'boolean', nullable: true })
  allowsFinancing: boolean | null;

  @Column({ name: 'allows_installment', type: 'boolean', nullable: true })
  allowsInstallment: boolean | null;

  @Column({ name: 'allows_fgts', type: 'boolean', nullable: true })
  allowsFgts: boolean | null;

  @Column({ name: 'allows_consortium', type: 'boolean', nullable: true })
  allowsConsortium: boolean | null;

  @Column({ name: 'is_direct_sale', type: 'boolean', nullable: true })
  isDirectSale: boolean | null;

  @Column({ type: 'boolean', nullable: true })
  unoccupied: boolean | null;

  @Column({ name: 'has_restriction', type: 'boolean', nullable: true })
  hasRestriction: boolean | null;

  // --- Attachments (PDF URLs) ---
  @Column({ name: 'registration_pdf_url', type: 'text', nullable: true })
  registrationPdfUrl: string | null;

  @Column({ name: 'edital_pdf_url', type: 'text', nullable: true })
  editalPdfUrl: string | null;

  @Column({ name: 'sales_rules_pdf_url', type: 'text', nullable: true })
  salesRulesPdfUrl: string | null;

  // --- Metadata ---
  @Column({ name: 'scraped_at', type: 'timestamptz', nullable: true })
  scrapedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @OneToMany(() => PropertyImage, (image) => image.propertyDetail)
  images: PropertyImage[];
}
