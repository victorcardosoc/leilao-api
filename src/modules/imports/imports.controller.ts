import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { extname } from 'path';
import { ImportResultDto } from './dto/import-result.dto';
import { UploadImportFileDto } from './dto/upload-import-file.dto';
import { ImportsService } from './imports.service';

const MAX_FILE_SIZE = 50 * 1024 * 1024;

@ApiTags('imports')
@Controller('imports')
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_FILE_SIZE },
      fileFilter: (_req, file, callback) => {
        // Extension check only: browsers/curl report inconsistent CSV mimetypes.
        if (extname(file.originalname).toLowerCase() !== '.csv') {
          callback(
            new BadRequestException('Apenas arquivos .csv são aceitos'),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  @ApiOperation({ summary: 'Importa a planilha CSV de imóveis da Caixa' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UploadImportFileDto })
  @ApiCreatedResponse({ type: ImportResultDto })
  @ApiUnprocessableEntityResponse({
    description: 'Arquivo sem o cabeçalho esperado da lista da Caixa',
  })
  create(@UploadedFile() file?: Express.Multer.File): Promise<ImportResultDto> {
    if (!file) {
      throw new BadRequestException('Arquivo obrigatório no campo "file"');
    }
    return this.importsService.importCsv(file);
  }

  @Get()
  @ApiOperation({ summary: 'Lista as importações realizadas' })
  @ApiOkResponse({ type: [ImportResultDto] })
  findAll(): Promise<ImportResultDto[]> {
    return this.importsService.findAll();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalha uma importação' })
  @ApiOkResponse({ type: ImportResultDto })
  @ApiNotFoundResponse()
  findOne(@Param('id', ParseIntPipe) id: number): Promise<ImportResultDto> {
    return this.importsService.findOne(id);
  }
}
