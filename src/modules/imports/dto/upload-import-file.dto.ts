import { ApiProperty } from '@nestjs/swagger';

export class UploadImportFileDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description:
      'Planilha CSV da lista de imóveis da Caixa (Latin-1, delimitada por ";")',
  })
  file: unknown;
}
