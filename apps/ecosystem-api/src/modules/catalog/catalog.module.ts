import { Module } from '@nestjs/common';
import { db } from '../../db';
import { AuthModule } from '../auth/auth.module';
import { CatalogController } from './catalog.controller';
import { CATALOG_DB, CatalogService } from './catalog.service';

@Module({
  imports: [AuthModule],
  controllers: [CatalogController],
  providers: [{ provide: CATALOG_DB, useValue: db }, CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
