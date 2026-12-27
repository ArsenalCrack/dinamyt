import {
  Body,
  Controller,
  Delete,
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

  /** La única pública: la portada nombra las artes, sin sus listas. */
  @Get('arts')
  publicArts() {
    return this.catalog.publicArts();
  }

  @Get('admin')
  @UseGuards(EcosystemJwtGuard)
  adminCatalog(@CurrentUser() user: JwtPayload) {
    return this.catalog.adminCatalog(user);
  }

  @Get('organizations/:orgId')
  @UseGuards(EcosystemJwtGuard)
  organizationCatalog(
    @CurrentUser() user: JwtPayload,
    @Param('orgId') orgId: string,
  ) {
    return this.catalog.organizationCatalog(user, orgId);
  }

  @Post('lists')
  @UseGuards(EcosystemJwtGuard)
  createList(@CurrentUser() user: JwtPayload, @Body() body: unknown) {
    return this.catalog.createList(user, body);
  }

  @Post('lists/copy')
  @UseGuards(EcosystemJwtGuard)
  copyList(@CurrentUser() user: JwtPayload, @Body() body: unknown) {
    return this.catalog.copyList(user, body);
  }

  @Put('lists/:id')
  @UseGuards(EcosystemJwtGuard)
  updateList(
    @CurrentUser() user: JwtPayload,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.catalog.updateList(user, id, body);
  }

  @Put('arts/:artId/default-list')
  @UseGuards(EcosystemJwtGuard)
  setDefaultList(
    @CurrentUser() user: JwtPayload,
    @Param('artId') artId: string,
    @Body() body: unknown,
  ) {
    return this.catalog.setDefaultList(user, artId, body);
  }

  @Put('organizations/:orgId/arts/:artId')
  @UseGuards(EcosystemJwtGuard)
  setOrganizationArt(
    @CurrentUser() user: JwtPayload,
    @Param('orgId') orgId: string,
    @Param('artId') artId: string,
    @Body() body: unknown,
  ) {
    return this.catalog.setOrganizationArt(user, orgId, artId, body);
  }

  @Delete('organizations/:orgId/arts/:artId')
  @UseGuards(EcosystemJwtGuard)
  removeOrganizationArt(
    @CurrentUser() user: JwtPayload,
    @Param('orgId') orgId: string,
    @Param('artId') artId: string,
  ) {
    return this.catalog.removeOrganizationArt(user, orgId, artId);
  }
}
