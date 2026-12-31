import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { EcosystemJwtGuard } from '../../common/guards/ecosystem-jwt.guard';
import type { JwtPayload } from '../auth/jwt.service';
import { AcademyService } from './academy.service';

@Controller('academy')
export class AcademyController {
  constructor(private readonly academy: AcademyService) {}

  /**
   * Lo pide el servidor de Academy con el pase de cada persona. Todas esas
   * peticiones llegan desde la misma dirección, y el tope por dirección las
   * cortaría con cien personas a la vez.
   */
  @Get('clubs/:orgId')
  @SkipThrottle({ global: true })
  @UseGuards(EcosystemJwtGuard)
  club(@CurrentUser() user: JwtPayload, @Param('orgId') orgId: string) {
    return this.academy.club(user, orgId);
  }
}
