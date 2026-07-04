import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Property } from '../../properties/entities/property.entity';

export enum ImportStatus {
  Processing = 'processing',
  Completed = 'completed',
  Failed = 'failed',
}

@Entity('imports')
export class Import {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 255 })
  filename: string;

  /** "Data de geração" extracted from the spreadsheet title row. */
  @Column({ name: 'generated_at', type: 'date', nullable: true })
  generatedAt: string | null;

  @Column({ length: 20, default: ImportStatus.Processing })
  status: ImportStatus;

  @Column({ name: 'total_rows', type: 'int', default: 0 })
  totalRows: number;

  @Column({ name: 'imported_rows', type: 'int', default: 0 })
  importedRows: number;

  @Column({ name: 'skipped_rows', type: 'int', default: 0 })
  skippedRows: number;

  @Column({ name: 'unknown_columns', type: 'text', array: true, default: '{}' })
  unknownColumns: string[];

  @Column({ name: 'missing_columns', type: 'text', array: true, default: '{}' })
  missingColumns: string[];

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt: Date;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @OneToMany(() => Property, (property) => property.import)
  properties: Property[];
}
