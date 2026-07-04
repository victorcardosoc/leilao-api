import { ValueTransformer } from 'typeorm';

/** The pg driver returns numeric columns as strings; expose them as numbers. */
export const decimalTransformer: ValueTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : parseFloat(value)),
};
