import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EcosystemJwtGuard } from '../../common/guards/ecosystem-jwt.guard';
import type { JwtPayload } from '../auth/jwt.service';
import { CatalogService } from './catalog.service';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  publicCatalog() {
    return this.catalog.publicCatalog();
  }

  /** Para la portada: solo las artes, sin las listas (0,7 KB y no 24). */
  @Get('arts')
  publicArts() {
    return this.catalog.publicArts();
  }

  @Get('admin')
  @UseGuards(EcosystemJwtGuard)
  adminCatalog(@CurrentUser() user: JwtPayload) {
    return this.catalog.adminCatalog(user.sub);
  }

  @Get('organizations/:orgId')
  @UseGuards(EcosystemJwtGuard)
  organizationCatalog(
    @CurrentUser() user: JwtPayload,
    @Param('orgId') orgId: string,
  ) {
    return this.catalog.organizationCatalog(user.sub, orgId);
  }

  @Post('lists')
  @UseGuards(EcosystemJwtGuard)
  createList(@CurrentUser() user: JwtPayload, @Body() body: unknown) {
    return this.catalog.createList(user.sub, body);
  }

  @Post('lists/copy')
  @UseGuards(EcosystemJwtGuard)
  copyList(@CurrentUser() user: JwtPayload, @Body() body: unknown) {
    return this.catalog.copyList(user.sub, body);
  }

  @Put('lists/:id')
  @UseGuards(EcosystemJwtGuard)
  updateList(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.catalog.updateList(user.sub, id, body);
  }

  @Put('organizations/:orgId/arts/:artId')
  @UseGuards(EcosystemJwtGuard)
  setOrganizationArt(
    @CurrentUser() user: JwtPayload,
    @Param('orgId') orgId: string,
    @Param('artId') artId: string,
    @Body() body: unknown,
  ) {
    return this.catalog.setOrganizationArt(user.sub, orgId, artId, body);
  }
}
