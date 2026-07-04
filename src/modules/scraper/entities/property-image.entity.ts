import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { PropertyDetail } from './property-detail.entity';

/** One downloaded photo of a property, stored on disk with its path recorded here. */
@Entity('property_images')
export class PropertyImage {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: string;

  @Index()
  @Column({ name: 'property_number', type: 'varchar', length: 20 })
  propertyNumber: string;

  @ManyToOne(() => PropertyDetail, (detail) => detail.images, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'property_number',
    referencedColumnName: 'propertyNumber',
  })
  propertyDetail: PropertyDetail;

  /** Original image URL on the Caixa site / CDN. */
  @Column({ name: 'source_url', type: 'text' })
  sourceUrl: string;

  /** Path on disk relative to the project root, e.g. storage/properties/<n>/<i>.jpg */
  @Column({ name: 'file_path', type: 'text' })
  filePath: string;

  /** Display order within the property gallery. */
  @Column({ type: 'int', default: 0 })
  position: number;

  @Column({ name: 'downloaded_at', type: 'timestamptz', nullable: true })
  downloadedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
